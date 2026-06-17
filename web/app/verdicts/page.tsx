'use client';

import Link from 'next/link';
import { useEffect, useMemo, useState } from 'react';

const API_URL = process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:4001';

interface VerdictRow {
  id: string;
  verdict: string;
  recommended_action: string;
  deadline: string | null;
  rationale: string;
  confidence: number;
  citations: Array<{ quote: string; note?: string }>;
  created_at: string;
  run_id: string;
  company_name: string;
  company_municipality: string;
  company_state: string;
  document_id: string;
  document_title: string;
  document_url: string;
  document_published_at: string | null;
  source_name: string;
  summary: string;
  risk_level: string;
  urgencia: number;
}

interface CitationContext {
  quote: string;
  note: string | null;
  found: boolean;
  paragraph: string;
  hlStart: number;
  hlEnd: number;
  leadingEllipsis: boolean;
  trailingEllipsis: boolean;
  section: string | null;
}

interface Provenance {
  verdict: { id: string; verdict: string; rationale: string; confidence: number };
  company: { name: string; municipality: string; state: string };
  document: {
    id: string;
    title: string;
    url: string;
    externalId: string;
    publishedAt: string | null;
    storageKey: string;
    versionNumber: number;
  };
  source: { name: string; code: string; url: string };
  citations: CitationContext[];
}

const LIGHT: Record<string, { dot: string; label: string; border: string; text: string }> = {
  aplica: { dot: 'bg-alarm', label: 'APLICA', border: 'border-alarm/50', text: 'text-alarm' },
  no_aplica: { dot: 'bg-phosphor', label: 'NO APLICA', border: 'border-phosphor-dim', text: 'text-phosphor' },
  requiere_revision: { dot: 'bg-amber', label: 'REQUIERE REVISIÓN', border: 'border-amber/50', text: 'text-amber' },
};

/** Risk level → header tone. Crítico/Alto read as alarm, Medio amber, Bajo phosphor. */
const RISK_TONE: Record<string, { dot: string; text: string }> = {
  Crítico: { dot: 'bg-alarm', text: 'text-alarm' },
  Alto: { dot: 'bg-alarm', text: 'text-alarm' },
  Medio: { dot: 'bg-amber', text: 'text-amber' },
  Bajo: { dot: 'bg-phosphor', text: 'text-phosphor' },
};

const VERDICT_ORDER: Record<string, number> = { aplica: 0, requiere_revision: 1, no_aplica: 2 };

