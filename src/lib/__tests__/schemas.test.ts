import { describe, it, expect, vi, beforeEach } from 'vitest';
import { NextRequest } from 'next/server';

vi.mock('@/lib/constants', () => ({
  ALLOWED_EXTENSIONS: ['pdf', 'txt', 'md'],
  MAX_UPLOAD_BYTES: 50 * 1024 * 1024,
}));

vi.mock('../api-handler', () => ({
  HttpError: class HttpError extends Error {
    status: number;
    constructor(status: number, message: string) {
      super(message);
      this.status = status;
      this.name = 'HttpError';
    }
  },
}));

const { parseUploadFile, validateUploadedFile } = await import('../schemas');
const { HttpError } = await import('../api-handler');

function makeMultipartRequest(file?: File): NextRequest {
  const form = new FormData();
  if (file) form.append('file', file);
  return new NextRequest('http://localhost/api/upload', { method: 'POST', body: form });
}

function makeBadRequest(): NextRequest {
  return new NextRequest('http://localhost/api/upload', {
    method: 'POST',
    body: 'not-multipart',
    headers: { 'content-type': 'text/plain' },
  });
}

beforeEach(() => vi.restoreAllMocks());

describe('parseUploadFile', () => {
  it('throws HttpError(400) on malformed multipart', async () => {
    const req = makeBadRequest();
    await expect(parseUploadFile(req)).rejects.toMatchObject({
      status: 400,
      message: 'Invalid multipart form data',
    });
  });

  it('throws HttpError(400) when file field is missing', async () => {
    const req = makeMultipartRequest(); // no file appended
    await expect(parseUploadFile(req)).rejects.toMatchObject({
      status: 400,
      message: 'No file provided',
    });
  });

  it('throws HttpError(400) when validateUploadedFile returns an error', async () => {
    vi.spyOn(await import('../schemas'), 'validateUploadedFile').mockReturnValueOnce({
      error: 'File is empty',
    });
    const file = new File([], 'empty.pdf', { type: 'application/pdf' });
    const req = makeMultipartRequest(file);
    await expect(parseUploadFile(req)).rejects.toMatchObject({
      status: 400,
      message: 'File is empty',
    });
  });

  it('returns the File on valid multipart request', async () => {
    const file = new File(['hello'], 'notes.txt', { type: 'text/plain' });
    const req = makeMultipartRequest(file);
    const result = await parseUploadFile(req);
    expect(result).toBeInstanceOf(File);
    expect(result.name).toBe('notes.txt');
  });
});

describe('validateUploadedFile', () => {
  it('returns error for empty file', () => {
    expect(validateUploadedFile(new File([], 'a.pdf'))).toMatchObject({ error: 'File is empty' });
  });

  it('returns error for oversized file', () => {
    const big = new File([new Uint8Array(51 * 1024 * 1024)], 'big.pdf');
    expect(validateUploadedFile(big)).toMatchObject({ error: /too large/i });
  });

  it('returns error for unsupported extension', () => {
    const file = new File(['x'], 'doc.docx');
    expect(validateUploadedFile(file)).toMatchObject({ error: /unsupported/i });
  });

  it('returns null for valid file', () => {
    const file = new File(['content'], 'notes.txt', { type: 'text/plain' });
    expect(validateUploadedFile(file)).toBeNull();
  });
});
