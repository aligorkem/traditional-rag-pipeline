/**
 * @file route.ts - traditional-rag-pipeline (POST /api/upload)
 *
 * Validates the uploaded PDF, ingests it into Qdrant, and returns the
 * stored document ID. Returns 409 if the filename was already indexed.
 */
import { NextResponse } from 'next/server';
import { DuplicateDocumentError, ingestDocument } from '@/lib/services/ingest.service';
import { parseUploadFile } from '@/lib/schemas';
import { createHandler } from '@/lib/api-handler';

// nodejs runtime required for file I/O and LangChain loaders
export const runtime = 'nodejs';
// Allow extra time for large file parsing + embedding API calls
export const maxDuration = 60;

export const POST = createHandler(
  {
    errors: [
      { match: DuplicateDocumentError, status: 409, message: 'Document already exists' },
      {
        when: (e) => e.message.includes('No text could be extracted'),
        status: 400,
        message: 'No text could be extracted from this file',
      },
    ],
  },
  async (req) => {
    const file = await parseUploadFile(req);
    const { chunkCount } = await ingestDocument(file);
    return NextResponse.json({ success: true, filename: file.name, chunkCount });
  },
);
