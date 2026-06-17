import './../src/llm-sink.js';
import { eq } from 'drizzle-orm';
import { loadEnv } from '@sentinel/core';
import { db, closeDb, chunks, documentVersions } from '@sentinel/db';
import { embedVersion } from '../src/pipeline/ingest.js';

/**
 * Re-embeds every stored document version with the currently configured
 * embedding provider. Reads the normalized text from documentVersions.contentText
 * (no re-crawl), deletes the version's existing chunks and regenerates them.
 *
 * Use after switching EMBEDDINGS_PROVIDER/EMBEDDINGS_MODEL: vectors from
 * different models share one pgvector column and are not comparable.
 */
async function main(): Promise<void> {
  loadEnv();
  const provider = process.env.EMBEDDINGS_PROVIDER ?? 'mock';
  const model = process.env.EMBEDDINGS_MODEL ?? '(default)';
  console.log(`Re-embedding with EMBEDDINGS_PROVIDER=${provider} model=${model}`);

  const versions = await db.query.documentVersions.findMany({
    columns: { id: true, documentId: true, versionNumber: true, contentText: true },
  });
  console.log(`Found ${versions.length} document version(s).`);

  let totalChunks = 0;
  for (const v of versions) {
    await db.delete(chunks).where(eq(chunks.documentVersionId, v.id));
    const count = await embedVersion(v.id, v.contentText);
    totalChunks += count;
    console.log(`  doc ${v.documentId} v${v.versionNumber}: ${count} chunk(s)`);
  }

  console.log(`Done. Re-embedded ${totalChunks} chunk(s) across ${versions.length} version(s).`);
  await closeDb();
}

main().catch(async (err) => {
  console.error(err);
  await closeDb();
  process.exit(1);
});
