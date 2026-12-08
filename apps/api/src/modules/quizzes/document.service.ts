import type { QuizDocument } from '@prisma/client';
import type { QuizDocumentDTO } from '@copilot/shared';
import { env } from '../../config/env';
import { assertSufficientText, extractText } from '../../documents/extract';
import { notFound } from '../../lib/errors';
import { prisma } from '../../lib/prisma';
import { extractKeyConcepts } from '../../nlp/keywords';

/** Hard cap on stored text; quiz generation itself uses at most QUIZ_MAX_SOURCE_CHARS. */
const MAX_STORED_CHARS = 400_000;

/**
 * The uploaded file is processed entirely in memory and discarded after extraction; only the
 * extracted text and metadata are stored (owner-only), never the original file.
 */
export async function createDocument(userId: string, fileName: string, buffer: Buffer): Promise<QuizDocumentDTO> {
  const extracted = await extractText(fileName, buffer);
  const quality = assertSufficientText(extracted, env.QUIZ_MIN_TEXT_CHARS);
  const text = extracted.text.slice(0, MAX_STORED_CHARS);
  const doc = await prisma.quizDocument.create({
    data: {
      userId,
      fileName: fileName.slice(0, 200),
      fileType: extracted.kind,
      sizeBytes: buffer.length,
      pageCount: extracted.pageCount,
      charCount: quality.charCount,
      wordCount: quality.wordCount,
      truncated: quality.charCount > env.QUIZ_MAX_SOURCE_CHARS,
      text,
      keyConcepts: extractKeyConcepts(text),
    },
  });
  return toDocumentDTO(doc, 0);
}

export async function listDocuments(userId: string): Promise<QuizDocumentDTO[]> {
  const docs = await prisma.quizDocument.findMany({
    where: { userId },
    orderBy: { createdAt: 'desc' },
    include: { _count: { select: { quizzes: true } } },
  });
  return docs.map((d) => toDocumentDTO(d, d._count.quizzes));
}

export async function getOwnedDocument(userId: string, id: string) {
  const doc = await prisma.quizDocument.findFirst({ where: { id, userId } });
  if (!doc) throw notFound('Document');
  return doc;
}

export async function deleteDocument(userId: string, id: string) {
  await getOwnedDocument(userId, id);
  // Quizzes generated from it are kept (documentId is set to null) so attempt history survives.
  await prisma.quizDocument.delete({ where: { id } });
}

export function toDocumentDTO(d: QuizDocument, quizCount: number): QuizDocumentDTO {
  return {
    id: d.id,
    fileName: d.fileName,
    fileType: d.fileType,
    sizeBytes: d.sizeBytes,
    pageCount: d.pageCount,
    charCount: d.charCount,
    wordCount: d.wordCount,
    truncated: d.truncated,
    keyConcepts: d.keyConcepts,
    preview: d.text.slice(0, 600),
    createdAt: d.createdAt.toISOString(),
    quizCount,
  };
}
