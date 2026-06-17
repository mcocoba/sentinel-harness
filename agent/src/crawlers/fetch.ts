import { chromium, type Browser } from 'playwright';

const USER_AGENT =
  'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0 Safari/537.36';

const NAVIGATION_TIMEOUT_MS = 45_000;
const MAX_RETRIES = 2;
const MAX_URLS_PER_CALL = 30;

// One Chromium for the whole process. Launching a browser per fetch was the
// main RAM guardrail gap: a scan ingests dozens of documents and each launch
// is a full multi-process Chromium.
let browserPromise: Promise<Browser> | undefined;

async function getBrowser(): Promise<Browser> {
  if (browserPromise) {
    const existing = await browserPromise.catch(() => undefined);
    if (existing?.isConnected()) return existing;
    browserPromise = undefined;
  }
  browserPromise = chromium.launch({
    // dof.gob.mx serves an incomplete TLS chain; chromium must tolerate it.
    args: ['--ignore-certificate-errors'],
  });
  return browserPromise;
}

/** Closes the shared browser. Call on shutdown so the process can exit. */
export async function closeSharedBrowser(): Promise<void> {
  if (!browserPromise) return;
  const browser = await browserPromise.catch(() => undefined);
  browserPromise = undefined;
  await browser?.close().catch(() => {});
}

/**
 * Fetches the rendered HTML of the given URLs reusing the shared browser.
 * All parsing happens elsewhere on the returned strings, so live and fixtures
 * modes share a single parsing path. URLs that still fail after retries are
 * omitted from the result (mirrors the previous crawler behavior).
 */
export async function fetchPagesHtml(urls: string[]): Promise<Map<string, string>> {
  if (urls.length > MAX_URLS_PER_CALL) {
    throw new Error(`fetchPagesHtml: ${urls.length} urls exceeds the ${MAX_URLS_PER_CALL} cap`);
  }
  const results = new Map<string, string>();
  const browser = await getBrowser();
  const context = await browser.newContext({ userAgent: USER_AGENT });
  try {
    const page = await context.newPage();
    for (const url of urls) {
      for (let attempt = 0; attempt <= MAX_RETRIES; attempt++) {
        try {
          await page.goto(url, { waitUntil: 'domcontentloaded', timeout: NAVIGATION_TIMEOUT_MS });
          results.set(url, await page.content());
          break;
        } catch (err) {
          if (attempt === MAX_RETRIES) {
            console.warn(`[fetch] giving up on ${url} after ${MAX_RETRIES + 1} attempts:`, err);
          }
        }
      }
    }
  } finally {
    await context.close();
  }
  return results;
}

export async function fetchPageHtml(url: string): Promise<string> {
  const pages = await fetchPagesHtml([url]);
  const html = pages.get(url);
  if (!html) throw new Error(`Failed to fetch ${url}`);
  return html;
}
