import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

vi.mock('../qdrant', () => ({
  getQdrantClient: vi.fn(),
  CHUNKS_COLLECTION_NAME: 'chunks',
}));

vi.mock('@langchain/openai', () => ({
  OpenAIEmbeddings: vi.fn(),
  ChatOpenAI: vi.fn(),
}));

vi.mock('@langchain/qdrant', () => ({
  QdrantVectorStore: { fromExistingCollection: vi.fn() },
}));

import { getQdrantClient } from '../qdrant';
import { OpenAIEmbeddings, ChatOpenAI } from '@langchain/openai';
import { QdrantVectorStore } from '@langchain/qdrant';
import { queryRAG } from '../services/rag.service';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
const MockGetQdrantClient = getQdrantClient as any;
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const MockOpenAIEmbeddings = OpenAIEmbeddings as any;
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const MockChatOpenAI = ChatOpenAI as any;
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const MockVectorStore = QdrantVectorStore as any;

describe('queryRAG', () => {
  const mockSimilaritySearchWithScore = vi.fn();
  const mockInvoke = vi.fn();

  beforeEach(() => {
    MockGetQdrantClient.mockReturnValue({});
    MockOpenAIEmbeddings.mockImplementation(function (this: Record<string, unknown>) {});
    MockChatOpenAI.mockImplementation(function (this: Record<string, unknown>) {
      this.invoke = mockInvoke;
    });
    MockVectorStore.fromExistingCollection.mockResolvedValue({
      similaritySearchWithScore: mockSimilaritySearchWithScore,
    });
    // Default: return one relevant chunk
    mockSimilaritySearchWithScore.mockResolvedValue([
      [{ pageContent: 'chunk content', metadata: { source: 'doc.pdf' } }, 0.9],
    ]);
    mockInvoke.mockResolvedValue({ content: JSON.stringify({ answer: 'test answer' }) });
  });

  afterEach(() => {
    vi.clearAllMocks();
  });

  // ---- Fix #1: Error handling ----

  it('throws a descriptive error when similarity search fails', async () => {
    mockSimilaritySearchWithScore.mockRejectedValue(new Error('connection refused'));

    await expect(queryRAG('test question')).rejects.toThrow(
      'Vector search failed: connection refused',
    );
  });

  it('throws a descriptive error when LLM invocation fails', async () => {
    mockInvoke.mockRejectedValue(new Error('rate limit exceeded'));

    await expect(queryRAG('test question')).rejects.toThrow(
      'LLM invocation failed: rate limit exceeded',
    );
  });

  // ---- Fix #3: Singleton instances ----

  it('reuses the same OpenAIEmbeddings instance across queryRAG calls', async () => {
    await queryRAG('first question');
    MockOpenAIEmbeddings.mockClear();
    await queryRAG('second question');

    // Singleton: second call must not construct a new instance
    expect(MockOpenAIEmbeddings).not.toHaveBeenCalled();
  });

  it('reuses the same ChatOpenAI instance across queryRAG calls', async () => {
    await queryRAG('first question');
    MockChatOpenAI.mockClear();
    await queryRAG('second question');

    expect(MockChatOpenAI).not.toHaveBeenCalled();
  });

  it('reuses the same QdrantVectorStore instance across queryRAG calls', async () => {
    await queryRAG('first question');
    MockVectorStore.fromExistingCollection.mockClear();
    await queryRAG('second question');

    expect(MockVectorStore.fromExistingCollection).not.toHaveBeenCalled();
  });
});
