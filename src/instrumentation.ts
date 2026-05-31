/**
 * @file instrumentation.ts - traditional-rag-pipeline
 *
 * Next.js instrumentation hook. Runs once when the server process starts,
 * before any route handler is invoked. Validates required environment
 * variables here so the server fails fast with a clear message rather
 * than surfacing a cryptic error on the first request.
 *
 * @see https://nextjs.org/docs/app/building-your-application/optimizing/instrumentation
 */
import { ensureChunksCollection, ensureDocumentsCollection } from './lib/qdrant';

export async function register() {
  // This function runs once when the server process starts
  // Implement whatever necessary to setup and check the RAG pipeline here for demo purposes

  if (!process.env.OPENAI_API_KEY) {
    throw new Error(
      'OPENAI_API_KEY is missing. Add it to your .env file before starting the server.',
    );
  }

  // Ensure the collections are created
  await ensureChunksCollection();
  await ensureDocumentsCollection();
}
