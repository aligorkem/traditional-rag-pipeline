/**
 * @file route.ts - traditional-rag-pipeline (POST /api/query)
 *
 * Accepts a JSON body with a question field, runs it through the RAG
 * pipeline, and returns the answer with source chunk references.
 */
import { NextResponse } from 'next/server';
import { queryRAG } from '@/lib/services/rag.service';
import { QueryRequestSchema } from '@/lib/schemas';
import { createHandler } from '@/lib/api-handler';

export const runtime = 'nodejs';

// createHandler validates required params using Zod before calling the handler.
// Invalid/missing question → { success: false, errors: ["body.question: ..."] } 400.
// Unexpected throws inside the handler → 500 with PII-safe logging.
export const POST = createHandler(
  { body: QueryRequestSchema },
  async (_req, { body }) => {
    const result = await queryRAG(body.question);
    return NextResponse.json(result);
  },
);
