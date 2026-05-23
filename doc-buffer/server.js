import axios from 'axios';
import express from 'express';
import multer from 'multer';
import fs from 'fs';
import path from 'path';
import { GoogleGenerativeAI } from '@google/generative-ai';
import pdfParse from 'pdf-parse';
import mammoth from 'mammoth';
import dotenv from 'dotenv';
import { fileURLToPath } from 'url';

dotenv.config();

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const app = express();
const PORT = process.env.PORT || 3001;

// ============================================================================
// IN-MEMORY DOCUMENT BUFFER
// ============================================================================

let documentBuffer = [];
let summaryCache = {};

// Configure multer for file uploads (max 50MB per file)
const storage = multer.memoryStorage();
const upload = multer({
  storage,
  limits: { fileSize: 50 * 1024 * 1024 },
  fileFilter: (req, file, cb) => {
    const allowedMimes = [
      'application/pdf',
      'text/plain',
      'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
      'image/png',
      'image/jpeg',
      'image/webp',
      'image/gif'
    ];
    if (allowedMimes.includes(file.mimetype)) {
      cb(null, true);
    } else {
      cb(new Error(`File type ${file.mimetype} not supported`));
    }
  }
});

// ============================================================================
// DOCUMENT EXTRACTION
// ============================================================================

async function extractTextFromPdf(buffer) {
  try {
    const data = await pdfParse(buffer);
    return data.text;
  } catch (err) {
    console.error('PDF extraction error:', err.message);
    throw new Error('Failed to extract text from PDF');
  }
}

async function extractTextFromDocx(buffer) {
  try {
    const result = await mammoth.extractRawText({ arrayBuffer: buffer });
    return result.value;
  } catch (err) {
    console.error('DOCX extraction error:', err.message);
    throw new Error('Failed to extract text from DOCX');
  }
}

function extractTextFromTxt(buffer) {
  return buffer.toString('utf-8');
}

async function extractTextFromImage(buffer) {
  // For images, we'll use Gemini's vision capability in the summarization step
  return `[IMAGE: ${buffer.length} bytes]`;
}

async function extractDocumentText(file) {
  const { mimetype, buffer } = file;

  if (mimetype === 'application/pdf') {
    return extractTextFromPdf(buffer);
  } else if (mimetype === 'application/vnd.openxmlformats-officedocument.wordprocessingml.document') {
    return extractTextFromDocx(buffer);
  } else if (mimetype === 'text/plain') {
    return extractTextFromTxt(buffer);
  } else if (mimetype.startsWith('image/')) {
    return extractTextFromImage(buffer);
  }
  throw new Error(`Unsupported file type: ${mimetype}`);
}

// ============================================================================
// GEMINI SUMMARIZATION
// ============================================================================

const genAI = new GoogleGenerativeAI(process.env.GEMINI_API_KEY);

async function summarizeDocumentWithGemini(text, fileName) {
  try {
    const model = genAI.getGenerativeModel({ model: 'gemini-2.0-flash' });

    const prompt = `You are a legal document summarization expert. Summarize the following document concisely in 2-3 paragraphs, highlighting key points, dates, parties involved, and any important clauses or obligations:

Document: ${fileName}

Content:
${text.substring(0, 10000)} ${text.length > 10000 ? '...[truncated]' : ''}

Provide a clear, professional summary suitable for legal analysis.`;

    const result = await model.generateContent(prompt);
    const summary = result.response.text();

    return {
      success: true,
      summary,
      model: 'gemini-2.0-flash',
      timestamp: new Date().toISOString()
    };
  } catch (err) {
    console.error('Gemini summarization error:', err.message);
    return {
      success: false,
      error: err.message,
      timestamp: new Date().toISOString()
    };
  }
}

function resolveLawLlmChatEndpoint(modelValue) {
  const candidate = String(modelValue || '').trim();
  if (!candidate) {
    return null;
  }

  try {
    const url = new URL(candidate);
    if (url.pathname === '/' || url.pathname === '') {
      url.pathname = '/chat';
    }
    return url.toString();
  } catch {
    return null;
  }
}

function buildLawLlmQuestion(query, summaries) {
  const userQuery = String(query || '').trim() || 'Review the attached documents for Bangalore building regulation issues and summarize the important compliance points.';
  const summaryLines = summaries.map((doc, index) => `${index + 1}. ${doc.filename}: ${doc.summary}`).join('\n');

  return [
    'You are a legal assistant for Bangalore building regulations.',
    'Use the attached document summaries to answer the user question clearly and directly.',
    '',
    `User question: ${userQuery}`,
    '',
    'Document summaries:',
    summaryLines || 'No summarized documents were provided.',
  ].join('\n');
}

