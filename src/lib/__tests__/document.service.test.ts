import { describe, it, expect, vi, beforeEach } from 'vitest';

vi.mock('../qdrant', () => ({
  getQdrantClient: vi.fn(),
  DOCUMENTS_COLLECTION_NAME: 'rag_documents',
}));

import { listDocuments } from '../services/document.service';
import { getQdrantClient } from '../qdrant';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
const MockGetQdrantClient = getQdrantClient as any;

function makeScrollClient(pages: object[][]) {
  let call = 0;
  return {
    scroll: vi.fn().mockImplementation(() => {
      const points = pages[call] ?? [];
      const next_page_offset = call < pages.length - 1 ? call + 1 : null;
      call++;
      return Promise.resolve({ points, next_page_offset });
    }),
  };
}

beforeEach(() => vi.clearAllMocks());

describe('listDocuments', () => {
  it('returns document records with chunkCount from flat payload', async () => {
    const points = [
      { payload: { source: 'a.pdf', uploadedAt: '2025-01-01', chunkCount: 3 } },
      { payload: { source: 'b.txt', uploadedAt: '2025-01-02', chunkCount: 5 } },
    ];
    MockGetQdrantClient.mockReturnValue(makeScrollClient([points]));

    const result = await listDocuments();

    type Doc = { filename: string; chunkCount: number };
    expect(result.find((d: Doc) => d.filename === 'a.pdf')?.chunkCount).toBe(3);
    expect(result.find((d: Doc) => d.filename === 'b.txt')?.chunkCount).toBe(5);
  });

  it('returns all records from a single scroll call', async () => {
    const points = [
      { payload: { source: 'a.pdf', uploadedAt: '2025-01-01', chunkCount: 3 } },
      { payload: { source: 'b.txt', uploadedAt: '2025-01-02', chunkCount: 2 } },
    ];
    MockGetQdrantClient.mockReturnValue(makeScrollClient([points]));

    const result = await listDocuments();
    expect(result).toHaveLength(2);
    expect(result[0].chunkCount).toBe(3);
  });

  it('propagates scroll errors', async () => {
    MockGetQdrantClient.mockReturnValue({
      scroll: vi.fn().mockRejectedValue(new Error('Connection refused')),
    });

    await expect(listDocuments()).rejects.toThrow('Connection refused');
  });

});
