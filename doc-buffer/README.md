# Document Buffer Service

A lightweight service for uploading, summarizing, and forwarding documents to your custom law LLM using free Gemini API.

## Features

- ✅ **Multi-format support**: PDF, TXT, DOCX, PNG, JPEG, WebP, GIF
- ✅ **Free Gemini 2.0 Flash summarization**: No cost for doc summarization
- ✅ **In-memory buffering**: Fast, temporary storage for documents
- ✅ **Drag-and-drop UI**: React component with Copilot-style file upload
- ✅ **Flexible law LLM integration**: Send summaries to any custom API
- ✅ **Caching**: Summaries cached to avoid re-processing

## Setup

### 1. Install Dependencies

```bash
cd doc-buffer
npm install
```

### 2. Get Free Gemini API Key

1. Go to [Google AI Studio](https://aistudio.google.com)
2. Click **"Get API Key"**
3. Create a new API key
4. Copy the key

### 3. Configure Environment

```bash
cp .env.example .env
# Edit .env and paste your Gemini API key and Law LLM endpoint
```

Example `.env`:
```
GEMINI_API_KEY=your_free_gemini_api_key_here
PORT=3001
LAW_LLM_MODEL=https://your-law-llm-endpoint/api/analyze
LAW_LLM_API_KEY=your_law_llm_api_key_here
```

### 4. Run the Server

```bash
npm start
# or for development with auto-reload:
npm run dev
```

The service will run on `http://localhost:3001`

## API Endpoints

### Upload Documents
```bash
POST /api/upload
Content-Type: multipart/form-data

Body: documents (file array, max 10 files)

Response:
{
  "success": true,
  "uploaded": [
    {
      "id": "doc-xxx-yyy",
      "filename": "contract.pdf",
      "size": 245000,
      "status": "buffered"
    }
  ],
  "bufferSize": 1
}
```

### List Buffered Documents
```bash
GET /api/documents

Response:
{
  "documents": [
    {
      "id": "doc-xxx-yyy",
      "filename": "contract.pdf",
      "mimetype": "application/pdf",
      "size": 245000,
      "uploadedAt": "2024-05-04T...",
      "summarized": false,
      "textPreview": "This Agreement is entered into..."
    }
  ],
  "count": 1
}
```

### Summarize Single Document
```bash
POST /api/summarize/:docId

Response:
{
  "docId": "doc-xxx-yyy",
  "filename": "contract.pdf",
  "cached": false,
  "success": true,
  "summary": "This contract outlines...",
  "model": "gemini-2.0-flash",
  "timestamp": "2024-05-04T..."
}
```

### Summarize All Documents
```bash
POST /api/summarize-all

Response:
{
  "summarized": [
    {
      "docId": "doc-xxx-yyy",
      "filename": "contract.pdf",
      "cached": false,
      "success": true,
      "summary": "..."
    }
  ],
  "count": 1
}
```

### Get All Summaries
```bash
GET /api/summaries

Response:
{
  "summaries": [
    {
      "docId": "doc-xxx-yyy",
      "filename": "contract.pdf",
      "summary": "This contract outlines...",
      "timestamp": "2024-05-04T..."
    }
  ],
  "count": 1
}
```

### Send to Law LLM
```bash
POST /api/send-to-law-llm
Content-Type: application/json

Body:
{
  "query": "Analyze these contracts for liability clauses"
}

# Law LLM endpoint configured via LAW_LLM_MODEL in .env
# API key sent via Authorization header (LAW_LLM_API_KEY from .env)

Response:
{
  "success": true,
  "lawLlmResponse": { ... },  // Whatever your law LLM returns
  "documentsSent": 1,
  "endpoint": "https://your-law-llm-endpoint/api/analyze"
}
```

### Clear Buffer
```bash
DELETE /api/buffer/clear

Response:
{
  "success": true,
  "message": "Buffer cleared"
}
```

### Health Check
```bash
GET /api/health

Response:
{
  "status": "ok",
  "service": "doc-buffer",
  "uptime": 123.45,
  "documentCount": 2,
  "summaryCount": 1
}
```

## React Component Usage

```tsx
import { DocumentBuffer } from './client/DocumentBuffer';

export default function Page() {
  return <DocumentBuffer apiUrl="http://localhost:3001" />;
}
```

Or use just the upload component:

```tsx
import { DocumentUploadComponent } from './client/DocumentUploadComponent';

export default function UploadPage() {
  return (
    <DocumentUploadComponent
      apiUrl="http://localhost:3001"
      onUploadComplete={(files) => {
        console.log('Uploaded:', files);
      }}
    />
  );
}
```

## Integration with Your Law LLM

The service reads `LAW_LLM_MODEL` and `LAW_LLM_API_KEY` from `.env` and automatically forwards document summaries with this payload:

```javascript
{
  documents: [
    { filename: "contract.pdf", summary: "..." },
    { filename: "agreement.docx", summary: "..." }
  ],
  query: "User's query or default 'Analyze these documents'",
  timestamp: "2024-05-04T..."
}
```

The API key is sent as `Authorization: Bearer <LAW_LLM_API_KEY>` header.

## Architecture

```
doc-buffer/
├── server.js                    # Express backend
├── client/
│   ├── DocumentUploadComponent.tsx  # Drag-drop upload UI
│   └── DocumentBuffer.tsx          # Main buffer management UI
├── package.json
├── .env.example
└── README.md
```

### Flow

1. **User uploads docs** → DocumentUploadComponent
2. **Files sent to `/api/upload`** → Multipart parser extracts text
3. **Docs stored in-memory** → Fast retrieval
4. **User triggers summarize** → Calls Gemini 2.0 Flash (free)
5. **Summaries cached** → Avoid re-processing
6. **User sends to law LLM** → Custom API endpoint of your choice

## Free Tier Limits

- **Gemini 2.0 Flash**: 
  - 15 requests/minute (generous for normal use)
  - 1.5M requests/day free quota
  - Perfect for summarization

- **In-memory buffer**: Limited by server RAM (typically 512MB-2GB)

## Troubleshooting

**"No API key provided"**
- Set `GEMINI_API_KEY` in `.env`

**"File type not supported"**
- Ensure uploaded files are: PDF, TXT, DOCX, PNG, JPEG, WebP, GIF

**"Summarization failed"**
- Check Gemini API quota at https://aistudio.google.com
- Ensure `GEMINI_API_KEY` is correct

**CORS errors from frontend**
- Service allows all origins by default
- Modify CORS middleware in `server.js` if needed

## Next Steps

1. Start the server: `npm start`
2. Get free Gemini key from https://aistudio.google.com
3. Add `LAW_LLM_MODEL` and `LAW_LLM_API_KEY` to `.env`
4. Integrate React component into your frontend
5. Test end-to-end flow with your law LLM

## License

MIT