function parseLawLlmResponse(data) {
  const response = data && typeof data === 'object' ? data : {};
  return {
    question: response.question || null,
    studentDraft: response.student_draft || response.studentDraft || null,
    answer: response.answer || null,
  };
}

// ============================================================================
// MIDDLEWARE & SETUP
// ============================================================================

app.use(express.json());

// CORS headers
app.use((req, res, next) => {
  res.header('Access-Control-Allow-Origin', '*');
  res.header('Access-Control-Allow-Methods', 'GET, POST, PUT, DELETE, OPTIONS');
  res.header('Access-Control-Allow-Headers', 'Content-Type, Authorization');
  if (req.method === 'OPTIONS') res.sendStatus(200);
  else next();
});

// ============================================================================
// API ENDPOINTS
// ============================================================================

/**
 * GET /api/health
 * Check service status
 */
app.get('/api/health', (req, res) => {
  res.json({
    status: 'ok',
    service: 'doc-buffer',
    uptime: process.uptime(),
    documentCount: documentBuffer.length,
    summaryCount: Object.keys(summaryCache).length
  });
});

/**
 * POST /api/upload
 * Upload one or more documents to the buffer
 */
app.post('/api/upload', upload.array('documents', 10), async (req, res) => {
  try {
    if (!req.files || req.files.length === 0) {
      return res.status(400).json({ error: 'No files uploaded' });
    }

    const uploadedDocs = [];

    for (const file of req.files) {
      try {
        const text = await extractDocumentText(file);
        const docId = `doc-${Date.now()}-${Math.random().toString(36).substr(2, 9)}`;
        const doc = {
          id: docId,
          filename: file.originalname,
          mimetype: file.mimetype,
          size: file.size,
          text,
          uploadedAt: new Date().toISOString(),
          summarized: false
        };
        documentBuffer.push(doc);
        uploadedDocs.push({
          id: docId,
          filename: file.originalname,
          size: file.size,
          status: 'buffered'
        });
      } catch (fileErr) {
        uploadedDocs.push({
          filename: file.originalname,
          status: 'error',
          error: fileErr.message
        });
      }
    }

    res.json({
      success: true,
      uploaded: uploadedDocs,
      bufferSize: documentBuffer.length
    });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

/**
 * GET /api/documents
 * List all buffered documents
 */
app.get('/api/documents', (req, res) => {
  const docs = documentBuffer.map(doc => ({
    id: doc.id,
    filename: doc.filename,
    mimetype: doc.mimetype,
    size: doc.size,
    uploadedAt: doc.uploadedAt,
    summarized: doc.summarized,
    textPreview: doc.text.substring(0, 200) + (doc.text.length > 200 ? '...' : '')
  }));
  res.json({
    documents: docs,
    count: docs.length
  });
});

/**
 * POST /api/summarize/:docId
 * Summarize a specific document
 */
app.post('/api/summarize/:docId', async (req, res) => {
  try {
    const { docId } = req.params;
    const doc = documentBuffer.find(d => d.id === docId);

    if (!doc) {
      return res.status(404).json({ error: 'Document not found' });
    }

    // Check cache first
    if (summaryCache[docId]) {
      return res.json({
        docId,
        filename: doc.filename,
        cached: true,
        ...summaryCache[docId]
      });
    }

    // Call Gemini to summarize
    const summaryResult = await summarizeDocumentWithGemini(doc.text, doc.filename);

    if (summaryResult.success) {
      // Cache the summary
      summaryCache[docId] = {
        summary: summaryResult.summary,
        model: summaryResult.model,
        timestamp: summaryResult.timestamp
      };

      // Mark doc as summarized
      doc.summarized = true;

      res.json({
        docId,
        filename: doc.filename,
        cached: false,
        ...summaryResult
      });
    } else {
      res.status(500).json({
        error: 'Summarization failed',
        details: summaryResult.error
      });
    }
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

/**
 * POST /api/summarize-all
 * Summarize all buffered documents
 */
app.post('/api/summarize-all', async (req, res) => {
  try {
    const results = [];

    for (const doc of documentBuffer) {
      // Skip if already cached
      if (summaryCache[doc.id]) {
        results.push({
          docId: doc.id,
          filename: doc.filename,
          cached: true,
          summary: summaryCache[doc.id].summary
        });
        continue;
      }

      const summaryResult = await summarizeDocumentWithGemini(doc.text, doc.filename);

      if (summaryResult.success) {
        summaryCache[doc.id] = {
          summary: summaryResult.summary,
          model: summaryResult.model,
          timestamp: summaryResult.timestamp
        };
        doc.summarized = true;
        results.push({
          docId: doc.id,
          filename: doc.filename,
          cached: false,
          success: true,
          summary: summaryResult.summary
        });
      } else {
        results.push({
          docId: doc.id,
          filename: doc.filename,
          success: false,
          error: summaryResult.error
        });
      }
    }

    res.json({
      summarized: results,
      count: results.length
    });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

/**
 * POST /api/send-to-law-llm
 * Send summaries to your custom law LLM (configured in .env)
 */
app.post('/api/send-to-law-llm', async (req, res) => {
  try {
    const { query } = req.body;
    const lawLlmModel = process.env.LAW_LLM_MODEL;
    const lawLlmApiKey = process.env.LAW_LLM_API_KEY;
    const lawLlmChatEndpoint = resolveLawLlmChatEndpoint(lawLlmModel);
    const maxNewTokens = Number(process.env.LAW_LLM_MAX_NEW_TOKENS || 300);
    const temperature = Number(process.env.LAW_LLM_TEMPERATURE || 0.7);

    if (!lawLlmChatEndpoint) {
      return res.status(400).json({ error: 'LAW_LLM_MODEL not configured in .env' });
    }

    // Gather all summaries
    const summaries = documentBuffer
      .filter(doc => summaryCache[doc.id])
      .map(doc => ({
        filename: doc.filename,
        summary: summaryCache[doc.id].summary
      }));

    if (summaries.length === 0) {
      return res.status(400).json({ error: 'No summarized documents available' });
    }

    const question = buildLawLlmQuestion(query, summaries);
    const payload = {
      question,
      max_new_tokens: Number.isFinite(maxNewTokens) ? maxNewTokens : 300,
      temperature: Number.isFinite(temperature) ? temperature : 0.7
    };

    const response = await axios.post(lawLlmChatEndpoint, payload, {
      headers: {
        'Content-Type': 'application/json',
        ...(lawLlmApiKey ? { 'Authorization': `Bearer ${lawLlmApiKey}` } : {})
      },
      timeout: 30000
    });

    const parsedResponse = parseLawLlmResponse(response.data);

    res.json({
      success: true,
      question,
      studentDraft: parsedResponse.studentDraft,
      answer: parsedResponse.answer,
      lawLlmResponse: response.data,
      documentsSent: summaries.length,
      endpoint: lawLlmChatEndpoint
    });
  } catch (err) {
    res.status(500).json({
      error: 'Failed to send to law LLM',
      details: err.message
    });
  }
});

/**
 * GET /api/buffer/clear
 * Clear the document buffer and summary cache
 */
app.delete('/api/buffer/clear', (req, res) => {
  documentBuffer = [];
  summaryCache = {};
  res.json({
    success: true,
    message: 'Buffer cleared'
  });
});

/**
 * GET /api/summaries
 * Get all cached summaries
 */
app.get('/api/summaries', (req, res) => {
  const summaries = documentBuffer
    .filter(doc => summaryCache[doc.id])
    .map(doc => ({
      docId: doc.id,
      filename: doc.filename,
      summary: summaryCache[doc.id].summary,
      timestamp: summaryCache[doc.id].timestamp
    }));

  res.json({
    summaries,
    count: summaries.length
  });
});

// ============================================================================
// START SERVER
// ============================================================================

app.listen(PORT, () => {
  console.log(`🚀 Doc-Buffer Service running on http://localhost:${PORT}`);
  console.log(`📋 API Endpoints:`);
  console.log(`  POST   /api/upload           - Upload documents`);
  console.log(`  GET    /api/documents        - List buffered docs`);
  console.log(`  POST   /api/summarize/:docId - Summarize one doc`);
  console.log(`  POST   /api/summarize-all    - Summarize all docs`);
  console.log(`  GET    /api/summaries        - Get all summaries`);
  console.log(`  POST   /api/send-to-law-llm  - Send to law LLM`);
  console.log(`  DELETE /api/buffer/clear     - Clear buffer`);
  console.log(`  GET    /api/health           - Service status`);
});
