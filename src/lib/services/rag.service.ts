/**
 * @file rag.ts - traditional-rag-pipeline
 *
 * Core RAG logic. Embeds the query, retrieves the closest chunks from
 * Qdrant, sends them to the chat model, and returns the answer with
 * source references.
 *
 * @example
 * const { response, sources } = await queryRAG('What is the refund policy?');
 */
import { OpenAIEmbeddings, ChatOpenAI } from '@langchain/openai';
import { QdrantVectorStore } from '@langchain/qdrant';
import { HumanMessage, SystemMessage, type BaseMessage } from '@langchain/core/messages';
import type { DocumentInterface } from '@langchain/core/documents';
import { z } from 'zod';
import { getQdrantClient, CHUNKS_COLLECTION_NAME } from '../qdrant';
import {
  EMBEDDING_MODEL,
  CHAT_MODEL,
  TOP_K,
  MAX_EMBEDDING_RETRIES,
  MIN_SIMILARITY_SCORE,
} from '../constants';
import { RAG_SYSTEM_PROMPT, buildRagUserPrompt } from '../prompts';
import type { RAGResult, ChunkMetadata, LLMResponse } from '../interfaces';

export type { RAGResult };

const LLMResponseSchema = z.object({
  answer: z.string(),
  reason: z.string(),
});

// --- Singletons: one instance per process, reused across requests ---

let embeddings: OpenAIEmbeddings | null = null;
let llm: ChatOpenAI | null = null;

// Promise-based singleton matching _collectionReady in qdrant.ts.
// Resets on failure so the next request retries cleanly.
let vectorStorePromise: Promise<QdrantVectorStore> | null = null;

function getEmbeddings(): OpenAIEmbeddings {
  if (!embeddings)
    embeddings = new OpenAIEmbeddings({
      model: EMBEDDING_MODEL,
      maxRetries: MAX_EMBEDDING_RETRIES,
    });
  return embeddings;
}

function getLLM(): ChatOpenAI {
  if (!llm) llm = new ChatOpenAI({ model: CHAT_MODEL, temperature: 0 });
  return llm;
}

function getVectorStore(): Promise<QdrantVectorStore> {
  if (!vectorStorePromise) {
    vectorStorePromise = QdrantVectorStore.fromExistingCollection(getEmbeddings(), {
      client: getQdrantClient(),
      collectionName: CHUNKS_COLLECTION_NAME,
    }).catch((err) => {
      vectorStorePromise = null;
      throw err;
    });
  }
  return vectorStorePromise;
}

export async function queryRAG(question: string): Promise<RAGResult> {
  const vectorStore = await getVectorStore();

  // Retrieve the top-K most relevant chunks with their similarity scores
  let resultsWithScore: [DocumentInterface, number][];
  try {
    resultsWithScore = await vectorStore.similaritySearchWithScore(question, TOP_K);
  } catch (err) {
    throw new Error(`Vector search failed: ${err instanceof Error ? err.message : String(err)}`);
  }

  // TODO: In production, you shouldn't use console.log, you can use pino or winston
  console.log(
    '[RAG] retrieved chunks:',
    resultsWithScore.map(([doc, score]) => ({
      score,
      source: (doc.metadata as ChunkMetadata).source,
      chars: doc.pageContent.length,
      preview: `${doc.pageContent.slice(0, 80)}...`,
    })),
  );

  // Reject chunks below the similarity threshold. Weak matches produce hallucinations.
  // MIN_SIMILARITY_SCORE is set in constants.ts.
  const relevantResults = resultsWithScore
    .filter(([, score]) => score >= MIN_SIMILARITY_SCORE)
    .map(([doc]) => doc);

  console.log(
    `[RAG] ${relevantResults.length}/${resultsWithScore.length} chunks passed threshold ${MIN_SIMILARITY_SCORE}`,
  );

  // No documents ingested yet. Return a helpful message instead of an empty answer.
  if (resultsWithScore.length === 0) {
    return {
      response: {
        answer: 'No documents have been uploaded yet. Please upload a PDF or text file first.',
        reason: '',
      },
      sources: [],
    };
  }

  // All chunks retrieved but none passed the score threshold. Return a low-relevance response.
  if (relevantResults.length === 0) {
    return {
      response: {
        answer:
          "I don't have enough information in the uploaded documents to answer this question.",
        reason: '',
      },
      sources: [],
    };
  }

  // TODO: In production, reranking would be implemented here to improve result quality before passing chunks to the LLM
  // Implement reranking here

  // Build the LLM prompt. All template strings live in prompts.ts.
  let response: BaseMessage;
  try {
    response = await getLLM().invoke([
      new SystemMessage(RAG_SYSTEM_PROMPT),
      new HumanMessage(
        buildRagUserPrompt(
          relevantResults.map((d) => d.pageContent),
          question,
        ),
      ),
    ]);
  } catch (err) {
    throw new Error(`LLM invocation failed: ${err instanceof Error ? err.message : String(err)}`);
  }

  // It parses and validates the response from LLM.
  const llmResponse = parseResponse(response.content);

  // TODO: consider implementing a fallback function that handles incorrect formats

  return {
    response: llmResponse,
    sources: relevantResults.map((doc) => ({
      content: doc.pageContent,
      // metadata.source is set during ingest. Falls back to "Unknown" if missing.
      source: (doc.metadata as ChunkMetadata).source ?? 'Unknown',
    })),
  };
}

export function parseResponse(content: unknown): LLMResponse {
  const rawString = normalizeMessageContent(content);
  try {
    const parsed = JSON.parse(rawString);
    return LLMResponseSchema.parse(parsed);
  } catch {
    return { answer: rawString, reason: '' };
  }
}

// Normalises LangChain message content to a plain string.
// response.content can be: string | (string | { type: string; text: string })[]
// Exported so it can be unit-tested without invoking the LLM.
export function normalizeMessageContent(content: unknown): string {
  if (content == null) return '';
  if (typeof content === 'string') return content;
  if (Array.isArray(content)) {
    return content
      .map((part) => {
        if (typeof part === 'string') return part;
        // Structured content part: extract the text field.
        if (part && typeof part === 'object' && 'text' in part) return String(part.text);
        return '';
      })
      .filter(Boolean)
      .join('\n');
  }
  // Fallback for any unexpected type
  return String(content);
}
