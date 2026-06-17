import type { DiscoveredDoc } from '@sentinel/core';

export type CrawlMode = 'live' | 'fixtures';

export interface SourceCrawler {
  sourceCode: string;
  /** Reads the source's index and lists the documents published there. */
  discover(mode: CrawlMode): Promise<DiscoveredDoc[]>;
  /** Fetches the raw HTML of one document (the evidence snapshot). */
  fetchDocumentHtml(doc: DiscoveredDoc, mode: CrawlMode): Promise<string>;
  /** Extracts normalized plain text from a document's HTML. Pure. */
  extractText(html: string): string;
}

export function crawlModeFromEnv(): CrawlMode {
  const mode = process.env.CRAWL_MODE ?? 'fixtures';
  if (mode !== 'live' && mode !== 'fixtures') {
    throw new Error(`Invalid CRAWL_MODE: ${mode} (live | fixtures)`);
  }
  return mode;
}
