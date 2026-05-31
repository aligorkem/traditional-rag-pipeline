import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { normalizeMessageContent } from '../services/rag.service';

vi.mock('../qdrant', () => ({
  ensureChunksCollection: vi.fn().mockResolvedValue(undefined),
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

import { queryRAG } from '../services/rag.service';
import { ChatOpenAI } from '@langchain/openai';
import { QdrantVectorStore } from '@langchain/qdrant';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
const MockChatOpenAI = ChatOpenAI as any;
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const MockVectorStore = QdrantVectorStore as any;

describe('queryRAG', () => {
  const mockSimilaritySearch = vi.fn();
  const mockInvoke = vi.fn();

  beforeEach(() => {
    MockVectorStore.fromExistingCollection.mockResolvedValue({
      similaritySearchWithScore: mockSimilaritySearch,
    });
    // Must use a regular function (not arrow) so it can be called with `new`
    MockChatOpenAI.mockImplementation(function (this: Record<string, unknown>) {
      this.invoke = mockInvoke;
    });
  });

  afterEach(() => {
    vi.clearAllMocks();
  });

  it('returns answer and sources on normal flow', async () => {
    const doc = { pageContent: 'relevant content', metadata: { source: 'test.pdf' } };
    mockSimilaritySearch.mockResolvedValue([[doc, 0.9]]);
    mockInvoke.mockResolvedValue({ content: '{"answer": "test answer", "reason": "because"}' });

    const result = await queryRAG('what is this?');

    expect(result.response.answer).toBe('test answer');
    expect(result.sources).toHaveLength(1);
    expect(result.sources[0].source).toBe('test.pdf');
    expect(result.sources[0].content).toBe('relevant content');
  });

  it('returns empty-collection message when no documents found', async () => {
    mockSimilaritySearch.mockResolvedValue([]);

    const result = await queryRAG('what is this?');

    expect(result.response.answer).toContain('No documents have been uploaded yet');
    expect(result.sources).toHaveLength(0);
  });

  it('filters out low-similarity results and returns low-relevance message', async () => {
    const doc = { pageContent: 'vaguely related', metadata: { source: 'test.pdf' } };
    mockSimilaritySearch.mockResolvedValue([[doc, 0.3]]);

    const result = await queryRAG('what is this?');

    expect(result.response.answer).toContain("don't have enough information");
    expect(result.sources).toHaveLength(0);
  });

  it('falls back to raw string when LLM returns non-JSON', async () => {
    const doc = { pageContent: 'relevant content', metadata: { source: 'test.pdf' } };
    mockSimilaritySearch.mockResolvedValue([[doc, 0.9]]);
    mockInvoke.mockResolvedValue({ content: 'plain text answer without json' });

    const result = await queryRAG('what is this?');

    expect(result.response.answer).toBe('plain text answer without json');
  });
});

describe('normalizeMessageContent', () => {
  it('returns a plain string unchanged', () => {
    expect(normalizeMessageContent('hello')).toBe('hello');
  });
  it('joins an array of strings with newlines', () => {
    expect(normalizeMessageContent(['hello', 'world'])).toBe('hello\nworld');
  });
  it('extracts text from structured content parts', () => {
    expect(normalizeMessageContent([{ type: 'text', text: 'answer' }])).toBe('answer');
  });
  it('skips empty parts', () => {
    expect(normalizeMessageContent(['valid', ''])).toBe('valid');
  });
  it('returns empty string for null', () => {
    expect(normalizeMessageContent(null)).toBe('');
  });
  it('returns empty string for undefined', () => {
    expect(normalizeMessageContent(undefined)).toBe('');
  });
  it('converts unexpected types to string', () => {
    expect(normalizeMessageContent(42)).toBe('42');
  });
});
