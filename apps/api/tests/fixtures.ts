import { Document, Packer, Paragraph } from 'docx';
import { PDFDocument, StandardFonts, rgb } from 'pdf-lib';
import { NOTES_TEXT } from './helpers';

/** A real text PDF built at test time (no binary fixtures in the repo). */
export async function makeTextPdf(text = NOTES_TEXT): Promise<Buffer> {
  const pdf = await PDFDocument.create();
  const font = await pdf.embedFont(StandardFonts.Helvetica);
  const lines = wrap(text.replace(/\n+/g, ' \n '), 90);
  let page = pdf.addPage([595, 842]);
  let y = 800;
  for (const line of lines) {
    if (y < 50) {
      page = pdf.addPage([595, 842]);
      y = 800;
    }
    page.drawText(line, { x: 40, y, size: 10, font });
    y -= 14;
  }
  return Buffer.from(await pdf.save());
}

/** An "image-only" PDF: shapes but no text layer, like a scanned page. */
export async function makeImageOnlyPdf(): Promise<Buffer> {
  const pdf = await PDFDocument.create();
  const page = pdf.addPage([595, 842]);
  for (let i = 0; i < 20; i++) page.drawRectangle({ x: 40, y: 780 - i * 30, width: 400 - i * 10, height: 12, color: rgb(0.2, 0.2, 0.2) });
  return Buffer.from(await pdf.save());
}

export async function makeDocx(text = NOTES_TEXT): Promise<Buffer> {
  const doc = new Document({ sections: [{ children: text.split(/\n\n/).map((p) => new Paragraph(p)) }] });
  return Buffer.from(await Packer.toBuffer(doc));
}

function wrap(text: string, width: number): string[] {
  const out: string[] = [];
  let line = '';
  for (const word of text.split(' ')) {
    if (word === '\n') {
      out.push(line);
      out.push('');
      line = '';
      continue;
    }
    if ((line + ' ' + word).trim().length > width) {
      out.push(line);
      line = word;
    } else line = (line + ' ' + word).trim();
  }
  if (line) out.push(line);
  return out;
}
