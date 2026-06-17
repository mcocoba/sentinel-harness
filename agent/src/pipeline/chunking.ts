import { CHUNK_MAX_CHARS, CHUNK_OVERLAP_CHARS, CHUNK_TARGET_CHARS } from '@sentinel/core';

export interface TextChunk {
  content: string;
  charStart: number;
  charEnd: number;
}

interface Paragraph {
  text: string;
  start: number;
  end: number;
}

function splitParagraphs(text: string): Paragraph[] {
  const paragraphs: Paragraph[] = [];
  const re = /[^\n][\s\S]*?(?=\n\n|$)/g;
  let match: RegExpExecArray | null;
  while ((match = re.exec(text)) !== null) {
    const raw = match[0];
    if (raw.trim().length > 0) {
      paragraphs.push({ text: raw, start: match.index, end: match.index + raw.length });
    }
    re.lastIndex = match.index + raw.length + 1;
  }
  return paragraphs;
}

/** Hard-splits an oversized paragraph at word boundaries, tracking offsets. */
function splitOversized(p: Paragraph): Paragraph[] {
  if (p.text.length <= CHUNK_MAX_CHARS) return [p];
  const parts: Paragraph[] = [];
  let offset = 0;
  while (offset < p.text.length) {
    let end = Math.min(offset + CHUNK_MAX_CHARS, p.text.length);
    if (end < p.text.length) {
      const lastSpace = p.text.lastIndexOf(' ', end);
      if (lastSpace > offset + CHUNK_MAX_CHARS / 2) end = lastSpace;
    }
    parts.push({ text: p.text.slice(offset, end), start: p.start + offset, end: p.start + end });
    offset = end;
  }
  return parts;
}

/**
 * Deterministic paragraph chunking: greedy packing up to CHUNK_TARGET_CHARS,
 * hard-split at CHUNK_MAX_CHARS, and each chunk is prefixed with up to
 * CHUNK_OVERLAP_CHARS of the previous chunk's tail for retrieval continuity.
 * charStart/charEnd point into the normalized text (excluding the overlap
 * prefix) so Fase 2 citations can map back to exact offsets.
 */
export function chunkText(text: string): TextChunk[] {
  const paragraphs = splitParagraphs(text).flatMap(splitOversized);
  if (paragraphs.length === 0) return [];

  const groups: Paragraph[][] = [];
  let current: Paragraph[] = [];
  let currentLen = 0;

  for (const p of paragraphs) {
    const extra = p.text.length + (current.length > 0 ? 2 : 0);
    if (current.length > 0 && currentLen + extra > CHUNK_TARGET_CHARS) {
      groups.push(current);
      current = [];
      currentLen = 0;
    }
    current.push(p);
    currentLen += extra;
  }
  if (current.length > 0) groups.push(current);

  const chunks: TextChunk[] = [];
  let previousBody = '';
  for (const group of groups) {
    const body = group.map((p) => p.text).join('\n\n');
    const overlap = previousBody.length > 0 ? previousBody.slice(-CHUNK_OVERLAP_CHARS) : '';
    chunks.push({
      content: overlap.length > 0 ? `${overlap}\n\n${body}` : body,
      charStart: group[0].start,
      charEnd: group[group.length - 1].end,
    });
    previousBody = body;
  }
  return chunks;
}
