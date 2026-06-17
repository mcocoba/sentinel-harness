import { createHash } from 'node:crypto';

/**
 * Normalizes extracted text so hashing is stable across cosmetic changes:
 * NFC unicode form, LF newlines, collapsed spaces/tabs, trimmed lines,
 * no leading/trailing blank lines, blank runs collapsed to one.
 */
export function normalizeText(raw: string): string {
  const lines = raw
    .normalize('NFC')
    .replace(/\r\n?/g, '\n')
    .split('\n')
    .map((line) => line.replace(/[ \t\u00A0]+/g, ' ').trim());

  const out: string[] = [];
  for (const line of lines) {
    if (line === '' && (out.length === 0 || out[out.length - 1] === '')) continue;
    out.push(line);
  }
  while (out.length > 0 && out[out.length - 1] === '') out.pop();
  return out.join('\n');
}

export function sha256Hex(input: string | Buffer): string {
  return createHash('sha256').update(input).digest('hex');
}
