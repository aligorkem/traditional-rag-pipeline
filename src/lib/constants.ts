/**
 * @file constants.ts - traditional-rag-pipeline
 *
 * All tuneable values in one place: vector DB settings, model names,
 * chunk sizes, and upload limits. Change them here rather than hunting
 * through call sites.
 */
export const CHUNKS_COLLECTION_NAME = 'chunks';
export const DOCUMENTS_COLLECTION_NAME = 'rag_documents';
export const VECTOR_SIZE = 1536; // text-embedding-3-small output dimension
// `as const` is required: @qdrant/js-client-rest expects a Distance literal, not a string
export const VECTOR_DISTANCE = 'Cosine' as const;

// OpenAI model identifiers. Centralised so upgrades touch one line.
export const EMBEDDING_MODEL = 'text-embedding-3-small';
export const CHAT_MODEL = 'gpt-4o-mini';



// Chunking: balance context window size vs. retrieval granularity
export const CHUNK_SIZE = 2000;
export const CHUNK_OVERLAP = 400;

// Retrieval: number of chunks returned per query
export const TOP_K = 4;

// Embedding concurrency. Caps parallel calls to stay under OpenAI RPM/TPM limits.
export const MAX_EMBEDDING_CONCURRENCY = 5;
export const MAX_EMBEDDING_RETRIES = 3;

// Similarity score threshold — cosine similarity ranges 0–1 (higher = more similar).
// Chunks scoring below this are considered irrelevant and excluded from the LLM prompt.
// 0.7 is 4 conservative starting point for text-embedding-3-small with Cosine distance.
export const MIN_SIMILARITY_SCORE = 0.4;

// Upload limits. Enforced in the route handler, not via Next.js config.
export const MAX_UPLOAD_BYTES = 50 * 1024 * 1024; // 50 MB
export const ALLOWED_EXTENSIONS = ['pdf', 'txt', 'md'] as const;
