import { describe, it, expect, vi, beforeEach } from 'vitest';
import { NextRequest } from 'next/server';

vi.mock('@/lib/services/document.service', () => ({
  listDocuments: vi.fn().mockResolvedValue([]),
}));

const { GET } = await import('../documents/route');
const { listDocuments } = await import('@/lib/services/document.service');

function makeGetRequest(): NextRequest {
  return new NextRequest('http://localhost/api/documents');
}

beforeEach(() => vi.clearAllMocks());

describe('GET /api/documents', () => {
  it('returns 200 with documents shape when listDocuments succeeds', async () => {
    const docs = [
      { filename: 'a.pdf', chunkCount: 3, uploadedAt: '2025-01-01' },
    ];
    vi.mocked(listDocuments).mockResolvedValueOnce(docs);

    const res = await GET(makeGetRequest());
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ documents: docs });
  });

  it('returns 500 when listDocuments throws', async () => {
    vi.mocked(listDocuments).mockRejectedValueOnce(new Error('Qdrant down'));

    const res = await GET(makeGetRequest());
    expect(res.status).toBe(500);
    const body = await res.json();
    expect(body.success).toBe(false);
  });
});
