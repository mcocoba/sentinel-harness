import '../llm-sink.js';
import { readFile } from 'node:fs/promises';
import { and, desc, eq } from 'drizzle-orm';
import * as cheerio from 'cheerio';
import { createStorage, evidenceKey, normalizeText, sha256Hex, type IngestOutcome } from '@sentinel/core';
import { db, documents, documentVersions, sources } from '@sentinel/db';
import { dofCrawler } from '../crawlers/dof.js';
import { embedVersion } from './ingest.js';
import { extractSections } from './sections.js';

export interface InjectResult {
  outcome: IngestOutcome;
  documentId: string;
  externalId: string;
  chunkCount?: number;
}

/**
 * Injects an arbitrary local HTML file into the full pipeline (snapshot →
 * version → chunks/embeddings) so demos never depend on what the DOF publishes
 * that day. The document lands under the dof source with an inject-* id.
 */
export async function injectDocument(filePath: string, titulo: string): Promise<InjectResult> {
  const html = await readFile(filePath, 'utf8');

  let text = dofCrawler.extractText(html);
  if (text.length === 0) {
    const $ = cheerio.load(html);
    $('script, style').remove();
    text = normalizeText($('body').text());
  }
  if (text.length === 0) throw new Error('No text could be extracted from the file');

  const sections = extractSections(text);
  const contentHash = sha256Hex(text);
  const externalId = `inject-${contentHash.slice(0, 10)}`;
  const storage = createStorage();
  const storageKey = evidenceKey('dof', contentHash);

  const source = await db.query.sources.findFirst({ where: eq(sources.code, 'dof') });
  if (!source) throw new Error('Source dof not seeded');

  const existing = await db.query.documents.findFirst({
    where: and(eq(documents.sourceId, source.id), eq(documents.externalId, externalId)),
  });
  if (existing && existing.contentHash === contentHash) {
    return { outcome: 'unchanged', documentId: existing.id, externalId };
  }

  await storage.put(storageKey, html);

  if (!existing) {
    const [doc] = await db
      .insert(documents)
      .values({
        sourceId: source.id,
        externalId,
        url: `file://${filePath}`,
        title: titulo,
        publishedAt: new Date().toISOString().slice(0, 10),
        contentHash,
        storageKey,
        status: 'archived',
      })
      .returning();
    const [version] = await db
      .insert(documentVersions)
      .values({ documentId: doc.id, versionNumber: 1, contentHash, storageKey, contentText: text, sections })
      .returning();
    const chunkCount = await embedVersion(version.id, text);
    await db.update(documents).set({ status: 'embedded' }).where(eq(documents.id, doc.id));
    return { outcome: 'created', documentId: doc.id, externalId, chunkCount };
  }

  const last = await db.query.documentVersions.findFirst({
    where: eq(documentVersions.documentId, existing.id),
    orderBy: [desc(documentVersions.versionNumber)],
  });
  const versionNumber = (last?.versionNumber ?? 0) + 1;
  const [version] = await db
    .insert(documentVersions)
    .values({ documentId: existing.id, versionNumber, contentHash, storageKey, contentText: text, sections })
    .returning();
  const chunkCount = await embedVersion(version.id, text);
  await db
    .update(documents)
    .set({ contentHash, storageKey, status: 'embedded', lastSeenAt: new Date() })
    .where(eq(documents.id, existing.id));
  return { outcome: 'new_version', documentId: existing.id, externalId, chunkCount };
}
