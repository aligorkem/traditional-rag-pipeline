# traditional-rag-pipeline

This is a sample project showing how a traditional RAG pipeline works end to end. Full article below.
https://aligorkem.medium.com/rag-in-practice-working-example-to-get-you-started-05d3272b64a7

Upload PDFs, text, or Markdown files, then ask questions about them. Answers come from your documents with inline source citations.

## Stack

| Layer          | Technology                                                   |
| -------------- | ------------------------------------------------------------ |
| Frontend + API | Next.js 16, React 19 (App Router, TypeScript)                |
| LLM            | `gpt-4o-mini` via `@langchain/openai`                        |
| Embeddings     | `text-embedding-3-small` (1536 dims) via `@langchain/openai` |
| Vector DB      | Qdrant (cosine similarity)                                   |
| PDF parsing    | `PDFLoader` from `@langchain/community`                      |
| Styling        | Tailwind CSS v3                                              |
| Validation     | Zod                                                          |

## Prerequisites

- [Docker Desktop](https://www.docker.com/products/docker-desktop/) (or Docker + Compose)
- An [OpenAI API key](https://platform.openai.com/api-keys)

## Quickstart

```bash
# 1. Clone the repo
git clone https://github.com/aligorkem/traditional-rag-pipeline
cd traditional-rag-pipeline

# 2. Create a .env file with your OpenAI key (.env.example has a sample)
echo "OPENAI_API_KEY=sk-..." > .env

# 3. Run docker-compose — this builds the app and starts Qdrant
docker-compose up --build

# 4. Open the UI
open http://localhost:3000
```

Docker Compose waits for Qdrant to pass its health check before starting the app, so you don't need to manage startup order manually.

## Try it yourself

<img src="docs/screenshots/UI_RAG_Pipeline.jpg" width="600" alt="Upload UI" />

The `docs/` folder has three sample policy documents ready to upload:

- `returns-policy.pdf`
- `warranty-policy.pdf`
- `shipping-policy.pdf`

Upload all three, then try these questions:

- What is the standard return window?
- Can I return an opened electronic item?
- What is the warranty period for laptops?
- What is not covered under warranty?

<img src="docs/screenshots/RAG_Pipeline_QA.jpg" width="600" alt="Q&A UI" />

## How it works

### Ingestion

```
Upload file → detect type → load text (PDFLoader / blob.text())
           → chunk (RecursiveCharacterTextSplitter, 2000 chars / 400 overlap)
           → embed (text-embedding-3-small)
           → store in Qdrant (cosine, 1536 dims)
```

### Query

```
Question → embed → similarity search (top-4, score >= 0.4)
         → build prompt with numbered context chunks
         → gpt-4o-mini (temperature 0, JSON output)
         → parse {"answer": "..."} → return answer + sources
```

The LLM is instructed to cite context chunks inline (e.g. `[1]`, `[2][3]`) and respond in a structured JSON envelope so the answer is reliably extractable.

## API

### `POST /api/upload`

Accepts a file and indexes it into Qdrant.

**Request:** `multipart/form-data` with a `file` field (`.pdf`, `.txt`, `.md`, max 50 MB).

**Response:**

```json
{ "success": true, "filename": "doc.pdf", "chunkCount": 42 }
```

### `POST /api/query`

Runs a question through the RAG pipeline and returns an answer with sources.

**Request:**

```json
{ "question": "What is the main topic of the document?" }
```

**Response:**

```json
{
  "response": { "answer": "The document covers... [1]", "reason": "..." },
  "sources": [{ "content": "...excerpt...", "source": "doc.pdf" }]
}
```

### `GET /api/documents`

Returns all indexed documents with chunk counts and upload timestamps.

**Response:**

```json
{
  "documents": [
    { "filename": "doc.pdf", "chunkCount": 42, "uploadedAt": "2025-01-01T00:00:00.000Z" }
  ]
}
```

## Development

```bash
# Install dependencies
npm install

# Start Qdrant locally (required for dev)
docker-compose up qdrant

# Start Next.js dev server
cp .env.example .env   # fill in your key
npm run dev            # http://localhost:3000

# Run tests
npm test

# Run tests with coverage
npm run test:coverage
```

## Environment variables

| Variable         | Required | Description                                   |
| ---------------- | -------- | --------------------------------------------- |
| `OPENAI_API_KEY` | Yes      | Your OpenAI secret key                        |
| `QDRANT_URL`     | No       | Qdrant URL (default: `http://localhost:6333`) |

Copy `.env.example` to `.env` and fill in your key. The `.env` file is gitignored and never committed.

## Project structure

```
src/
├── instrumentation.ts              # OpenTelemetry / Next.js instrumentation hook
├── app/
│   ├── layout.tsx                  # Root layout
│   ├── page.tsx                    # Single-page UI (upload + Q&A)
│   └── api/
│       ├── upload/route.ts         # POST — ingest file into Qdrant
│       ├── query/route.ts          # POST — RAG query → answer
│       ├── documents/route.ts      # GET  — list ingested documents
│       └── __tests__/              # Route handler tests
├── components/
│   ├── FileUpload.tsx              # Upload form + document list
│   └── QueryInterface.tsx          # Question input + answer display
└── lib/
    ├── constants.ts                # Model names, chunk sizes, limits
    ├── prompts.ts                  # LLM prompt templates
    ├── schemas.ts                  # Zod schemas + file validation
    ├── interfaces.ts               # Shared TypeScript interfaces
    ├── api-handler.ts              # Request validation + error handling middleware
    ├── qdrant.ts                   # Qdrant client singleton + collection helpers
    ├── services/
    │   ├── ingest.service.ts       # load → split → embed → store
    │   ├── rag.service.ts          # embed → search → generate
    │   └── document.service.ts     # list ingested documents
    └── __tests__/                  # Unit tests for lib modules
```

## Data persistence

Qdrant stores data in a named Docker volume (`qdrant_storage`). Documents survive container restarts. To wipe all data:

```bash
docker-compose down -v
```
