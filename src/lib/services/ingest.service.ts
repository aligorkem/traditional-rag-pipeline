/**
 * @file ingest.ts - traditional-rag-pipeline
 *
 * Loads a PDF, splits it into overlapping chunks, embeds each chunk with
 * OpenAI text-embedding-3-small, and upserts the vectors into Qdrant.
 * Throws DuplicateDocumentError if a document with the same filename is
 * already in the collection.
 *
 * @example
 * await ingestDocument(buffer, 'report.pdf');
 */
import { OpenAIEmbeddings } from '@langchain/openai';
import { QdrantVectorStore } from '@langchain/qdrant';
import { RecursiveCharacterTextSplitter } from '@langchain/textsplitters';
import { PDFLoader } from '@langchain/community/document_loaders/fs/pdf';
import type { Document } from '@langchain/core/documents';
import { ensureChunksCollection, ensureDocumentsCollection, getQdrantClient, CHUNKS_COLLECTION_NAME, DOCUMENTS_COLLECTION_NAME } from '../qdrant';
import {
  EMBEDDING_MODEL,
  CHUNK_SIZE,
  CHUNK_OVERLAP,
  MAX_EMBEDDING_CONCURRENCY,
  MAX_EMBEDDING_RETRIES,
} from '../constants';

// Thrown when a file with the same name already exists. Results in HTTP 409.
export class DuplicateDocumentError extends Error {
  constructor(filename: string) {
    super(`Document already exists: ${filename}`);
    this.name = 'DuplicateDocumentError';
  }
}

// --- Singletons: one instance per process, reused across requests ---

let _embeddings: OpenAIEmbeddings | null = null;
let _vectorStorePromise: Promise<QdrantVectorStore> | null = null;

// Returns the shared OpenAI embeddings instance, creating it on first call.
function getIngestEmbeddings(): OpenAIEmbeddings {
  if (!_embeddings)
    _embeddings = new OpenAIEmbeddings({
      model: EMBEDDING_MODEL,
      maxRetries: MAX_EMBEDDING_RETRIES,
      maxConcurrency: MAX_EMBEDDING_CONCURRENCY,
    });
  return _embeddings;
}

// Returns the shared QdrantVectorStore promise, resetting it on failure so the next request retries.
function getIngestVectorStore(): Promise<QdrantVectorStore> {
  if (!_vectorStorePromise) {
    _vectorStorePromise = QdrantVectorStore.fromExistingCollection(getIngestEmbeddings(), {
      client: getQdrantClient(),
      collectionName: CHUNKS_COLLECTION_NAME,
    }).catch((err) => { _vectorStorePromise = null; throw err; });
  }
  return _vectorStorePromise;
}

// Checks rag_documents for at least one record with matching source (flat payload).
async function documentExists(filename: string): Promise<boolean> {
  const result = await getQdrantClient().scroll(DOCUMENTS_COLLECTION_NAME, {
    filter: { must: [{ key: 'source', match: { value: filename } }] },
    limit: 1,
    with_payload: false,
    with_vector: false,
  });
  return result.points.length > 0;
}

// Loads, chunks, embeds, and stores a file in Qdrant. Throws DuplicateDocumentError if the filename is already indexed.
export async function ingestDocument(file: File): Promise<{ chunkCount: number }> {
  await ensureChunksCollection();
  await ensureDocumentsCollection();

  const filename = file.name;
  const ext = filename.split('.').pop()?.toLowerCase();

  // The filename is the document identity. Re-upload, replace, and delete are not supported.
  if (await documentExists(filename)) {
    throw new DuplicateDocumentError(filename);
  }

  // Preserve MIME type so loaders can use content-type hints if needed
  const blob = new Blob([await file.arrayBuffer()], { type: file.type });

  // --- 1. Load raw text with the appropriate LangChain loader ---
  let rawDocs: Document[];
  if (ext === 'pdf') {
    // PDFLoader accepts a Blob, so no temp file is needed.
    // splitPages: false gives one Document per file; we chunk uniformly below
    const loader = new PDFLoader(blob, { splitPages: false });
    rawDocs = await loader.load();
  } else {
    // Plain text or markdown: read as a string and wrap in a Document.
    const text = await blob.text();
    rawDocs = [{ pageContent: text, metadata: {} }] as Document[];
  }

  // Stamp consistent metadata. source and uploadedAt are read by /api/documents.
  const uploadedAt = new Date().toISOString();
  rawDocs = rawDocs.map((doc) => ({
    ...doc,
    metadata: {
      ...doc.metadata,
      source: filename,
      uploadedAt,
    },
  }));

  // --- 2. Split into chunks for embedding ---
  const splitter = new RecursiveCharacterTextSplitter({
    chunkSize: CHUNK_SIZE,
    chunkOverlap: CHUNK_OVERLAP,
  });
  const chunks = await splitter.splitDocuments(rawDocs);

  // Drop whitespace-only chunks (e.g. blank pages in a PDF)
  const nonEmptyChunks = chunks.filter((doc) => doc.pageContent.trim().length > 0);

  if (nonEmptyChunks.length === 0) {
    throw new Error('No text could be extracted from this file');
  }

  // --- 3. Embed and store in Qdrant ---
  // maxConcurrency limits parallel OpenAI calls to avoid RPM/TPM rate limits
  const vectorStore = await getIngestVectorStore();
  await vectorStore.addDocuments(nonEmptyChunks);

  await getQdrantClient().upsert(DOCUMENTS_COLLECTION_NAME, {
    points: [{
      id: crypto.randomUUID(),
      vector: [0],
      payload: { source: filename, uploadedAt, chunkCount: nonEmptyChunks.length },
    }],
  });

  return { chunkCount: nonEmptyChunks.length };
}
