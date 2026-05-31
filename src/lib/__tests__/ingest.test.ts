import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { DuplicateDocumentError, ingestDocument } from '../services/ingest.service';

vi.mock('../qdrant', () => ({
  ensureChunksCollection: vi.fn().mockResolvedValue(undefined),
  ensureDocumentsCollection: vi.fn().mockResolvedValue(undefined),
  getQdrantClient: vi.fn(),
  CHUNKS_COLLECTION_NAME: 'chunks',
  DOCUMENTS_COLLECTION_NAME: 'rag_documents',
}));

vi.mock('@langchain/community/document_loaders/fs/pdf', () => ({
  PDFLoader: vi.fn(),
}));

vi.mock('@langchain/openai', () => ({
  OpenAIEmbeddings: vi.fn(),
}));

vi.mock('@langchain/qdrant', () => ({
  QdrantVectorStore: { fromExistingCollection: vi.fn() },
}));

import { getQdrantClient } from '../qdrant';
import { PDFLoader } from '@langchain/community/document_loaders/fs/pdf';
import { OpenAIEmbeddings } from '@langchain/openai';
import { QdrantVectorStore } from '@langchain/qdrant';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
const MockGetQdrantClient = getQdrantClient as any;
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const MockPDFLoader = PDFLoader as any;
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const MockOpenAIEmbeddings = OpenAIEmbeddings as any;
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const MockVectorStore = QdrantVectorStore as any;

describe('ingestDocument', () => {
  const mockScroll = vi.fn();
  const mockUpsert = vi.fn().mockResolvedValue(undefined);
  const mockAddDocuments = vi.fn().mockResolvedValue(undefined);

  beforeEach(() => {
    MockGetQdrantClient.mockReturnValue({ scroll: mockScroll, upsert: mockUpsert });
    MockVectorStore.fromExistingCollection.mockResolvedValue({ addDocuments: mockAddDocuments });
    // Default: no existing document with the given filename
    mockScroll.mockResolvedValue({ points: [] });
  });

  afterEach(() => {
    vi.clearAllMocks();
  });

  it('calls PDFLoader for PDF files', async () => {
    const mockLoad = vi.fn().mockResolvedValue([{ pageContent: 'PDF text content', metadata: {} }]);
    // Must use a regular function (not arrow) so it can be called with `new`
    MockPDFLoader.mockImplementation(function (this: Record<string, unknown>) {
      this.load = mockLoad;
    });

    const file = new File(['%PDF-1.4 content'], 'document.pdf', { type: 'application/pdf' });
    await ingestDocument(file);

    expect(MockPDFLoader).toHaveBeenCalled();
    expect(mockAddDocuments).toHaveBeenCalled();
  });

  it('reads TXT files as plain text without using PDFLoader', async () => {
    const file = new File(['Hello world content'], 'notes.txt', { type: 'text/plain' });
    await ingestDocument(file);

    expect(MockPDFLoader).not.toHaveBeenCalled();
    expect(mockAddDocuments).toHaveBeenCalled();
  });

  it('reads MD files as plain text without using PDFLoader', async () => {
    const file = new File(['# Heading\n\nSome markdown content'], 'readme.md', {
      type: 'text/markdown',
    });
    await ingestDocument(file);

    expect(MockPDFLoader).not.toHaveBeenCalled();
    expect(mockAddDocuments).toHaveBeenCalled();
  });

  it('filters empty chunks and throws when no text is extractable', async () => {
    MockPDFLoader.mockImplementation(function (this: Record<string, unknown>) {
      this.load = vi.fn().mockResolvedValue([{ pageContent: '   \n\t  ', metadata: {} }]);
    });

    const file = new File(['%PDF'], 'blank.pdf', { type: 'application/pdf' });
    await expect(ingestDocument(file)).rejects.toThrow('No text could be extracted from this file');
    expect(mockAddDocuments).not.toHaveBeenCalled();
  });

  it('throws DuplicateDocumentError when a file with the same name already exists', async () => {
    mockScroll.mockResolvedValue({ points: [{ id: 'abc123' }] });

    const file = new File(['content'], 'existing.txt', { type: 'text/plain' });
    await expect(ingestDocument(file)).rejects.toThrow(DuplicateDocumentError);
    await expect(ingestDocument(file)).rejects.toThrow('Document already exists: existing.txt');
  });

  it('upserts a document metadata record after successful ingest', async () => {
    const file = new File(['Hello world'], 'notes.txt', { type: 'text/plain' });
    await ingestDocument(file);

    expect(mockUpsert).toHaveBeenCalledWith(
      'rag_documents',
      expect.objectContaining({
        points: expect.arrayContaining([
          expect.objectContaining({
            vector: [0],
            payload: expect.objectContaining({ source: 'notes.txt' }),
          }),
        ]),
      }),
    );
  });

  it('allows re-upload when chunks exist but no document record', async () => {
    // Default mockScroll returns { points: [] } — no record in rag_documents.
    // Even if chunks existed, no DuplicateDocumentError should be thrown.
    const file = new File(['Hello world'], 'orphaned.txt', { type: 'text/plain' });
    await expect(ingestDocument(file)).resolves.toBeDefined();
  });

  it('reuses OpenAIEmbeddings instance across calls', async () => {
    const file1 = new File(['content one'], 'one.txt', { type: 'text/plain' });
    await ingestDocument(file1);
    MockOpenAIEmbeddings.mockClear();

    const file2 = new File(['content two'], 'two.txt', { type: 'text/plain' });
    await ingestDocument(file2);

    expect(MockOpenAIEmbeddings).not.toHaveBeenCalled();
  });
});
