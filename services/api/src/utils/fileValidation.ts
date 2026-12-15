import crypto from 'crypto';
import path from 'path';
import { config } from '../config/env.js';
import { BadRequestError } from './apiError.js';

export type AllowedDocumentMimeType = 'application/pdf' | 'image/jpeg' | 'image/png';

const ALLOWED_MIME_EXTENSIONS: Record<AllowedDocumentMimeType, string[]> = {
  'application/pdf': ['.pdf'],
  'image/jpeg': ['.jpg', '.jpeg'],
  'image/png': ['.png'],
};

const PDF_MAGIC = Buffer.from([0x25, 0x50, 0x44, 0x46, 0x2d]); // %PDF-
const PNG_MAGIC = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]); // \x89PNG\r\n\x1a\n

/**
 * Sanitizes client-supplied filenames for display and storage key suffixes.
 * Never allows path traversal or special characters.
 */
export function sanitizeFileName(name: string): string {
  const base = path.basename(name || 'document');
  const cleaned = base
    .replace(/[^a-zA-Z0-9.-]/g, '_')
    .replace(/\.{2,}/g, '.')
    .replace(/^\.+/, '');
  return cleaned.substring(0, 100) || 'document';
}

/**
 * Verifies actual binary magic bytes match the declared MIME type.
 */
export function detectMagicByteType(buffer: Buffer): AllowedDocumentMimeType | null {
  if (!buffer || buffer.length < 4) {
    return null;
  }

  if (buffer.length >= 5 && buffer.subarray(0, 5).equals(PDF_MAGIC)) {
    return 'application/pdf';
  }

  if (buffer.length >= 3 && buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) {
    return 'image/jpeg';
  }

  if (buffer.length >= 8 && buffer.subarray(0, 8).equals(PNG_MAGIC)) {
    return 'image/png';
  }

  return null;
}

export interface ValidatedUploadFile {
  mimeType: AllowedDocumentMimeType;
  extension: string;
  sanitizedFileName: string;
  fileSize: number;
  checksumSha256: string;
}

/**
 * Strict server-side upload validation:
 * - Verifies presence and positive file size
 * - Enforces configurable max file size (default 5 MB)
 * - Validates MIME type against allowlist
 * - Validates file extension matches declared MIME type
 * - Validates actual binary magic bytes match declared MIME type
 * - Calculates SHA-256 checksum on the server
 */
export function validateDocumentUpload(
  file: Express.Multer.File | undefined,
  maxFileSizeBytes = config.STORAGE_MAX_FILE_SIZE_MB * 1024 * 1024,
): ValidatedUploadFile {
  if (!file || !file.buffer) {
    throw new BadRequestError('No document file uploaded.');
  }

  if (file.size <= 0 || file.buffer.length <= 0) {
    throw new BadRequestError('Uploaded document file is empty.');
  }

  if (file.size > maxFileSizeBytes || file.buffer.length > maxFileSizeBytes) {
    const limitMb = Math.round((maxFileSizeBytes / (1024 * 1024)) * 10) / 10;
    throw new BadRequestError(`File size exceeds the ${limitMb} MB maximum limit`);
  }

  const declaredMime = file.mimetype as AllowedDocumentMimeType;
  const allowedExtensions = ALLOWED_MIME_EXTENSIONS[declaredMime];
  if (!allowedExtensions) {
    throw new BadRequestError(
      `Invalid file type '${file.mimetype}'. Allowed formats: PDF, JPEG, PNG.`,
    );
  }

  const ext = path.extname(file.originalname || '').toLowerCase();
  if (!ext || !allowedExtensions.includes(ext)) {
    throw new BadRequestError(
      `File extension '${ext || '(none)'}' does not match declared file type '${declaredMime}'.`,
    );
  }

  const detectedMime = detectMagicByteType(file.buffer);
  if (!detectedMime || detectedMime !== declaredMime) {
    throw new BadRequestError(
      `File content signature does not match declared format '${declaredMime}'. Rejected for security.`,
    );
  }

  const checksumSha256 = crypto.createHash('sha256').update(file.buffer).digest('hex');

  return {
    mimeType: declaredMime,
    extension: ext,
    sanitizedFileName: sanitizeFileName(file.originalname),
    fileSize: file.buffer.length,
    checksumSha256,
  };
}

/**
 * Builds an unguessable server-generated object storage key.
 */
export function generateServerStorageKey(prefix: string, sanitizedFileName: string): string {
  const safePrefix = prefix.replace(/^\/+|\/+$/g, '');
  const randomId = crypto.randomBytes(12).toString('hex');
  return `${safePrefix}/${Date.now()}-${randomId}-${sanitizedFileName}`;
}
