import type { NextConfig } from 'next';

const nextConfig: NextConfig = {
  output: 'standalone',
  // Prevents Next.js/webpack from bundling these packages.
  // They are loaded at runtime by Node.js directly (CJS/ESM handled natively).
  // Required for: pdf-parse (test file side-effect), LangChain (ESM packages).
  // Note: bodySizeLimit in serverActions only affects Server Actions, NOT Route Handlers.
  // The upload route enforces its own explicit file-size validation.
  serverExternalPackages: [
    'pdf-parse',
    '@langchain/community',
    '@langchain/openai',
    '@langchain/qdrant',
    '@langchain/textsplitters',
    '@langchain/core',
    'langchain',
    '@qdrant/js-client-rest',
  ],
};

export default nextConfig;
