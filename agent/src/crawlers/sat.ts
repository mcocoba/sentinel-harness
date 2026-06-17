import { existsSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import * as cheerio from 'cheerio';
import { SOURCES, normalizeText, type DiscoveredDoc } from '@sentinel/core';
import { fetchPageHtml } from './fetch.js';
import type { CrawlMode, SourceCrawler } from './types.js';

// SAT "Controles Volumétricos" minisite — the core recurring obligation of
// fuel retail. Server-rendered static pages with relative .html links.
const BASE_URL = SOURCES.sat.baseUrl;

const SELECTORS = {
  indexLinks: 'a[href$=".html"]',
  stripFromContent: 'script, style, nav, footer, header .navbar, #footer',
} as const;

const FIXTURES_DIR = new URL('../../fixtures/sat/', import.meta.url).pathname;

export function parseSatIndex(html: string): DiscoveredDoc[] {
  const $ = cheerio.load(html);
  const byId = new Map<string, DiscoveredDoc>();

  $(SELECTORS.indexLinks).each((_, el) => {
    const href = $(el).attr('href');
    if (!href || href.startsWith('http') || href === 'index.html') return;
    const externalId = href.replace(/\.html?$/, '');
    const title = $(el).text().replace(/\s+/g, ' ').trim();
    const existing = byId.get(externalId);
    if (!existing || title.length > existing.title.length) {
      byId.set(externalId, {
        externalId,
        url: `${BASE_URL}/${href}`,
        title: title.length >= 6 ? `SAT Controles Volumétricos — ${title}` : `SAT Controles Volumétricos — ${externalId}`,
      });
    }
  });
  return [...byId.values()];
}

export const satCrawler: SourceCrawler = {
  sourceCode: 'sat',

  async discover(mode: CrawlMode): Promise<DiscoveredDoc[]> {
    if (mode === 'fixtures') {
      const html = await readFile(join(FIXTURES_DIR, 'index.html'), 'utf8');
      return parseSatIndex(html).filter((doc) =>
        existsSync(join(FIXTURES_DIR, `${doc.externalId}.html`)),
      );
    }
    const html = await fetchPageHtml(`${BASE_URL}/index.html`);
    return parseSatIndex(html);
  },

  async fetchDocumentHtml(doc: DiscoveredDoc, mode: CrawlMode): Promise<string> {
    if (mode === 'fixtures') {
      return readFile(join(FIXTURES_DIR, `${doc.externalId}.html`), 'utf8');
    }
    return fetchPageHtml(doc.url);
  },

  extractText(html: string): string {
    const $ = cheerio.load(html);
    $(SELECTORS.stripFromContent).remove();
    const container = $('body');
    if (container.length === 0) return '';
    container.find('br').replaceWith('\n');
    container.find('p, div, tr, li, h1, h2, h3, h4, h5, h6').each((_, el) => {
      $(el).append('\n\n');
    });
    return normalizeText(container.text());
  },
};
