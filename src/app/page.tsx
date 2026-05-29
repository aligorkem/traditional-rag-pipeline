import FileUpload from '@/components/FileUpload';
import QueryInterface from '@/components/QueryInterface';

export default function Home() {
  return (
    <main className="max-w-5xl mx-auto px-4 py-10">
      <div className="mb-8">
        <h1 className="text-2xl font-bold text-gray-900">RAG Pipeline</h1>
        <p className="text-gray-500 text-sm mt-1">
          Your questions, answered from your own files.
        </p>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
        {/* Left panel: document management */}
        <div className="bg-white rounded-2xl shadow-sm border border-gray-200 p-6">
          <h2 className="font-semibold text-gray-800 mb-4">Documents</h2>
          <FileUpload />
        </div>

        {/* Right panel: question & answer */}
        <div className="bg-white rounded-2xl shadow-sm border border-gray-200 p-6">
          <h2 className="font-semibold text-gray-800 mb-4">Ask</h2>
          <QueryInterface />
        </div>
      </div>
    </main>
  );
}
