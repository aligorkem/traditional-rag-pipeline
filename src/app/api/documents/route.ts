/**
 * @file route.ts - traditional-rag-pipeline (GET /api/documents)
 *
 * Returns the list of ingested documents with chunk counts and upload timestamps.
 * Never cached — each request reads live data from Qdrant.
 */
import { NextResponse } from 'next/server';
import { listDocuments } from '@/lib/services/document.service';
import { createHandler } from '@/lib/api-handler';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export const GET = createHandler({}, async () => {
  const documents = await listDocuments();
  return NextResponse.json({ documents });
});
