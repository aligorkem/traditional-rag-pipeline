import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { createHandler, HttpError } from '../api-handler';

function makeRequest(url = 'http://localhost/api/test'): NextRequest {
  return new NextRequest(url);
}

beforeEach(() => {
  vi.spyOn(console, 'error').mockImplementation(() => undefined);
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe('createHandler', () => {
  it('awaits promised route params before validation', async () => {
    const handler = createHandler(
      { params: z.object({ id: z.string().min(1) }) },
      async (_req, { params }) => NextResponse.json({ id: params.id }),
    );

    const res = await handler(makeRequest(), { params: Promise.resolve({ id: 'doc-1' }) });

    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ id: 'doc-1' });
  });

  it('returns 400 when promised route params fail validation', async () => {
    const handler = createHandler(
      { params: z.object({ id: z.string().min(1) }) },
      async () => NextResponse.json({ ok: true }),
    );

    const res = await handler(makeRequest(), { params: Promise.resolve({ id: '' }) });
    const body = await res.json();

    expect(res.status).toBe(400);
    expect(body.success).toBe(false);
    expect(body.errors[0]).toMatch(/params.id/);
  });

  it('returns explicit HttpError status and message', async () => {
    const handler = createHandler({}, async () => {
      throw new HttpError(418, 'Teapot');
    });

    const res = await handler(makeRequest());

    expect(res.status).toBe(418);
    expect(await res.json()).toEqual({ success: false, error: 'Teapot' });
  });

  it('returns configured safe messages for mapped errors', async () => {
    class VendorError extends Error {}
    const handler = createHandler(
      {
        errors: [{ match: VendorError, status: 502, message: 'Upstream service unavailable' }],
      },
      async () => {
        throw new VendorError('provider secret leaked in raw message');
      },
    );

    const res = await handler(makeRequest());

    expect(res.status).toBe(502);
    expect(await res.json()).toEqual({
      success: false,
      error: 'Upstream service unavailable',
    });
  });

  it('does not return raw messages for unexpected errors', async () => {
    const handler = createHandler({}, async () => {
      throw new Error('Qdrant URL http://internal-host:6333 failed');
    });

    const res = await handler(makeRequest());

    expect(res.status).toBe(500);
    expect(await res.json()).toEqual({ success: false, error: 'Internal server error' });
    expect(console.error).toHaveBeenCalledWith(
      '[Handler]',
      expect.objectContaining({
        url: '/api/test',
        method: 'GET',
        name: 'Error',
        error: 'Qdrant URL http://internal-host:6333 failed',
      }),
    );
  });
});
