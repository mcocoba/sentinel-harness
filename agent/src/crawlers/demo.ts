import * as cheerio from 'cheerio';
import { eq } from 'drizzle-orm';
import { normalizeText, type DiscoveredDoc } from '@sentinel/core';
import { db, sources } from '@sentinel/db';
import { fetchPageHtml } from './fetch.js';
import type { CrawlMode, SourceCrawler } from './types.js';

// We author the demo pages, so the selectors are ours and stable.
// The page IS the document: a single controlled page whose content (the <h1>)
// flips between the no_cambios / si_cambios variants.
const SELECTORS = {
  content: 'main#skip',
} as const;

// Stable across variants on purpose: flipping no_cambios → si_cambios must be
// detected as a CONTENT CHANGE on the SAME document (new_version), which is what
// triggers the analysis pipeline. A variant-derived id would look like two
// different documents and never produce a change.
const DEMO_EXTERNAL_ID = 'dof-demo-frontera';

/**
 * The demo source's base URL lives in the DB (sources.base_url) and is edited
 * from the sources admin (/fuentes). Point it at a new page and the next scan
 * sees changed content on the same document — that is what triggers analysis.
 */
async function demoBaseUrl(): Promise<string> {
  const row = await db.query.sources.findFirst({ where: eq(sources.code, 'demo') });
  if (!row) throw new Error('Demo source not seeded — run pnpm seed');
  return row.baseUrl.replace(/\/$/, '');
}

/** The page title is its first heading; falls back to a generic demo label. */
function titleFromHtml(html: string): string {
  const $ = cheerio.load(html);
  const h1 = $('h1').first().text().replace(/\s+/g, ' ').trim();
  return h1 || 'Comunicado DOF (demo)';
}

export const demoCrawler: SourceCrawler = {
  sourceCode: 'demo',

  // The demo page ARE the controlled fixture, so both crawl modes fetch live.
  async discover(_mode: CrawlMode): Promise<DiscoveredDoc[]> {
    const url = await demoBaseUrl();
    const html = await fetchPageHtml(url);
    return [{ externalId: DEMO_EXTERNAL_ID, url, title: titleFromHtml(html) }];
  },

  async fetchDocumentHtml(doc: DiscoveredDoc, _mode: CrawlMode): Promise<string> {
    return fetchPageHtml(doc.url);
  },

  extractText(html: string): string {
    const $ = cheerio.load(html);
    const container = $(SELECTORS.content);
    const root = container.length ? container : $('body');
    root.find('script, style, nav, footer').remove();
    // Make block boundaries explicit so paragraph chunking sees real paragraphs.
    root.find('br').replaceWith('\n');
    root.find('p, div, tr, li, h1, h2, h3, h4, h5, h6').each((_, el) => {
      $(el).append('\n\n');
    });
    return normalizeText(root.text());
  },
};
