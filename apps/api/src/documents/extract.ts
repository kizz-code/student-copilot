import path from 'node:path';
import { inflateRawSync } from 'node:zlib';
import mammoth from 'mammoth';
import { AppError } from '../lib/errors';

export type DocumentKind = 'PDF' | 'DOCX' | 'TXT';

export interface ExtractedDocument {
  kind: DocumentKind;
  text: string;
  pageCount: number | null;
}

/** Thrown for unsupported, corrupt, protected or text-less documents. */
export class DocumentError extends AppError {
  constructor(
    code: 'UNSUPPORTED_FILE' | 'CORRUPT_FILE' | 'PROTECTED_FILE' | 'FILE_TOO_COMPLEX' | 'NO_EXTRACTABLE_TEXT' | 'INSUFFICIENT_TEXT',
    message: string,
  ) {
    super(422, code, message);
    this.name = 'DocumentError';
  }
}

const EXTENSIONS: Record<string, DocumentKind> = { '.pdf': 'PDF', '.docx': 'DOCX', '.txt': 'TXT' };

const MAX_PDF_PAGES = 300;
const MAX_DOCX_UNCOMPRESSED_BYTES = 50 * 1024 * 1024;
const EXTRACT_TIMEOUT_MS = 20_000;

// The type comes from the extension and the file's magic bytes, never from the client MIME type.
export function detectKind(fileName: string, buffer: Buffer): DocumentKind {
  const ext = path.extname(fileName).toLowerCase();
  const kind = EXTENSIONS[ext];
  if (!kind) {
    throw new DocumentError('UNSUPPORTED_FILE', `Unsupported file type "${ext || 'unknown'}". Upload a PDF, DOCX or TXT file.`);
  }
  if (buffer.length === 0) throw new DocumentError('CORRUPT_FILE', 'The file is empty.');
  if (kind === 'PDF' && buffer.subarray(0, 1024).indexOf('%PDF-') === -1) {
    throw new DocumentError('CORRUPT_FILE', 'This file has a .pdf extension but is not a valid PDF document.');
  }
  if (kind === 'DOCX' && !(buffer[0] === 0x50 && buffer[1] === 0x4b)) {
    throw new DocumentError('CORRUPT_FILE', 'This file has a .docx extension but is not a valid Word document. (Old .doc files are not supported.)');
  }
  if (kind === 'TXT' && looksBinary(buffer)) {
    throw new DocumentError('CORRUPT_FILE', 'This .txt file does not contain readable text.');
  }
  return kind;
}

function looksBinary(buffer: Buffer) {
  const sample = buffer.subarray(0, 8000);
  let suspicious = 0;
  for (const byte of sample) {
    if (byte === 0) return true;
    if (byte < 9 || (byte > 13 && byte < 32)) suspicious++;
  }
  return suspicious / Math.max(1, sample.length) > 0.1;
}

export async function extractText(fileName: string, buffer: Buffer): Promise<ExtractedDocument> {
  const kind = detectKind(fileName, buffer);
  if (kind === 'PDF') return withTimeout(extractPdf(buffer));
  if (kind === 'DOCX') {
    checkZipSize(buffer, MAX_DOCX_UNCOMPRESSED_BYTES);
    return withTimeout(extractDocx(buffer));
  }
  const text = new TextDecoder('utf-8', { fatal: false }).decode(buffer).replace(/^﻿/, '');
  return { kind, text: cleanText(text), pageCount: null };
}

async function extractPdf(buffer: Buffer): Promise<ExtractedDocument> {
  const { getDocumentProxy, extractText: pdfText } = await import('unpdf');
  let pdf;
  try {
    pdf = await getDocumentProxy(new Uint8Array(buffer));
  } catch (error) {
    const name = (error as { name?: string }).name ?? '';
    if (name === 'PasswordException') {
      throw new DocumentError('PROTECTED_FILE', 'This PDF is password-protected. Remove the password and upload it again.');
    }
    throw new DocumentError('CORRUPT_FILE', 'This PDF appears to be corrupted and could not be read.');
  }
  if (pdf.numPages > MAX_PDF_PAGES) {
    await (pdf as unknown as { destroy?: () => Promise<void> }).destroy?.().catch(() => undefined);
    throw new DocumentError('FILE_TOO_COMPLEX', `This PDF has ${pdf.numPages} pages. Upload a document with at most ${MAX_PDF_PAGES} pages.`);
  }
  try {
    const { totalPages, text } = await pdfText(pdf, { mergePages: false });
    const pages = Array.isArray(text) ? text : [text];
    return { kind: 'PDF', text: cleanText(pages.join('\n\n')), pageCount: totalPages };
  } catch {
    throw new DocumentError('CORRUPT_FILE', 'Text could not be extracted from this PDF; the file may be damaged.');
  } finally {
    await (pdf as unknown as { destroy?: () => Promise<void> }).destroy?.().catch(() => undefined);
  }
}

