import { existsSync } from 'node:fs';
import { readFile, readdir } from 'node:fs/promises';
import { join } from 'node:path';
import * as cheerio from 'cheerio';
import { SOURCES, normalizeText, type DiscoveredDoc } from '@sentinel/core';
import { fetchPageHtml } from './fetch.js';
import type { CrawlMode, SourceCrawler } from './types.js';

const BASE_URL = SOURCES.dof.baseUrl;

// The only place DOF selectors live. Verified against the live site (2026-06).
const SELECTORS = {
  indexLinks: 'a[href*="nota_detalle.php"]',
  notaBody: '#DivDetalleNota',
} as const;

const FIXTURES_DIR = new URL('../../fixtures/dof/', import.meta.url).pathname;

/** Parses the daily index page into discovered documents. Pure. */
export function parseIndex(html: string): DiscoveredDoc[] {
  const $ = cheerio.load(html);
  const byId = new Map<string, DiscoveredDoc>();

  $(SELECTORS.indexLinks).each((_, el) => {
    const href = $(el).attr('href');
    if (!href) return;

    let url: URL;
    try {
      url = new URL(href, BASE_URL);
    } catch {
      return;
    }
    const codigo = url.searchParams.get('codigo');
    if (!codigo) return;

    const title = $(el).text().replace(/\s+/g, ' ').trim();
    if (title.length < 10) return; // skip "ver más"-style auxiliary links

    // fecha is DD/MM/YYYY on the index links
    const fecha = url.searchParams.get('fecha');
    let publishedAt: string | undefined;
    if (fecha) {
      const m = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(fecha);
      if (m) publishedAt = `${m[3]}-${m[2]}-${m[1]}`;
    }

    // The index repeats each nota with link variants (including a known DOF
    // quirk where one variant carries a wrong year). Merge per codigo: keep
    // the longest title and the most recent fecha (with its matching URL).
    const existing = byId.get(codigo);
    if (!existing) {
      byId.set(codigo, { externalId: codigo, url: url.toString(), title, publishedAt });
      return;
    }
    if (title.length > existing.title.length) existing.title = title;
    if (publishedAt && (!existing.publishedAt || publishedAt > existing.publishedAt)) {
      existing.publishedAt = publishedAt;
      existing.url = url.toString();
    }
  });

  return [...byId.values()];
}

function fixtureIndexPath(): string {
  return join(FIXTURES_DIR, 'index.html');
}

function fixtureNotaPath(externalId: string): string {
  return join(FIXTURES_DIR, `nota-${externalId}.html`);
}

export const dofCrawler: SourceCrawler = {
  sourceCode: 'dof',

  async discover(mode: CrawlMode): Promise<DiscoveredDoc[]> {
    if (mode === 'fixtures') {
      const html = await readFile(fixtureIndexPath(), 'utf8');
      const docs = parseIndex(html);
      // Offline demo ingests exactly the notes that were captured as fixtures.
      return docs.filter((doc) => existsSync(fixtureNotaPath(doc.externalId)));
    }
    const html = await fetchPageHtml(`${BASE_URL}/`);
    return parseIndex(html);
  },

  async fetchDocumentHtml(doc: DiscoveredDoc, mode: CrawlMode): Promise<string> {
    if (mode === 'fixtures') {
      return readFile(fixtureNotaPath(doc.externalId), 'utf8');
    }
    return fetchPageHtml(doc.url);
  },

  extractText(html: string): string {
    const $ = cheerio.load(html);
    const container = $(SELECTORS.notaBody);
    if (container.length === 0) return '';
    container.find('script, style').remove();
    // Make block boundaries explicit so paragraph chunking sees real paragraphs.
    container.find('br').replaceWith('\n');
    container.find('p, div, tr, li, h1, h2, h3, h4, h5, h6').each((_, el) => {
      $(el).append('\n\n');
    });
    return normalizeText(container.text());
  },
};

/** Lists the externalIds that have a captured nota fixture. */
export async function listDofFixtureNotas(): Promise<string[]> {
  const files = await readdir(FIXTURES_DIR).catch(() => [] as string[]);
  return files
    .filter((f) => f.startsWith('nota-') && f.endsWith('.html'))
    .map((f) => f.slice('nota-'.length, -'.html'.length));
}
