import { demoCrawler } from './demo.js';
import { dofCrawler } from './dof.js';
import { satCrawler } from './sat.js';
import type { SourceCrawler } from './types.js';

export * from './types.js';

// Adding a source = adding one file in this folder and one line here.
const crawlers: Record<string, SourceCrawler> = {
  dof: dofCrawler,
  sat: satCrawler,
  demo: demoCrawler,
};

export function getCrawler(sourceCode: string): SourceCrawler {
  const crawler = crawlers[sourceCode];
  if (!crawler) {
    throw new Error(`No crawler registered for source: ${sourceCode}`);
  }
  return crawler;
}

export function listCrawlers(): SourceCrawler[] {
  return Object.values(crawlers);
}
