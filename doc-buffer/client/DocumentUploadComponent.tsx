"use client";

import React, { useState, useRef } from 'react';
import { Upload, X, File, Loader } from 'lucide-react';

interface UploadedFile {
  id?: string;
  name: string;
  size: number;
  progress?: number;
  status: 'uploading' | 'success' | 'error';
  error?: string;
}

interface DocumentUploadComponentProps {
  onUploadComplete?: (docs: UploadedFile[]) => void;
  maxFiles?: number;
  maxSizeMB?: number;
  apiUrl?: string;
}

export function DocumentUploadComponent({
  onUploadComplete,
  maxFiles = 10,
  maxSizeMB = 50,
  apiUrl = 'http://localhost:3001'
}: DocumentUploadComponentProps) {
  const [files, setFiles] = useState<UploadedFile[]>([]);
  const [isDragging, setIsDragging] = useState(false);
  const [isUploading, setIsUploading] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const ALLOWED_TYPES = [
    'application/pdf',
    'text/plain',
    'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    'image/png',
    'image/jpeg',
    'image/webp',
    'image/gif'
  ];

  const handleDragOver = (e: React.DragEvent) => {
    e.preventDefault();
    setIsDragging(true);
  };

  const handleDragLeave = (e: React.DragEvent) => {
    e.preventDefault();
    setIsDragging(false);
  };

  const validateFiles = (filesToValidate: File[]): UploadedFile[] => {
    return filesToValidate
      .slice(0, maxFiles)
      .map(file => {
        const isValidType = ALLOWED_TYPES.includes(file.type);
        const isValidSize = file.size <= maxSizeMB * 1024 * 1024;

        if (!isValidType) {
          return {
            name: file.name,
            size: file.size,
            status: 'error' as const,
            error: `File type not supported. Allowed: PDF, TXT, DOCX, PNG, JPEG, WebP, GIF`
          };
        }

        if (!isValidSize) {
          return {
            name: file.name,
            size: file.size,
            status: 'error' as const,
            error: `File exceeds ${maxSizeMB}MB limit`
          };
        }

        return {
          name: file.name,
          size: file.size,
          status: 'uploading' as const,
          progress: 0
        };
      });
  };

  const uploadFiles = async (filesToUpload: File[]) => {
    setIsUploading(true);
    const validated = validateFiles(filesToUpload);
    setFiles(validated);

    const formData = new FormData();
    const validFiles = filesToUpload.filter((file, idx) => validated[idx]?.status !== 'error');

    validFiles.forEach(file => formData.append('documents', file));

    if (validFiles.length === 0) {
      setIsUploading(false);
      return;
    }

    try {
      const response = await fetch(`${apiUrl}/api/upload`, {
        method: 'POST',
        body: formData
      });

      const data = await response.json();

      if (!response.ok) {
        throw new Error(data.error || 'Upload failed');
      }

      // Update files with response data
      setFiles(prev =>
        prev.map((file, idx) => {
          const uploaded = data.uploaded[idx];
          return {
            ...file,
            id: uploaded?.id,
            status: uploaded?.status === 'buffered' ? 'success' : 'error',
            error: uploaded?.error,
            progress: 100
          };
        })
      );

      if (onUploadComplete) {
        onUploadComplete(validated.filter(f => f.status === 'uploading'));
      }
    } catch (err) {
      setFiles(prev =>
        prev.map(file => ({
          ...file,
          status: 'error' as const,
          error: err instanceof Error ? err.message : 'Upload failed'
        }))
      );
    } finally {
      setIsUploading(false);
    }
  };

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    setIsDragging(false);
    const droppedFiles = Array.from(e.dataTransfer.files);
    uploadFiles(droppedFiles);
  };

  const handleFileSelect = (e: React.ChangeEvent<HTMLInputElement>) => {
    const selectedFiles = e.currentTarget.files ? Array.from(e.currentTarget.files) : [];
    uploadFiles(selectedFiles);
    if (fileInputRef.current) fileInputRef.current.value = '';
  };

  const removeFile = (idx: number) => {
    setFiles(prev => prev.filter((_, i) => i !== idx));
  };

  const formatFileSize = (bytes: number): string => {
    if (bytes < 1024) return `${bytes} B`;
    if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
    return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  };

  return (
    <div className="w-full max-w-2xl">
      {/* Upload Area */}
      <div
        onDragOver={handleDragOver}
        onDragLeave={handleDragLeave}
        onDrop={handleDrop}
        className={`
          relative p-8 border-2 border-dashed rounded-lg transition-all
          ${isDragging
            ? 'border-purple-500 bg-purple-500/5'
            : 'border-gray-300 bg-gray-50 hover:border-gray-400'
          }
        `}
      >
        <input
          ref={fileInputRef}
          type="file"
          multiple
          accept=".pdf,.txt,.docx,.png,.jpg,.jpeg,.webp,.gif"
          onChange={handleFileSelect}
          disabled={isUploading}
          className="hidden"
        />

        <div className="flex flex-col items-center justify-center gap-4">
          <div className="p-3 bg-purple-100 rounded-lg">
            <Upload className="w-6 h-6 text-purple-600" />
          </div>
          <div className="text-center">
            <p className="font-semibold text-gray-900">
              {isDragging ? 'Drop files here' : 'Drag & drop your documents'}
            </p>
            <p className="text-sm text-gray-500">
              or{' '}
              <button
                onClick={() => fileInputRef.current?.click()}
                disabled={isUploading}
                className="text-purple-600 hover:text-purple-700 font-medium underline"
              >
                browse
              </button>
            </p>
            <p className="text-xs text-gray-400 mt-2">
              Supported: PDF, TXT, DOCX, PNG, JPEG, WebP, GIF (up to {maxSizeMB}MB each)
            </p>
          </div>
        </div>
      </div>

      {/* File List */}
      {files.length > 0 && (
        <div className="mt-6 space-y-3">
          <h3 className="text-sm font-semibold text-gray-700">
            Uploaded Files ({files.length})
          </h3>
          {files.map((file, idx) => (
            <div
              key={idx}
              className="flex items-center justify-between p-3 bg-gray-50 border border-gray-200 rounded-lg"
            >
              <div className="flex items-center gap-3 flex-1 min-w-0">
                {file.status === 'uploading' && (
                  <Loader className="w-4 h-4 text-gray-400 animate-spin flex-shrink-0" />
                )}
                {file.status === 'success' && (
                  <File className="w-4 h-4 text-green-600 flex-shrink-0" />
                )}
                {file.status === 'error' && (
                  <X className="w-4 h-4 text-red-600 flex-shrink-0" />
                )}

                <div className="min-w-0 flex-1">
                  <p className="text-sm font-medium text-gray-900 truncate">
                    {file.name}
                  </p>
                  <div className="flex items-center gap-2">
                    <span className="text-xs text-gray-500">
                      {formatFileSize(file.size)}
                    </span>
                    {file.status === 'error' && file.error && (
                      <span className="text-xs text-red-600">{file.error}</span>
                    )}
                  </div>

                  {file.status === 'uploading' && file.progress !== undefined && (
                    <div className="mt-1 w-full h-1 bg-gray-200 rounded-full overflow-hidden">
                      <div
                        className="h-full bg-purple-500 transition-all"
                        style={{ width: `${file.progress}%` }}
                      />
                    </div>
                  )}
                </div>
              </div>

              {file.status !== 'uploading' && (
                <button
                  onClick={() => removeFile(idx)}
                  className="ml-2 p-1 text-gray-400 hover:text-gray-600 flex-shrink-0"
                >
                  <X className="w-4 h-4" />
                </button>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
