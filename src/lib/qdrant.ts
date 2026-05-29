/**
 * @file qdrant.ts - traditional-rag-pipeline
 *
 * Qdrant client and collection helpers. getQdrantClient() returns a shared
 * instance. ensureChunksCollection() and ensureDocumentsCollection() create
 * missing collections and validate existing collection vector config.
 * Error classifiers prefer structured status codes and only fall back to
 * message matching for less structured client errors.
 *
 * @example
 * const client = getQdrantClient();
 * await ensureChunksCollection();
 */
import { QdrantClient } from '@qdrant/js-client-rest';
import {
  CHUNKS_COLLECTION_NAME,
  DOCUMENTS_COLLECTION_NAME,
  VECTOR_SIZE,
  VECTOR_DISTANCE,
} from './constants';

// Re-export so route files only need one import
export { CHUNKS_COLLECTION_NAME, DOCUMENTS_COLLECTION_NAME };

type VectorDistance = typeof VECTOR_DISTANCE;

type CollectionInfo = {
  config?: {
    params?: {
      vectors?: unknown;
    };
  };
};

type SingleVectorConfig = {
  size?: unknown;
  distance?: unknown;
};

// Singleton client, reused across requests in the same Node.js process.
let qdrantClient: QdrantClient | null = null;

export function getQdrantClient(): QdrantClient {
  if (!qdrantClient) {
    qdrantClient = new QdrantClient({
      url: process.env.QDRANT_URL ?? 'http://localhost:6333',
    });
  }
  return qdrantClient;
}

// Exported so unit tests can verify classification logic in isolation
export function isAlreadyExistsError(err: unknown): boolean {
  if (typeof err === 'object' && err !== null) {
    if ((err as { status?: number }).status === 409) return true;
    if (err instanceof Error && err.message.toLowerCase().includes('already exists')) return true;
  }
  return false;
}

export function isCollectionNotFoundError(err: unknown): boolean {
  if (typeof err === 'object' && err !== null) {
    if ((err as { status?: number }).status === 404) return true;
    if (err instanceof Error && err.message.toLowerCase().includes('not found')) return true;
  }
  return false;
}

// Retries transient Qdrant errors up to 5 times with linear backoff
async function withQdrantRetry<T>(operation: () => Promise<T>): Promise<T> {
  let lastError: unknown;
  for (let attempt = 1; attempt <= 5; attempt++) {
    try {
      return await operation();
    } catch (err) {
      lastError = err;
      // Known terminal errors are not retried. Propagate immediately.
      if (isAlreadyExistsError(err) || isCollectionNotFoundError(err)) throw err;
      await new Promise((resolve) => setTimeout(resolve, attempt * 500));
    }
  }
  throw lastError;
}

function getSingleVectorConfig(collection: CollectionInfo): SingleVectorConfig | null {
  const vectors = collection.config?.params?.vectors;
  if (!vectors || typeof vectors !== 'object' || Array.isArray(vectors)) return null;

  const vectorConfig = vectors as SingleVectorConfig;
  if ('size' in vectorConfig || 'distance' in vectorConfig) return vectorConfig;

  return null;
}

function assertCollectionVectorConfig(
  collectionName: string,
  collection: CollectionInfo,
  expectedSize: number,
  expectedDistance: VectorDistance,
): void {
  const vectorConfig = getSingleVectorConfig(collection);
  const actualSize = vectorConfig?.size;
  const actualDistance = vectorConfig?.distance;

  if (
    actualSize !== expectedSize ||
    String(actualDistance).toLowerCase() !== expectedDistance.toLowerCase()
  ) {
    throw new Error(
      `Qdrant collection "${collectionName}" has incompatible vector config. ` +
        `Expected size=${expectedSize}, distance=${expectedDistance}.`,
    );
  }
}

async function ensureCollectionWithConfig(
  collectionName: string,
  size: number,
  distance: VectorDistance,
): Promise<void> {
  const client = getQdrantClient();

  try {
    const collection = await withQdrantRetry(() => client.getCollection(collectionName));
    assertCollectionVectorConfig(collectionName, collection as CollectionInfo, size, distance);
    return;
  } catch (err) {
    if (!isCollectionNotFoundError(err)) throw err;
  }

  try {
    await withQdrantRetry(() =>
      client.createCollection(collectionName, {
        vectors: { size, distance },
      }),
    );
  } catch (err) {
    if (!isAlreadyExistsError(err)) throw err;

    const collection = await withQdrantRetry(() => client.getCollection(collectionName));
    assertCollectionVectorConfig(collectionName, collection as CollectionInfo, size, distance);
  }
}

// Module-level singleton resolved once per process.
// Skips createCollection() (and catching 409) on every ingest or query.
// On failure the promise is reset to null so the next request retries cleanly.
let collectionReady: Promise<void> | null = null;

export function ensureChunksCollection(): Promise<void> {
  if (!collectionReady) {
    collectionReady = createCollection().catch((err: unknown) => {
      collectionReady = null; // reset so next request can retry
      throw err;
    });
  }
  return collectionReady;
}

async function createCollection(): Promise<void> {
  await ensureCollectionWithConfig(CHUNKS_COLLECTION_NAME, VECTOR_SIZE, VECTOR_DISTANCE);
}

let documentsCollectionReady: Promise<void> | null = null;

export function ensureDocumentsCollection(): Promise<void> {
  if (!documentsCollectionReady) {
    documentsCollectionReady = createDocumentsCollection().catch((err: unknown) => {
      documentsCollectionReady = null;
      throw err;
    });
  }
  return documentsCollectionReady;
}

async function createDocumentsCollection(): Promise<void> {
  await ensureCollectionWithConfig(DOCUMENTS_COLLECTION_NAME, 1, VECTOR_DISTANCE);
}
