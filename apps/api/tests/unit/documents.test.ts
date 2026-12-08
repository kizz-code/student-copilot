import { describe, expect, it } from 'vitest';
import { assertSufficientText, checkZipSize, cleanText, detectKind, extractText } from '../../src/documents/extract';
import { makeDocx, makeImageOnlyPdf, makeTextPdf } from '../fixtures';
import { NOTES_TEXT } from '../helpers';

describe('document type detection (REQ-18)', () => {
  it('rejects unsupported extensions', () => {
    expect(() => detectKind('slides.pptx', Buffer.from('PK..'))).toThrow(/Unsupported file type/);
    expect(() => detectKind('notes', Buffer.from('hello'))).toThrow(/Unsupported/);
  });

  it('rejects files whose content does not match the extension', () => {
    expect(() => detectKind('fake.pdf', Buffer.from('just some text'))).toThrow(/not a valid PDF/);
    expect(() => detectKind('fake.docx', Buffer.from('%PDF-1.4'))).toThrow(/not a valid Word document/);
    expect(() => detectKind('binary.txt', Buffer.from([0x00, 0x01, 0x02, 0x03]))).toThrow(/readable text/);
    expect(() => detectKind('empty.txt', Buffer.alloc(0))).toThrow(/empty/);
  });
});

describe('text extraction (REQ-14)', () => {
  it('extracts text from a PDF with page count', async () => {
    const doc = await extractText('notes.pdf', await makeTextPdf());
    expect(doc.kind).toBe('PDF');
    expect(doc.pageCount).toBeGreaterThanOrEqual(1);
    expect(doc.text).toMatch(/Calvin cycle takes place in the stroma/);
  });

  it('extracts text from a DOCX', async () => {
    const doc = await extractText('notes.docx', await makeDocx());
    expect(doc.kind).toBe('DOCX');
    expect(doc.text).toMatch(/RuBisCO catalyses the first major step/);
  });

  it('extracts text from a UTF-8 TXT (with BOM)', async () => {
    const doc = await extractText('notes.txt', Buffer.from('﻿' + NOTES_TEXT + '\nCafé – naïve résumé', 'utf8'));
    expect(doc.text.startsWith('Photosynthesis')).toBe(true);
    expect(doc.text).toMatch(/Café – naïve résumé/);
  });

  it('reports corrupt PDFs clearly', async () => {
    await expect(extractText('broken.pdf', Buffer.from('%PDF-1.7\nthis is not really a pdf'))).rejects.toMatchObject({ code: 'CORRUPT_FILE' });
  });

  it('reports corrupt DOCX files clearly', async () => {
    await expect(extractText('broken.docx', Buffer.from('PK\u0003\u0004garbage'))).rejects.toMatchObject({ code: 'CORRUPT_FILE' });
  });
});

describe('DOCX size bounds', () => {
  it('rejects archives that inflate past the limit and accepts normal ones', async () => {
    const docx = await makeDocx();
    expect(() => checkZipSize(docx, 50 * 1024 * 1024)).not.toThrow();
    expect(() => checkZipSize(docx, 100)).toThrow(expect.objectContaining({ code: 'FILE_TOO_COMPLEX' }));
  });
});

describe('extractable-text checks (REQ-19)', () => {
  it('refuses image-only PDFs with an explicit no-OCR message', async () => {
    const doc = await extractText('scan.pdf', await makeImageOnlyPdf());
    expect(() => assertSufficientText(doc, 300)).toThrow(/scanned or image-only.*OCR is not supported/);
  });

  it('refuses documents with too little text', () => {
    expect(() => assertSufficientText({ kind: 'TXT', text: 'Just a few words here only.', pageCount: null }, 300)).toThrow(/At least 300 characters/);
  });

  it('accepts normal notes and reports counts', () => {
    const q = assertSufficientText({ kind: 'TXT', text: NOTES_TEXT, pageCount: null }, 300);
    expect(q.wordCount).toBeGreaterThan(100);
  });

  it('normalises whitespace and rejoins hyphenated words', () => {
    expect(cleanText('photo-\nsynthesis   is\r\n\r\n\r\n\r\ngreat')).toBe('photosynthesis is\n\ngreat');
  });
});
