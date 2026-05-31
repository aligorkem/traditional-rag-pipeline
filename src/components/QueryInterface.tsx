'use client';

import { useState } from 'react';
import { z } from 'zod';
import { RAGResultSchema } from '@/lib/schemas';

type QueryResult = z.infer<typeof RAGResultSchema>;
type Source = QueryResult['sources'][number];

export default function QueryInterface() {
  const [question, setQuestion] = useState('');
  const [result, setResult] = useState<QueryResult | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!question.trim()) return;
    setLoading(true);
    setError(null);
    setResult(null);
    try {
      const res = await fetch('/api/query', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ question }),
      });
      const data = await res.json();
      if (res.ok) {
        setResult(data);
      } else {
        // createHandler returns { errors: string[] } for validation failures, { error: string } for 500s
        setError(data.error ?? data.errors?.[0] ?? 'Something went wrong');
      }
    } catch {
      setError('Request failed. Is the server running?');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="flex flex-col gap-4">
      <form onSubmit={submit} className="flex gap-2">
        <input
          type="text"
          value={question}
          onChange={(e) => setQuestion(e.target.value)}
          placeholder="Ask about your files..."
          className="flex-1 border border-gray-300 rounded-lg px-4 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
        />
        <button
          type="submit"
          disabled={loading || !question.trim()}
          className="bg-blue-600 text-white px-4 py-2 rounded-lg text-sm font-medium hover:bg-blue-700 disabled:opacity-50 disabled:cursor-not-allowed"
        >
          {loading ? '...' : 'Ask'}
        </button>
      </form>

      {error && <p className="text-sm text-red-600 bg-red-50 px-3 py-2 rounded-lg">{error}</p>}

      {result && (
        <div className="flex flex-col gap-4">
          {/* Answer */}
          <div className="bg-white border border-gray-200 rounded-xl p-4">
            <p className="text-xs font-semibold text-gray-400 uppercase mb-2">Answer</p>
            <p className="text-gray-800 text-sm leading-relaxed whitespace-pre-wrap">
              {result.response.answer}
            </p>
          </div>

          {/* Sources */}
          {result.sources.length > 0 && (
            <div>
              <p className="text-xs font-semibold text-gray-400 uppercase mb-2">Sources</p>
              <div className="flex flex-col gap-2">
                {result.sources.map((src, i) => (
                  <details
                    key={i}
                    className="bg-gray-50 border border-gray-100 rounded-lg px-3 py-2"
                  >
                    <summary className="text-xs font-medium text-gray-500 cursor-pointer">
                      {src.source}
                    </summary>
                    <p className="text-xs text-gray-600 mt-2 leading-relaxed line-clamp-6">
                      {src.content}
                    </p>
                  </details>
                ))}
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
