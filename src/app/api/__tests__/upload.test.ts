import { describe, it, expect, vi, beforeEach } from 'vitest';
import { NextRequest } from 'next/server';
import { HttpError } from '@/lib/api-handler';

vi.mock('@/lib/services/ingest.service', () => ({
  DuplicateDocumentError: class DuplicateDocumentError extends Error {
    constructor(filename: string) {
      super(`Document already exists: ${filename}`);
      this.name = 'DuplicateDocumentError';
    }
  },
  ingestDocument: vi.fn().mockResolvedValue({ chunkCount: 5 }),
}));

vi.mock('@/lib/schemas', () => ({
  parseUploadFile: vi
    .fn()
    .mockResolvedValue(new File(['content'], 'notes.txt', { type: 'text/plain' })),
}));

const { POST } = await import('../upload/route');
const { DuplicateDocumentError, ingestDocument } = await import('@/lib/services/ingest.service');
const { parseUploadFile } = await import('@/lib/schemas');

function makeRequest(): NextRequest {
  return new NextRequest('http://localhost/api/upload', { method: 'POST' });
}

beforeEach(() => vi.clearAllMocks());

describe('POST /api/upload — validation', () => {
  it('400 when no file field', async () => {
    vi.mocked(parseUploadFile).mockRejectedValueOnce(new HttpError(400, 'No file provided'));
    const res = await POST(makeRequest());
    expect(res.status).toBe(400);
    expect(await res.json()).toMatchObject({ error: 'No file provided' });
  });

  it('400 when file is empty (size === 0)', async () => {
    vi.mocked(parseUploadFile).mockRejectedValueOnce(new HttpError(400, 'File is empty'));
    const res = await POST(makeRequest());
    expect(res.status).toBe(400);
    expect(await res.json()).toMatchObject({ error: 'File is empty' });
  });

  it('400 when file exceeds 50 MB', async () => {
    vi.mocked(parseUploadFile).mockRejectedValueOnce(
      new HttpError(400, 'File is too large. Maximum size is 50 MB.'),
    );
    const res = await POST(makeRequest());
    expect(res.status).toBe(400);
    expect((await res.json()).error).toMatch(/too large/i);
  });

  it('400 for unsupported file extension', async () => {
    vi.mocked(parseUploadFile).mockRejectedValueOnce(
      new HttpError(400, 'Unsupported file type. Allowed: pdf, txt, md'),
    );
    const res = await POST(makeRequest());
    expect(res.status).toBe(400);
    expect((await res.json()).error).toMatch(/unsupported/i);
  });

  it('400 when ingest throws "No text could be extracted"', async () => {
    vi.mocked(ingestDocument).mockRejectedValueOnce(
      new Error('No text could be extracted from this file'),
    );
    const res = await POST(makeRequest());
    expect(res.status).toBe(400);
    expect((await res.json()).error).toMatch(/No text could be extracted/);
  });

  it('200 with chunkCount on success', async () => {
    const res = await POST(makeRequest());
    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({ success: true, filename: 'notes.txt', chunkCount: 5 });
  });

  it('409 when filename already exists', async () => {
    vi.mocked(ingestDocument).mockRejectedValueOnce(new DuplicateDocumentError('notes.txt'));
    const res = await POST(makeRequest());
    expect(res.status).toBe(409);
    expect(await res.json()).toMatchObject({ error: 'Document already exists' });
  });

  it('500 on unexpected ingest error', async () => {
    vi.mocked(ingestDocument).mockRejectedValueOnce(new Error('Qdrant unreachable'));
    const res = await POST(makeRequest());
    expect(res.status).toBe(500);
  });
});
