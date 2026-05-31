'use client';

import { useRef, useState, useEffect } from 'react';

interface Document {
  filename: string;
  chunkCount: number;
  uploadedAt: string;
}

export default function FileUpload() {
  const [documents, setDocuments] = useState<Document[]>([]);
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);
  const [dragging, setDragging] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);

  const loadDocuments = async () => {
    try {
      const res = await fetch('/api/documents');
      const data = await res.json();
      if (!res.ok) throw new Error(data.error ?? 'Failed to load documents');
      setDocuments(data.documents ?? []);
    } catch {
      setError('Failed to load documents');
    }
  };

  useEffect(() => {
    loadDocuments();
  }, []);

  const uploadFile = async (file: File) => {
    setUploading(true);
    setError(null);
    setSuccessMessage(null);
    const form = new FormData();
    form.append('file', file);
    try {
      const res = await fetch('/api/upload', { method: 'POST', body: form });
      const data = await res.json();
      if (res.ok) {
        setSuccessMessage(`"${data.filename}" uploaded — ${data.chunkCount} chunks`);
        await loadDocuments();
      } else {
        setError(data.error ?? 'Upload failed');
      }
    } catch {
      setError('Upload failed. Check the console.');
    } finally {
      setUploading(false);
      // Reset input value so the same file can be re-selected after a failure
      if (inputRef.current) inputRef.current.value = '';
    }
  };

  const onDrop = (e: React.DragEvent) => {
    e.preventDefault();
    setDragging(false);
    const file = e.dataTransfer.files[0];
    if (file) uploadFile(file);
  };

  return (
    <div className="flex flex-col gap-4">
      {/* Drop zone */}
      <div
        onDragOver={(e) => {
          e.preventDefault();
          setDragging(true);
        }}
        onDragLeave={() => setDragging(false)}
        onDrop={onDrop}
        onClick={() => inputRef.current?.click()}
        className={`border-2 border-dashed rounded-xl p-8 text-center cursor-pointer transition-colors
          ${dragging ? 'border-blue-500 bg-blue-50' : 'border-gray-300 hover:border-blue-400 hover:bg-gray-50'}`}
      >
        <p className="text-gray-500 text-sm">
          {uploading ? 'Processing...' : 'Drop a file here or click to browse'}
        </p>
        <p className="text-gray-400 text-xs mt-1">PDF, TXT, Markdown</p>
        <input
          ref={inputRef}
          type="file"
          accept=".pdf,.txt,.md"
          className="hidden"
          onChange={(e) => {
            const f = e.target.files?.[0];
            if (f) uploadFile(f);
          }}
        />
      </div>

      {/* Status messages */}
      {error && <p className="text-sm px-3 py-2 rounded-lg bg-red-50 text-red-600">{error}</p>}
      {successMessage && (
        <p className="text-sm px-3 py-2 rounded-lg bg-green-50 text-green-700">{successMessage}</p>
      )}

      {/* Document list */}
      {documents.length > 0 && (
        <div>
          <h3 className="text-sm font-semibold text-gray-600 mb-2">Your files</h3>
          <ul className="space-y-1">
            {documents.map((doc) => (
              <li
                key={doc.filename}
                className="flex justify-between items-center text-sm bg-gray-50 rounded-lg px-3 py-2"
              >
                <span className="font-medium text-gray-700 truncate max-w-[60%]">
                  {doc.filename}
                </span>
                <span className="text-gray-400 text-xs">{doc.chunkCount} chunks</span>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}
