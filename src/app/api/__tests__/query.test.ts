import { describe, it, expect, vi, beforeEach } from 'vitest';
import { NextRequest } from 'next/server';

vi.mock('@/lib/services/rag.service', () => ({
  queryRAG: vi
    .fn()
    .mockResolvedValue({ response: { answer: 'Test answer', reason: '' }, sources: [] }),
}));

const { POST } = await import('../query/route');

function makeRequest(body: unknown): NextRequest {
  const isString = typeof body === 'string';
  return new NextRequest('http://localhost/api/query', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: isString ? body : JSON.stringify(body),
  });
}

beforeEach(() => vi.clearAllMocks());

describe('POST /api/query — validation', () => {
  // createHandler parses invalid JSON as null then safeParse fails → { success: false, errors: [...] }
  it('400 for invalid JSON body', async () => {
    const res = await POST(makeRequest('not-json'));
    expect(res.status).toBe(400);
    const body = await res.json();
    expect(body.success).toBe(false);
    expect(body.errors).toEqual(expect.any(Array));
  });

  it('400 when question field is missing', async () => {
    const res = await POST(makeRequest({}));
    expect(res.status).toBe(400);
    const body = await res.json();
    expect(body.success).toBe(false);
    expect(body.errors[0]).toMatch(/question/i);
  });

  it('400 when question is whitespace only', async () => {
    const res = await POST(makeRequest({ question: '   ' }));
    expect(res.status).toBe(400);
  });

  it('400 when question is not a string', async () => {
    const res = await POST(makeRequest({ question: 42 }));
    expect(res.status).toBe(400);
  });

  it('200 with answer and sources on success', async () => {
    const res = await POST(makeRequest({ question: 'What is this about?' }));
    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({
      response: { answer: 'Test answer', reason: '' },
      sources: [],
    });
  });
});
