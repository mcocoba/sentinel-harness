import { sql } from 'drizzle-orm';
import { db } from '@sentinel/db';

export class NotFoundError extends Error {}

function squash(s: string): string {
  return s.replace(/\s+/g, ' ').trim();
}

/**
 * A whitespace-tolerant regex for a citation quote, so we can locate it in the
 * archived text even if line breaks differ (the grounding validator matches the
 * same way). Returns null for quotes too short to locate reliably.
 */
function flexibleRegex(quote: string): RegExp | null {
  const core = squash(quote);
  if (core.length < 4) return null;
  const escaped = core.replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/ /g, '\\s+');
  try {
    return new RegExp(escaped);
  } catch {
    return null;
  }
}

type DocSection = { title: string; level: number; charStart: number };

export interface CitationContext {
  quote: string;
  note: string | null;
  /** Whether the quote was located verbatim in the archived source text. */
  found: boolean;
  /** The enclosing paragraph (raw, newlines preserved) so the human sees context. */
  paragraph: string;
  /** Highlight offsets of the quote within `paragraph`. */
  hlStart: number;
  hlEnd: number;
  leadingEllipsis: boolean;
  trailingEllipsis: boolean;
  /** Heading the citation falls under (HTML analog of a page), if known. */
  section: string | null;
}

/** The last section whose heading starts at or before `offset`. */
function sectionFor(sections: DocSection[], offset: number): string | null {
  let current: string | null = null;
  for (const s of sections) {
    if (s.charStart <= offset) current = s.title;
    else break;
  }
  return current;
}

const MAX_PARAGRAPH = 1400;

/** Locate a citation in the archived text and return its paragraph + highlight span. */
function extractContext(
  contentText: string,
  sections: DocSection[],
  quote: string,
  note: string | null,
): CitationContext {
  const miss: CitationContext = {
    quote,
    note,
    found: false,
    paragraph: '',
    hlStart: 0,
    hlEnd: 0,
    leadingEllipsis: false,
    trailingEllipsis: false,
    section: null,
  };

  const re = flexibleRegex(quote);
  if (!re) return miss;
  const m = re.exec(contentText);
  if (!m) return miss;

  const start = m.index;
  const end = m.index + m[0].length;

  // paragraph boundaries (double newline); fall back to the whole text
  let pStart = contentText.lastIndexOf('\n\n', start);
  pStart = pStart === -1 ? 0 : pStart + 2;
  let pEnd = contentText.indexOf('\n\n', end);
  pEnd = pEnd === -1 ? contentText.length : pEnd;

  // when there are no paragraph breaks, cap to a readable window around the match
  if (pEnd - pStart > MAX_PARAGRAPH) {
    pStart = Math.max(pStart, start - 450);
    pEnd = Math.min(pEnd, end + 450);
  }

  return {
    quote,
    note,
    found: true,
    paragraph: contentText.slice(pStart, pEnd),
    hlStart: start - pStart,
    hlEnd: end - pStart,
    leadingEllipsis: pStart > 0,
    trailingEllipsis: pEnd < contentText.length,
    section: sectionFor(sections, start),
  };
}

type ProvenanceRow = {
  id: string;
  verdict: string;
  recommended_action: string;
  deadline: string | null;
  rationale: string;
  confidence: number;
  citations: Array<{ quote: string; note?: string }> | null;
  created_at: string;
  company_name: string;
  municipality: string;
  state: string;
  document_id: string;
  document_title: string;
  document_url: string;
  external_id: string;
  published_at: string | null;
  storage_key: string;
  source_name: string;
  source_code: string;
  source_url: string;
  document_version_id: string;
  version_number: number;
  content_text: string;
  sections: DocSection[] | null;
};

/** Full source trail behind a verdict: original URL, document, archived paragraphs per citation. */
export async function getVerdictProvenance(id: string) {
  const { rows } = await db.execute<ProvenanceRow>(
    sql`
      select
        v.id, v.verdict, v.recommended_action, v.deadline, v.rationale, v.confidence, v.citations, v.created_at,
        c.name as company_name, c.municipality, c.state,
        d.id as document_id, d.title as document_title, d.url as document_url,
        d.external_id, d.published_at, d.storage_key,
        s.name as source_name, s.code as source_code, s.base_url as source_url,
        a.document_version_id, dv.version_number, dv.content_text, dv.sections
      from verdicts v
      join companies c on c.id = v.company_id
      join documents d on d.id = v.document_id
      join sources s on s.id = d.source_id
      join analyses a on a.id = v.analysis_id
      join document_versions dv on dv.id = a.document_version_id
      where v.id = ${id}
      limit 1
    `,
  );

  const row = rows[0];
  if (!row) throw new NotFoundError('Veredicto no encontrado');

  const citations = Array.isArray(row.citations) ? row.citations : [];
  const sections = Array.isArray(row.sections) ? row.sections : [];
  const contexts = citations.map((cit) => extractContext(row.content_text, sections, cit.quote, cit.note ?? null));

  return {
    verdict: {
      id: row.id,
      verdict: row.verdict,
      recommendedAction: row.recommended_action,
      deadline: row.deadline,
      rationale: row.rationale,
      confidence: row.confidence,
      createdAt: row.created_at,
    },
    company: { name: row.company_name, municipality: row.municipality, state: row.state },
    document: {
      id: row.document_id,
      title: row.document_title,
      url: row.document_url,
      externalId: row.external_id,
      publishedAt: row.published_at,
      storageKey: row.storage_key,
      versionNumber: row.version_number,
    },
    source: { name: row.source_name, code: row.source_code, url: row.source_url },
    citations: contexts,
  };
}