/** Best-effort document type from the source URL (the pipeline archives HTML today). */
function docType(url: string): string {
  const path = (url.split(/[?#]/)[0] ?? '').toLowerCase();
  if (path.endsWith('.pdf')) return 'PDF';
  if (path.endsWith('.xml')) return 'XML';
  if (path.endsWith('.doc') || path.endsWith('.docx')) return 'Word';
  if (path.endsWith('.txt')) return 'Texto';
  if (path.startsWith('file://')) return 'Archivo';
  return 'HTML';
}

interface RegulationGroup {
  documentId: string;
  title: string;
  url: string;
  source: string;
  publishedAt: string | null;
  riskLevel: string;
  urgencia: number;
  verdicts: VerdictRow[];
}

/** Groups the flat verdict rows by detected regulation (document). Input is
 *  already ordered newest-first, so Map insertion order keeps that. */
function groupByDocument(rows: VerdictRow[]): RegulationGroup[] {
  const map = new Map<string, RegulationGroup>();
  for (const r of rows) {
    let g = map.get(r.document_id);
    if (!g) {
      g = {
        documentId: r.document_id,
        title: r.document_title,
        url: r.document_url,
        source: r.source_name,
        publishedAt: r.document_published_at,
        riskLevel: r.risk_level,
        urgencia: r.urgencia,
        verdicts: [],
      };
      map.set(r.document_id, g);
    }
    g.verdicts.push(r);
  }
  return [...map.values()];
}

export default function VerdictsPage() {
  const [verdicts, setVerdicts] = useState<VerdictRow[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [provId, setProvId] = useState<string | null>(null);

  useEffect(() => {
    fetch(`${API_URL}/api/verdicts`, { cache: 'no-store' })
      .then((res) => res.json())
      .then((d) => setVerdicts(d.verdicts as VerdictRow[]))
      .catch(() => setError('No se pudo contactar a la API'));
  }, []);

  const groups = useMemo(() => (verdicts ? groupByDocument(verdicts) : []), [verdicts]);

  return (
    <main className="mx-auto max-w-5xl px-6 py-10">
      <header className="rise mb-8 border-b border-hairline pb-5">
        <p className="mb-1 text-[11px] uppercase tracking-[0.35em] text-fog-dim">el resultado núcleo</p>
        <h1 className="font-(family-name:--font-display) text-3xl font-bold text-ink">Veredictos por cambio detectado</h1>
        {groups.length > 0 && (
          <p className="mt-2 text-xs text-fog-dim">
            {groups.length} {groups.length === 1 ? 'cambio detectado' : 'cambios detectados'} · cada uno cruzado contra
            todas las empresas vigiladas
          </p>
        )}
      </header>

      {error && <div className="rounded-lg border border-alarm/50 bg-alarm/10 px-4 py-3 text-sm text-alarm">▲ {error}</div>}
      {verdicts === null && !error && <p className="text-sm text-fog-dim">cargando…</p>}
      {verdicts?.length === 0 && (
        <p className="text-sm text-fog-dim">Sin veredictos aún — analiza un documento desde el pipeline.</p>
      )}

      <div className="space-y-5">
        {groups.map((g, i) => (
          <RegulationCard key={g.documentId} group={g} onProvenance={setProvId} delay={i * 60} />
        ))}
      </div>

      {provId && <ProvenanceModal id={provId} onClose={() => setProvId(null)} />}
    </main>
  );
}

function RegulationCard({
  group,
  onProvenance,
  delay,
}: {
  group: RegulationGroup;
  onProvenance: (id: string) => void;
  delay: number;
}) {
  const [showNoAplica, setShowNoAplica] = useState(false);
  const tone = RISK_TONE[group.riskLevel] ?? RISK_TONE.Medio;

  const sorted = [...group.verdicts].sort(
    (a, b) =>
      (VERDICT_ORDER[a.verdict] ?? 9) - (VERDICT_ORDER[b.verdict] ?? 9) || b.confidence - a.confidence,
  );
  const actionable = sorted.filter((v) => v.verdict !== 'no_aplica');
  const noAplica = sorted.filter((v) => v.verdict === 'no_aplica');

  const counts: string = (['aplica', 'requiere_revision', 'no_aplica'] as const)
    .map((k) => ({ k, n: group.verdicts.filter((v) => v.verdict === k).length }))
    .filter((x) => x.n > 0)
    .map((x) => `${x.n} ${x.k === 'aplica' ? 'aplican' : x.k === 'requiere_revision' ? 'a revisión' : 'no aplican'}`)
    .join(' · ');

  return (
    <article
      className="rise overflow-hidden rounded-lg border border-hairline bg-panel shadow-sm"
      style={{ animationDelay: `${delay}ms` }}
    >
      <header className="border-b border-hairline px-4 py-3">
        <div className="flex items-start justify-between gap-3">
          <div className="flex min-w-0 items-start gap-2.5">
            <span className={`mt-1 inline-block h-3 w-3 shrink-0 rounded-full ${tone.dot}`} />
            <div className="min-w-0">
              <h2 className="font-(family-name:--font-display) text-base font-semibold leading-snug text-ink">
                {group.title}
              </h2>
              <p className="mt-0.5 flex flex-wrap items-center gap-x-2 text-[10px] uppercase tracking-wider text-fog-dim">
                <span className="rounded border border-hairline px-1 py-px text-[9px] font-semibold">{docType(group.url)}</span>
                <span>{group.source}</span>
                {group.publishedAt && <span>· {group.publishedAt}</span>}
                <span className={`font-semibold ${tone.text}`}>· riesgo {group.riskLevel}</span>
              </p>
            </div>
          </div>
          <a
            href={group.url}
            target="_blank"
            rel="noopener noreferrer"
            className="shrink-0 text-[10px] text-accent/70 hover:text-accent"
          >
            original ↗
          </a>
        </div>
        {counts && <p className="mt-2 pl-[22px] text-[10px] text-fog-dim">{counts}</p>}
      </header>

      <div className="divide-y divide-hairline">
        {actionable.length === 0 ? (
          <p className="px-4 py-3 text-xs text-fog-dim">Ninguna empresa vigilada requiere acción por este cambio.</p>
        ) : (
          actionable.map((v) => <CompanyRow key={v.id} v={v} onProvenance={onProvenance} />)
        )}
      </div>

      {noAplica.length > 0 && (
        <div className="border-t border-hairline bg-panel-2/40">
          <button
            type="button"
            onClick={() => setShowNoAplica((s) => !s)}
            className="flex w-full items-center gap-1.5 px-4 py-2 text-[10px] uppercase tracking-wider text-fog-dim transition-colors hover:text-fog"
          >
            <span>{showNoAplica ? '▾' : '▸'}</span>
            {noAplica.length} no {noAplica.length === 1 ? 'aplica' : 'aplican'}
          </button>
          {showNoAplica && (
            <div className="divide-y divide-hairline border-t border-hairline">
              {noAplica.map((v) => (
                <CompanyRow key={v.id} v={v} onProvenance={onProvenance} muted />
              ))}
            </div>
          )}
        </div>
      )}
    </article>
  );
}

function CompanyRow({
  v,
  onProvenance,
  muted = false,
}: {
  v: VerdictRow;
  onProvenance: (id: string) => void;
  muted?: boolean;
}) {
  const light = LIGHT[v.verdict] ?? LIGHT.requiere_revision;
  return (
    <div className={`px-4 py-3 ${muted ? 'opacity-70' : ''}`}>
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <span className={`inline-flex items-center gap-1.5 rounded-full border px-2 py-0.5 text-[9px] font-bold uppercase tracking-wider ${light.border} ${light.text}`}>
              <span className={`inline-block h-1.5 w-1.5 rounded-full ${light.dot}`} />
              {light.label}
            </span>
            <span className="truncate text-sm font-medium text-ink">{v.company_name}</span>
            <span className="shrink-0 text-[10px] uppercase tracking-wider text-fog-dim">
              {v.company_municipality}, {v.company_state}
            </span>
          </div>

          {!muted && (
            <div className="mt-1.5 space-y-1.5 text-xs leading-relaxed">
              {v.verdict !== 'no_aplica' ? (
                <p className="text-ink">
                  <span className="text-accent">▶</span> Debe{' '}
                  {v.recommended_action.charAt(0).toLowerCase() + v.recommended_action.slice(1)}
                  {v.deadline && <strong className="text-amber"> antes del {v.deadline}</strong>}
                </p>
              ) : (
                <p className="text-fog">{v.recommended_action}</p>
              )}
              <p className="text-fog">{v.rationale}</p>
            </div>
          )}
        </div>

        <div className="flex shrink-0 flex-col items-end gap-1 text-[10px] text-fog-dim">
          <span>confianza {v.confidence}</span>
          <button type="button" onClick={() => onProvenance(v.id)} className="text-accent/70 hover:text-accent">
            trazabilidad
          </button>
          <Link href={`/runs/${v.run_id}`} className="text-accent/70 hover:text-accent">
            ver corrida →
          </Link>
        </div>
      </div>
    </div>
  );
}

function ProvenanceModal({ id, onClose }: { id: string; onClose: () => void }) {
  const [data, setData] = useState<Provenance | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    fetch(`${API_URL}/api/verdicts/${id}/provenance`, { cache: 'no-store' })
      .then(async (res) => {
        if (!res.ok) throw new Error();
        return res.json();
      })
      .then((d) => setData(d as Provenance))
      .catch(() => setError('No se pudo cargar la trazabilidad'));
  }, [id]);

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-ink/40 p-4 backdrop-blur-sm" onClick={onClose}>
      <div
        className="rise max-h-[90vh] w-full max-w-2xl overflow-y-auto rounded-lg border border-hairline bg-panel p-6 shadow-xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="mb-4 flex items-start justify-between gap-4">
          <div>
            <p className="mb-1 text-[10px] uppercase tracking-[0.3em] text-fog-dim">trazabilidad de la fuente</p>
            <h2 className="font-(family-name:--font-display) text-lg font-semibold text-ink">
              {data?.company.name ?? 'Cargando…'}
            </h2>
          </div>
          <button type="button" onClick={onClose} className="text-fog-dim transition-colors hover:text-ink" aria-label="Cerrar">
            ✕
          </button>
        </div>

        {error && <p className="text-sm text-alarm">▲ {error}</p>}
        {!data && !error && <p className="text-sm text-fog-dim">cargando…</p>}

        {data && (
          <div className="space-y-5">
            {/* document + source metadata */}
            <div className="rounded-md border border-hairline bg-panel-2 p-4 text-xs">
              <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1.5">
                <dt className="text-fog-dim">Documento</dt>
                <dd className="text-ink">{data.document.title}</dd>
                <dt className="text-fog-dim">Tipo</dt>
                <dd className="text-ink">{docType(data.document.url)}</dd>
                <dt className="text-fog-dim">Fuente</dt>
                <dd className="text-ink">{data.source.name}</dd>
                <dt className="text-fog-dim">Folio</dt>
                <dd className="font-mono text-ink">{data.document.externalId}</dd>
                {data.document.publishedAt && (
                  <>
                    <dt className="text-fog-dim">Publicado</dt>
                    <dd className="text-ink">{data.document.publishedAt}</dd>
                  </>
                )}
                <dt className="text-fog-dim">Versión</dt>
                <dd className="text-ink">v{data.document.versionNumber} · archivo {data.document.storageKey}</dd>
                <dt className="text-fog-dim">URL original</dt>
                <dd className="truncate">
                  <a
                    href={data.document.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="text-accent hover:underline"
                    title={data.document.url}
                  >
                    {data.document.url} ↗
                  </a>
                </dd>
              </dl>
            </div>

            {/* citations grounded in the archived text */}
            <div>
              <h3 className="mb-2 text-[10px] font-semibold uppercase tracking-[0.2em] text-fog-dim">
                pasajes que sustentan el veredicto ({data.citations.length})
              </h3>
              {data.citations.length === 0 ? (
                <p className="text-xs text-fog-dim">Este veredicto no registró citas.</p>
              ) : (
                <ul className="space-y-3">
                  {data.citations.map((c, i) => (
                    <li key={i} className="rounded-md border border-hairline bg-panel-2 p-3">
                      <div className="mb-1.5 flex flex-wrap items-center gap-x-2 text-[10px] uppercase tracking-wider text-fog-dim">
                        <span>cita {i + 1}</span>
                        {c.section && (
                          <span className="rounded border border-hairline bg-panel px-1.5 py-0.5 normal-case text-fog">
                            sección: «{c.section}»
                          </span>
                        )}
                        {c.note && <span className="text-fog normal-case">· {c.note}</span>}
                        {!c.found && <span className="text-amber">· no ubicada en el texto archivado</span>}
                      </div>
                      {c.found ? (
                        <p className="whitespace-pre-wrap text-xs leading-relaxed text-fog">
                          {c.leadingEllipsis && '… '}
                          {c.paragraph.slice(0, c.hlStart)}
                          <mark className="rounded bg-amber/25 px-0.5 text-ink">
                            {c.paragraph.slice(c.hlStart, c.hlEnd)}
                          </mark>
                          {c.paragraph.slice(c.hlEnd)}
                          {c.trailingEllipsis && ' …'}
                        </p>
                      ) : (
                        <blockquote className="border-l-2 border-accent-dim pl-3 text-xs italic text-fog">
                          “{c.quote}”
                        </blockquote>
                      )}
                    </li>
                  ))}
                </ul>
              )}
              <p className="mt-3 text-[10px] leading-relaxed text-fog-dim">
                Los pasajes resaltados se verificaron <strong>verbatim</strong> contra el texto archivado de la versión
                analizada (validador <span className="font-mono">citation-grounding</span>).
              </p>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
