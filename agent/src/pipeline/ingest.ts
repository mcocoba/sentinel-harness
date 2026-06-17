import { and, eq } from 'drizzle-orm';
import {
  EMBED_BATCH_SIZE,
  createStorage,
  evidenceKey,
  sha256Hex,
  type IngestJobPayload,
  type IngestOutcome,
} from '@sentinel/core';
import { db, documents, documentVersions, chunks, sources } from '@sentinel/db';
import { createEmbeddingProvider, embeddingModelTag } from '@sentinel/llm';
import { getCrawler, crawlModeFromEnv, type CrawlMode } from '../crawlers/index.js';
import { chunkText } from './chunking.js';
import { extractSections } from './sections.js';

export interface IngestResult {
  outcome: IngestOutcome;
  documentId: string;
  versionNumber?: number;
  chunkCount?: number;
}

/**
 * Idempotent ingestion of one discovered document:
 * fetch HTML → extract normalized text → sha256 → compare with what we have →
 * immutable snapshot + version + chunks/embeddings only when content is new.
 */
export async function ingestDocument(
  payload: IngestJobPayload,
  modeOverride?: CrawlMode,
): Promise<IngestResult> {
  const mode = modeOverride ?? crawlModeFromEnv();
  const crawler = getCrawler(payload.sourceCode);
  const storage = createStorage();

  const source = await db.query.sources.findFirst({
    where: eq(sources.code, payload.sourceCode),
  });
  if (!source) throw new Error(`Source not seeded: ${payload.sourceCode}`);

  const existing = await db.query.documents.findFirst({
    where: and(eq(documents.sourceId, source.id), eq(documents.externalId, payload.externalId)),
  });

  const html = await crawler.fetchDocumentHtml(
    { externalId: payload.externalId, url: payload.url, title: payload.title, publishedAt: payload.publishedAt },
    mode,
  );
  const text = crawler.extractText(html);
  if (text.length === 0) {
    throw new Error(`Empty text extracted for ${payload.sourceCode}:${payload.externalId}`);
  }
  const sections = extractSections(text);
  const contentHash = sha256Hex(text);

  // Same content as the current version → nothing to write anywhere.
  if (existing && existing.contentHash === contentHash) {
    await db
      .update(documents)
      .set({ lastSeenAt: new Date() })
      .where(eq(documents.id, existing.id));
    return { outcome: 'unchanged', documentId: existing.id };
  }

  const storageKey = evidenceKey(payload.sourceCode, contentHash);
  await storage.put(storageKey, html); // write-once: content-addressed snapshot

  try {
    if (!existing) {
      const [doc] = await db
        .insert(documents)
        .values({
          sourceId: source.id,
          externalId: payload.externalId,
          url: payload.url,
          title: payload.title,
          publishedAt: payload.publishedAt,
          contentHash,
          storageKey,
          status: 'archived',
        })
        .returning();
      const versionNumber = 1;
      const [version] = await db
        .insert(documentVersions)
        .values({ documentId: doc.id, versionNumber, contentHash, storageKey, contentText: text, sections })
        .returning();
      const chunkCount = await embedVersion(version.id, text);
      await db.update(documents).set({ status: 'embedded' }).where(eq(documents.id, doc.id));
      return { outcome: 'created', documentId: doc.id, versionNumber, chunkCount };
    }

    // Existing document with new content → new version.
    const versions = await db.query.documentVersions.findMany({
      where: eq(documentVersions.documentId, existing.id),
      orderBy: (v, { desc }) => [desc(v.versionNumber)],
      limit: 1,
    });
    const versionNumber = (versions[0]?.versionNumber ?? 0) + 1;
    const [version] = await db
      .insert(documentVersions)
      .values({ documentId: existing.id, versionNumber, contentHash, storageKey, contentText: text, sections })
      .returning();
    const chunkCount = await embedVersion(version.id, text);
    await db
      .update(documents)
      .set({ title: payload.title, contentHash, storageKey, status: 'embedded', lastSeenAt: new Date() })
      .where(eq(documents.id, existing.id));
    return { outcome: 'new_version', documentId: existing.id, versionNumber, chunkCount };
  } catch (err) {
    const docId = existing?.id;
    if (docId) {
      await db.update(documents).set({ status: 'failed' }).where(eq(documents.id, docId)).catch(() => {});
    }
    throw err; // let pg-boss retry
  }
}

/** Chunks the text, embeds in batches and inserts chunk rows for a version. */
export async function embedVersion(documentVersionId: string, text: string): Promise<number> {
  const provider = createEmbeddingProvider();
  const parts = chunkText(text);
  const tag = embeddingModelTag(provider);

  for (let offset = 0; offset < parts.length; offset += EMBED_BATCH_SIZE) {
    const batch = parts.slice(offset, offset + EMBED_BATCH_SIZE);
    const vectors = await provider.embed(batch.map((c) => c.content));
    await db.insert(chunks).values(
      batch.map((c, i) => ({
        documentVersionId,
        chunkIndex: offset + i,
        content: c.content,
        charStart: c.charStart,
        charEnd: c.charEnd,
        embedding: vectors[i],
        embeddingModel: tag,
      })),
    );
  }
  return parts.length;
}
