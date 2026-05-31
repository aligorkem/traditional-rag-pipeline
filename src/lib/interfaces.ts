export interface ChunkMetadata {
  source: string;
  uploadedAt: string;
}

export interface DocumentMetadata {
  source: string;
  uploadedAt: string;
  chunkCount: number;
}

export interface RAGResult {
  response: LLMResponse;
  sources: Array<{ content: string; source: string }>;
}

export interface DocumentRecord {
  filename: string;
  chunkCount: number;
  uploadedAt: string;
}

export interface LLMResponse {
  answer: string;
  reason: string;
}
