/**
 * One-shot, network-required script: captures today's DOF index page and the
 * first N notas as local fixtures so the whole pipeline can run offline.
 * Running it also validates the selectors against the live site.
 *
 * Usage: pnpm capture:dof [count]
 */
import { mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { loadEnv } from '@sentinel/core';
import { parseIndex, dofCrawler } from '../src/crawlers/dof.js';
import { closeSharedBrowser, fetchPageHtml } from '../src/crawlers/fetch.js';

const FIXTURES_DIR = new URL('../fixtures/dof/', import.meta.url).pathname;
const BASE_URL = 'https://www.dof.gob.mx';

async function main(): Promise<void> {
  loadEnv();
  const count = Number(process.argv[2] ?? 3);

  console.log(`Fetching DOF index: ${BASE_URL}/`);
  const indexHtml = await fetchPageHtml(`${BASE_URL}/`);
  const docs = parseIndex(indexHtml);
  if (docs.length === 0) {
    throw new Error('Index parsed to 0 documents — selectors may be stale.');
  }
  console.log(`Index lists ${docs.length} notas; capturing the first ${count}.`);

  await mkdir(FIXTURES_DIR, { recursive: true });
  await writeFile(join(FIXTURES_DIR, 'index.html'), indexHtml);
  console.log('Saved index.html');

  for (const doc of docs.slice(0, count)) {
    const html = await dofCrawler.fetchDocumentHtml(doc, 'live');
    const text = dofCrawler.extractText(html);
    if (text.length < 100) {
      console.warn(`! nota ${doc.externalId} extracted only ${text.length} chars — check #DivDetalleNota`);
    }
    await writeFile(join(FIXTURES_DIR, `nota-${doc.externalId}.html`), html);
    console.log(`Saved nota-${doc.externalId}.html (${text.length} chars of text) — ${doc.title.slice(0, 80)}`);
  }

  console.log('Done. Fixtures are ready for offline runs (CRAWL_MODE=fixtures).');
}

main()
  .catch((err) => {
    console.error('Capture failed:', err);
    process.exitCode = 1;
  })
  .finally(() => void closeSharedBrowser());
