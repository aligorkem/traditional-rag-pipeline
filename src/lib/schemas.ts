/**
 * @file schemas.ts - traditional-rag-pipeline
 *
 * Zod schemas for API request validation and file upload checks.
 * QueryRequestSchema covers the query endpoint body. validateUploadedFile
 * checks size, extension, and returns the raw buffer so callers don't
 * have to read the stream twice.
 *
 * @example
 * const parsed = QueryRequestSchema.parse(await req.json());
 * const { buffer, filename } = await validateUploadedFile(req);
 */
import { z } from 'zod';
import { NextRequest } from 'next/server';
import { ALLOWED_EXTENSIONS, MAX_UPLOAD_BYTES } from './constants';
import { HttpError } from './api-handler';

// Zod schema for POST /api/query request body
export const QueryRequestSchema = z.object({
  question: z.string().trim().min(1, 'Question is required'),
});

// Zod schema for the RAG result returned to the client
export const RAGResultSchema = z.object({
  response: z.object({
    answer: z.string(),
    reason: z.string(),
  }),
  sources: z.array(
    z.object({
      content: z.string(),
      source: z.string(),
    }),
  ),
});

export async function parseUploadFile(req: NextRequest): Promise<File> {
  let formData: FormData;
  try {
    formData = await req.formData();
  } catch {
    throw new HttpError(400, 'Invalid multipart form data');
  }
  const file = formData.get('file');
  if (!(file instanceof File)) throw new HttpError(400, 'No file provided');
  const err = validateUploadedFile(file);
  if (err) throw new HttpError(400, err.error);
  return file;
}

// Validates File metadata for POST /api/upload (File objects aren't Zod-parseable)
export function validateUploadedFile(file: File): { error: string } | null {
  if (file.size === 0) return { error: 'File is empty' };
  if (file.size > MAX_UPLOAD_BYTES) return { error: 'File is too large. Maximum size is 50 MB.' };
  const ext = file.name.split('.').pop()?.toLowerCase() ?? '';
  if (!(ALLOWED_EXTENSIONS as readonly string[]).includes(ext)) {
    return { error: `Unsupported file type. Allowed: ${ALLOWED_EXTENSIONS.join(', ')}` };
  }
  return null;
}
