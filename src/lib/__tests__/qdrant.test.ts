import { describe, it, expect, vi, beforeEach } from 'vitest';

type MockQdrantClient = {
  getCollection: ReturnType<typeof vi.fn>;
  createCollection: ReturnType<typeof vi.fn>;
};

function collection(size: number, distance: string) {
  return {
    config: {
      params: {
        vectors: { size, distance },
      },
    },
  };
}

async function importQdrantWithClient(client: MockQdrantClient) {
  vi.resetModules();
  vi.doMock('@qdrant/js-client-rest', () => ({
    QdrantClient: vi.fn(function QdrantClient() {
      return client;
    }),
  }));
  return import('../qdrant');
}

beforeEach(() => {
  vi.resetModules();
  vi.clearAllMocks();
});

describe('Qdrant error classifiers', () => {
  it('detects already-exists errors by status or message fallback', async () => {
    const qdrant = await importQdrantWithClient({
      getCollection: vi.fn(),
      createCollection: vi.fn(),
    });

    expect(qdrant.isAlreadyExistsError({ status: 409 })).toBe(true);
    expect(qdrant.isAlreadyExistsError(new Error('Collection already exists'))).toBe(true);
    expect(qdrant.isAlreadyExistsError({ status: 500 })).toBe(false);
    expect(qdrant.isAlreadyExistsError(new Error('Connection refused'))).toBe(false);
    expect(qdrant.isAlreadyExistsError(null)).toBe(false);
  });

  it('detects collection-not-found errors by status or message fallback', async () => {
    const qdrant = await importQdrantWithClient({
      getCollection: vi.fn(),
      createCollection: vi.fn(),
    });

    expect(qdrant.isCollectionNotFoundError({ status: 404 })).toBe(true);
    expect(qdrant.isCollectionNotFoundError(new Error('Not found: chunks'))).toBe(true);
    expect(qdrant.isCollectionNotFoundError({ status: 500 })).toBe(false);
  });
});

describe('ensureChunksCollection', () => {
  it('creates the chunks collection when it is missing', async () => {
    const client = {
      getCollection: vi.fn().mockRejectedValueOnce({ status: 404 }),
      createCollection: vi.fn().mockResolvedValueOnce(undefined),
    };
    const qdrant = await importQdrantWithClient(client);

    await qdrant.ensureChunksCollection();

    expect(client.createCollection).toHaveBeenCalledWith('chunks', {
      vectors: { size: 1536, distance: 'Cosine' },
    });
  });

  it('accepts an existing compatible chunks collection', async () => {
    const client = {
      getCollection: vi.fn().mockResolvedValueOnce(collection(1536, 'Cosine')),
      createCollection: vi.fn(),
    };
    const qdrant = await importQdrantWithClient(client);

    await qdrant.ensureChunksCollection();

    expect(client.createCollection).not.toHaveBeenCalled();
  });

  it('throws for an existing chunks collection with wrong vector size', async () => {
    const client = {
      getCollection: vi.fn().mockResolvedValueOnce(collection(384, 'Cosine')),
      createCollection: vi.fn(),
    };
    const qdrant = await importQdrantWithClient(client);

    await expect(qdrant.ensureChunksCollection()).rejects.toThrow(/incompatible vector config/);
  });

  it('throws for an existing chunks collection with wrong distance', async () => {
    const client = {
      getCollection: vi.fn().mockResolvedValueOnce(collection(1536, 'Dot')),
      createCollection: vi.fn(),
    };
    const qdrant = await importQdrantWithClient(client);

    await expect(qdrant.ensureChunksCollection()).rejects.toThrow(/incompatible vector config/);
  });

  it('validates the collection after a create race returns 409', async () => {
    const client = {
      getCollection: vi
        .fn()
        .mockRejectedValueOnce({ status: 404 })
        .mockResolvedValueOnce(collection(1536, 'Cosine')),
      createCollection: vi.fn().mockRejectedValueOnce({ status: 409 }),
    };
    const qdrant = await importQdrantWithClient(client);

    await qdrant.ensureChunksCollection();

    expect(client.getCollection).toHaveBeenCalledTimes(2);
  });
});

describe('ensureDocumentsCollection', () => {
  it('creates the documents collection when it is missing', async () => {
    const client = {
      getCollection: vi.fn().mockRejectedValueOnce({ status: 404 }),
      createCollection: vi.fn().mockResolvedValueOnce(undefined),
    };
    const qdrant = await importQdrantWithClient(client);

    await qdrant.ensureDocumentsCollection();

    expect(client.createCollection).toHaveBeenCalledWith('rag_documents', {
      vectors: { size: 1, distance: 'Cosine' },
    });
  });

  it('throws for an existing documents collection with wrong vector size', async () => {
    const client = {
      getCollection: vi.fn().mockResolvedValueOnce(collection(1536, 'Cosine')),
      createCollection: vi.fn(),
    };
    const qdrant = await importQdrantWithClient(client);

    await expect(qdrant.ensureDocumentsCollection()).rejects.toThrow(/incompatible vector config/);
  });
});
