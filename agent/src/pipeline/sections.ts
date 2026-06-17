export interface DocSection {
  title: string;
  level: number;
  /** Offset of the heading within contentText. */
  charStart: number;
}

/**
 * A `\n\n`-delimited block is treated as a heading when it reads like a title:
 * short, few words, starts with a letter (uppercase), and isn't a full sentence.
 * The crawlers emit block elements (incl. h1–h6, p, div, li) separated by blank
 * lines, but the real section titles in these sources are plain title-case lines
 * rather than tagged headings — so we infer structure from the text itself.
 */
function isHeading(t: string): boolean {
  if (t.length < 3 || t.length > 70) return false;
  if (/[.;,]$/.test(t)) return false; // sentences/clauses/closings, not titles
  if (!/\p{L}/u.test(t)) return false; // must contain letters
  const words = t.split(/\s+/);
  if (words.length > 9) return false;
  if (/^\d/.test(t) && words.length <= 2) return false; // bare numbers/dates
  const first = t.trimStart()[0];
  return first === first.toUpperCase(); // titles start capitalized
}

// Above this, the doc is table/list-heavy and the heuristic is unreliable —
// better to report no section than a wrong one.
const MAX_SECTIONS = 25;

/**
 * Derive a heading-based section map from the archived contentText: each
 * title-like block mapped to its char offset. This is the HTML analog of a PDF
 * page — provenance maps a citation's offset to the section it falls under so a
 * human can locate the passage in the source.
 */
export function extractSections(contentText: string): DocSection[] {
  const out: DocSection[] = [];
  const sep = /\n{2,}/g;
  let blockStart = 0;
  let m: RegExpExecArray | null;

  const consider = (block: string, start: number) => {
    const lead = block.length - block.trimStart().length;
    const title = block.trim();
    if (isHeading(title)) out.push({ title, level: 1, charStart: start + lead });
  };

  while ((m = sep.exec(contentText)) !== null) {
    consider(contentText.slice(blockStart, m.index), blockStart);
    blockStart = m.index + m[0].length;
  }
  consider(contentText.slice(blockStart), blockStart);

  return out.length > MAX_SECTIONS ? [] : out;
}
