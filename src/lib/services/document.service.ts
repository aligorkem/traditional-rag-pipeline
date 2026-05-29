import { getQdrantClient, DOCUMENTS_COLLECTION_NAME } from '../qdrant';
import type { DocumentMetadata, DocumentRecord } from '../interfaces';

export type { DocumentRecord };

export async function listDocuments(): Promise<DocumentRecord[]> {
  const client = getQdrantClient();

  const result = await client.scroll(DOCUMENTS_COLLECTION_NAME, {
    with_payload: true,
    with_vector: false,
    limit: 1000,
  });

  // TODO: This logic support up to 1000 documents.
  // In production, consider implementing multi page loop here

  return result.points.map((point) => {
    const p = point.payload as unknown as DocumentMetadata;
    return { filename: p.source, chunkCount: p.chunkCount, uploadedAt: p.uploadedAt };
  });
}
