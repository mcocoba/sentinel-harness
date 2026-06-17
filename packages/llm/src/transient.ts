const MAX_TRANSIENT_RETRIES = 4;

const sleep = (ms: number): Promise<void> => new Promise((r) => setTimeout(r, ms));

/** Wait suggested by the API ("Please try again in 4.576s." / Retry-After), if any. */
function suggestedWaitMs(res: Response, body: string): number | undefined {
  const retryAfter = Number(res.headers.get('retry-after'));
  if (Number.isFinite(retryAfter) && retryAfter > 0) return retryAfter * 1000;
  const m = /try again in ([\d.]+)s/i.exec(body);
  return m ? Number(m[1]) * 1000 : undefined;
}

/**
 * POSTs JSON, retrying 429/5xx with the API-suggested wait or exponential
 * backoff. Returns the OK response; throws on non-transient errors or when
 * retries are exhausted.
 */
export async function postJsonWithRetry(
  url: string,
  headers: Record<string, string>,
  payload: unknown,
  label: string,
): Promise<Response> {
  for (let attempt = 0; ; attempt++) {
    const res = await fetch(url, { method: 'POST', headers, body: JSON.stringify(payload) });
    if (res.ok) return res;

    const body = await res.text();
    const transient = res.status === 429 || res.status >= 500;
    if (!transient || attempt >= MAX_TRANSIENT_RETRIES) {
      throw new Error(`${label} failed (${res.status}): ${body.slice(0, 500)}`);
    }
    const waitMs = suggestedWaitMs(res, body) ?? 2000 * 2 ** attempt;
    console.warn(
      `[llm] ${label} ${res.status} — retrying in ${Math.round(waitMs)}ms (attempt ${attempt + 1}/${MAX_TRANSIENT_RETRIES})`,
    );
    await sleep(waitMs);
  }
}
