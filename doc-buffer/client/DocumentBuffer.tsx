"use client";

import React, { useState, useEffect } from 'react';
import { DocumentUploadComponent } from './DocumentUploadComponent';
import { FileText, Zap, Send, Trash2, RefreshCw } from 'lucide-react';

interface Document {
  id: string;
  filename: string;
  size: number;
  uploadedAt: string;
  summarized: boolean;
}

interface Summary {
  docId: string;
  filename: string;
  summary: string;
  timestamp: string;
}

interface DocumentBufferProps {
  apiUrl?: string;
}

export function DocumentBuffer({ apiUrl = 'http://localhost:3001' }: DocumentBufferProps) {
  const [documents, setDocuments] = useState<Document[]>([]);
  const [summaries, setSummaries] = useState<Summary[]>([]);
  const [loading, setLoading] = useState(false);
  const [summarizing, setSummarizing] = useState(false);
  const [query, setQuery] = useState('');
  const [sendingToLawLlm, setSendingToLawLlm] = useState(false);
  const [response, setResponse] = useState<any>(null);
  const [error, setError] = useState('');

  // Fetch documents
  const fetchDocuments = async () => {
    setLoading(true);
    try {
      const res = await fetch(`${apiUrl}/api/documents`);
      const data = await res.json();
      setDocuments(data.documents);
      setError('');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to fetch documents');
    } finally {
      setLoading(false);
    }
  };

  // Fetch summaries
  const fetchSummaries = async () => {
    try {
      const res = await fetch(`${apiUrl}/api/summaries`);
      const data = await res.json();
      setSummaries(data.summaries);
    } catch (err) {
      console.error('Failed to fetch summaries:', err);
    }
  };

  // Summarize all documents
  const handleSummarizeAll = async () => {
    setSummarizing(true);
    try {
      const res = await fetch(`${apiUrl}/api/summarize-all`, { method: 'POST' });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error);
      await fetchSummaries();
      await fetchDocuments();
      setError('');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Summarization failed');
    } finally {
      setSummarizing(false);
    }
  };

  // Send to law LLM
  const handleSendToLawLlm = async () => {
    setSendingToLawLlm(true);
    try {
      const res = await fetch(`${apiUrl}/api/send-to-law-llm`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          query: query || 'Analyze these documents'
        })
      });

      const data = await res.json();
      if (!res.ok) throw new Error(data.error);

      setResponse(data);
      setError('');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to send to law LLM');
    } finally {
      setSendingToLawLlm(false);
    }
  };

  // Clear buffer
  const handleClearBuffer = async () => {
    if (!confirm('Clear all documents and summaries?')) return;
    try {
      await fetch(`${apiUrl}/api/buffer/clear`, { method: 'DELETE' });
      setDocuments([]);
      setSummaries([]);
      setResponse(null);
      setError('');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to clear buffer');
    }
  };

  useEffect(() => {
    fetchDocuments();
    fetchSummaries();
    const interval = setInterval(() => {
      fetchDocuments();
      fetchSummaries();
    }, 3000);
    return () => clearInterval(interval);
  }, [apiUrl]);

  const formatFileSize = (bytes: number) => {
    if (bytes < 1024) return `${bytes} B`;
    if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
    return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  };

  return (
    <div className="space-y-8 p-6 max-w-6xl mx-auto">
      {/* Header */}
      <div>
        <h1 className="text-3xl font-bold text-gray-900">Document Buffer</h1>
        <p className="text-gray-600 mt-1">Upload, summarize, and send documents to your law LLM</p>
      </div>

      {/* Upload Section */}
      <div className="bg-white p-6 rounded-lg border border-gray-200">
        <h2 className="text-lg font-semibold text-gray-900 mb-4">Upload Documents</h2>
        <DocumentUploadComponent
          apiUrl={apiUrl}
          onUploadComplete={() => {
            setTimeout(() => {
              fetchDocuments();
            }, 1000);
          }}
        />
      </div>

      {/* Error Display */}
      {error && (
        <div className="bg-red-50 border border-red-200 rounded-lg p-4">
          <p className="text-sm text-red-700">{error}</p>
        </div>
      )}

      {/* Documents Section */}
      {documents.length > 0 && (
        <div className="bg-white p-6 rounded-lg border border-gray-200">
          <div className="flex justify-between items-center mb-4">
            <h2 className="text-lg font-semibold text-gray-900">
              Buffered Documents ({documents.length})
            </h2>
            <button
              onClick={handleSummarizeAll}
              disabled={summarizing}
              className="flex items-center gap-2 px-4 py-2 bg-purple-600 text-white rounded-lg hover:bg-purple-700 disabled:opacity-50"
            >
              {summarizing ? (
                <>
                  <RefreshCw className="w-4 h-4 animate-spin" />
                  Summarizing...
                </>
              ) : (
                <>
                  <Zap className="w-4 h-4" />
                  Summarize All
                </>
              )}
            </button>
          </div>

          <div className="space-y-2">
            {documents.map(doc => {
              const summary = summaries.find(s => s.docId === doc.id);
              return (
                <div key={doc.id} className="p-4 bg-gray-50 border border-gray-200 rounded-lg">
                  <div className="flex items-start gap-3">
                    <FileText className="w-5 h-5 text-blue-600 flex-shrink-0 mt-1" />
                    <div className="flex-1 min-w-0">
                      <p className="font-medium text-gray-900 truncate">{doc.filename}</p>
                      <p className="text-sm text-gray-500">
                        {formatFileSize(doc.size)} • {new Date(doc.uploadedAt).toLocaleDateString()}
                      </p>
                      {summary && (
                        <div className="mt-3 p-3 bg-white border border-purple-200 rounded text-sm text-gray-700">
                          <p className="font-semibold text-purple-900 text-xs mb-2">SUMMARY</p>
                          <p className="line-clamp-3">{summary.summary}</p>
                        </div>
                      )}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Law LLM Integration */}
      {summaries.length > 0 && (
        <div className="bg-gradient-to-br from-blue-50 to-indigo-50 p-6 rounded-lg border border-blue-200">
          <h2 className="text-lg font-semibold text-gray-900 mb-4">Send to Law LLM</h2>
          <p className="text-sm text-gray-600 mb-4">Law LLM endpoint configured via LAW_LLM_MODEL in .env</p>

          <div className="space-y-4">
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">
                Query/Instructions (Optional)
              </label>
              <textarea
                placeholder="What would you like the law LLM to do with these documents?"
                value={query}
                onChange={e => setQuery(e.target.value)}
                rows={3}
                className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
              />
            </div>

            <div className="flex gap-2">
              <button
                onClick={handleSendToLawLlm}
                disabled={sendingToLawLlm}
                className="flex items-center gap-2 px-4 py-2 bg-blue-600 text-white rounded-lg hover:bg-blue-700 disabled:opacity-50"
              >
                {sendingToLawLlm ? (
                  <>
                    <RefreshCw className="w-4 h-4 animate-spin" />
                    Sending...
                  </>
                ) : (
                  <>
                    <Send className="w-4 h-4" />
                    Send to Law LLM
                  </>
                )}
              </button>

              <button
                onClick={handleClearBuffer}
                className="flex items-center gap-2 px-4 py-2 bg-red-600 text-white rounded-lg hover:bg-red-700"
              >
                <Trash2 className="w-4 h-4" />
                Clear Buffer
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Response Display */}
      {response && (
        <div className="bg-white p-6 rounded-lg border border-gray-200">
          <h2 className="text-lg font-semibold text-gray-900 mb-4">Law LLM Response</h2>
          <pre className="bg-gray-50 p-4 rounded-lg text-sm text-gray-700 overflow-auto max-h-80">
            {JSON.stringify(response, null, 2)}
          </pre>
        </div>
      )}

      {/* Stats */}
      <div className="grid grid-cols-3 gap-4">
        <div className="bg-white p-4 rounded-lg border border-gray-200">
          <p className="text-sm text-gray-600">Total Documents</p>
          <p className="text-2xl font-bold text-gray-900">{documents.length}</p>
        </div>
        <div className="bg-white p-4 rounded-lg border border-gray-200">
          <p className="text-sm text-gray-600">Summarized</p>
          <p className="text-2xl font-bold text-purple-600">{summaries.length}</p>
        </div>
        <div className="bg-white p-4 rounded-lg border border-gray-200">
          <p className="text-sm text-gray-600">Ready to Send</p>
          <p className="text-2xl font-bold text-blue-600">{summaries.length}</p>
        </div>
      </div>
    </div>
  );
}
