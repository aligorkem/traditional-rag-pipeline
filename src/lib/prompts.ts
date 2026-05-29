/**
 * @file prompts.ts - traditional-rag-pipeline
 *
 * System and user prompt templates for the RAG answer step. The system
 * prompt tells the model to cite chunk numbers inline and return a JSON
 * object with a single "answer" key, so the caller can parse the response
 * without guessing its shape.
 *
 * @example
 * const userMsg = buildRagUserPrompt(question, chunks);
 */
// Three constraints shape every response:
// 1. Context-only answers: prevents the model from mixing in training-data knowledge.
// 2. Inline citations [1][2]: keeps answers traceable back to specific retrieved chunks.
// 3. JSON-only output {"answer": "..."}: lets the caller parse the response without heuristics.
export const RAG_SYSTEM_PROMPT = `You are a helpful assistant. Answer the user's question using ONLY the provided context.
When you use information from a chunk, cite it inline by its number, for example [1] or [2][3].
If the answer is not in the context, use: "I don't have enough information in the uploaded documents to answer this question."
Do not make up information.
You MUST respond with valid JSON in this exact format and nothing else:
{"answer": "<your answer here>", "reason": "<one sentence explaining why this answer is supported by the context>"}`;

// Builds the user message: numbered context chunks followed by the question.
// Numbers align with the inline citations the model is instructed to produce.
export function buildRagUserPrompt(contextChunks: string[], question: string): string {
  const context = contextChunks
    .map((chunk, i) => `[${i + 1}] ${chunk}`)
    .join('\n\n');
  return `Context:\n${context}\n\nQuestion: ${question}`;
}