async function extractDocx(buffer: Buffer): Promise<ExtractedDocument> {
  try {
    const result = await mammoth.extractRawText({ buffer });
    return { kind: 'DOCX', text: cleanText(result.value), pageCount: null };
  } catch {
    throw new DocumentError('CORRUPT_FILE', 'This Word document appears to be corrupted and could not be read.');
  }
}

function withTimeout<T>(work: Promise<T>): Promise<T> {
  let timer: NodeJS.Timeout | undefined;
  const timeout = new Promise<never>((_, reject) => {
    timer = setTimeout(
      () => reject(new DocumentError('FILE_TOO_COMPLEX', 'This document took too long to read. Try a smaller or simpler file.')),
      EXTRACT_TIMEOUT_MS,
    );
  });
  return Promise.race([work, timeout]).finally(() => clearTimeout(timer));
}

/**
 * Inflates every zip entry with a shared output budget before mammoth sees the file, so a
 * zip bomb is rejected without trusting the sizes the archive declares.
 */
export function checkZipSize(buffer: Buffer, maxBytes: number) {
  const corrupt = () => new DocumentError('CORRUPT_FILE', 'This Word document appears to be corrupted and could not be read.');
  const tooLarge = () =>
    new DocumentError('FILE_TOO_COMPLEX', 'This Word document expands to too much data to read safely. Try a smaller file.');

  const eocd = buffer.lastIndexOf(Buffer.from([0x50, 0x4b, 0x05, 0x06]));
  if (eocd < 0 || eocd + 22 > buffer.length) throw corrupt();
  const entries = buffer.readUInt16LE(eocd + 10);
  let offset = buffer.readUInt32LE(eocd + 16);
  let budget = maxBytes;

  for (let i = 0; i < entries; i++) {
    if (offset + 46 > buffer.length || buffer.readUInt32LE(offset) !== 0x02014b50) throw corrupt();
    const method = buffer.readUInt16LE(offset + 10);
    const compressedSize = buffer.readUInt32LE(offset + 20);
    const declaredSize = buffer.readUInt32LE(offset + 24);
    const local = buffer.readUInt32LE(offset + 42);
    offset += 46 + buffer.readUInt16LE(offset + 28) + buffer.readUInt16LE(offset + 30) + buffer.readUInt16LE(offset + 32);

    if (declaredSize > budget) throw tooLarge();
    if (local + 30 > buffer.length || buffer.readUInt32LE(local) !== 0x04034b50) throw corrupt();
    const start = local + 30 + buffer.readUInt16LE(local + 26) + buffer.readUInt16LE(local + 28);
    const data = buffer.subarray(start, start + compressedSize);
    if (method === 0) {
      budget -= data.length;
    } else if (method === 8) {
      try {
        budget -= inflateRawSync(data, { maxOutputLength: Math.max(1, budget) }).length;
      } catch (error) {
        if ((error as { code?: string }).code === 'ERR_BUFFER_TOO_LARGE') throw tooLarge();
        throw corrupt();
      }
    } else {
      throw corrupt();
    }
    if (budget < 0) throw tooLarge();
  }
}

/** Normalise whitespace while keeping paragraph breaks; re-join words hyphenated across lines. */
export function cleanText(raw: string): string {
  return raw
    .replace(/\r\n?/g, '\n')
    .replace(/\u0000/g, '')
    .replace(/(\w)-\n(\w)/g, '$1$2')
    .replace(/[ \t\f\v ]+/g, ' ')
    .replace(/ *\n */g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

export interface TextQuality {
  charCount: number;
  wordCount: number;
  letterRatio: number;
}

export function measureText(text: string): TextQuality {
  const letters = (text.match(/\p{L}/gu) ?? []).length;
  const nonSpace = text.replace(/\s/g, '').length;
  return {
    charCount: text.length,
    wordCount: (text.match(/\p{L}[\p{L}\p{N}'-]*/gu) ?? []).length,
    letterRatio: nonSpace ? letters / nonSpace : 0,
  };
}

// Refuses documents without enough readable text, such as scanned, image-only PDFs.
export function assertSufficientText(doc: ExtractedDocument, minChars: number) {
  const q = measureText(doc.text);
  if (q.charCount === 0 || q.wordCount < 5) {
    throw new DocumentError(
      'NO_EXTRACTABLE_TEXT',
      doc.kind === 'PDF'
        ? 'No extractable text was found in this PDF. It looks like a scanned or image-only document. OCR is not supported, so a quiz cannot be generated from it.'
        : 'No readable text was found in this document, so a quiz cannot be generated from it.',
    );
  }
  if (q.letterRatio < 0.5) {
    throw new DocumentError('NO_EXTRACTABLE_TEXT', 'The extracted text is mostly symbols or garbled characters, so a reliable quiz cannot be generated from it.');
  }
  if (q.charCount < minChars) {
    throw new DocumentError(
      'INSUFFICIENT_TEXT',
      `This document contains only ${q.charCount} characters of text. At least ${minChars} characters are needed to generate meaningful questions.`,
    );
  }
  return q;
}
