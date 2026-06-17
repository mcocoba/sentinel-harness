import { eq, isNull } from 'drizzle-orm';
import { loadEnv } from '@sentinel/core';
import { closeDb, db, documentVersions } from '@sentinel/db';
import { extractSections } from '../pipeline/sections.js';

/**
 * One-off backfill: derive the section map for archived document versions that
 * predate the `sections` column, computed from their stored contentText.
 */
async function main() {
  loadEnv();
  const pending = await db
    .select({ id: documentVersions.id, contentText: documentVersions.contentText })
    .from(documentVersions)
    .where(isNull(documentVersions.sections));

  console.log(`[backfill] ${pending.length} version(s) without sections`);
  let updated = 0;
  for (const v of pending) {
    const sections = extractSections(v.contentText);
    await db.update(documentVersions).set({ sections }).where(eq(documentVersions.id, v.id));
    updated++;
    console.log(`[backfill] ${v.id}: ${sections.length} section(s)`);
  }
  console.log(`[backfill] done (${updated}/${pending.length} updated)`);
  await closeDb();
}

void main();
