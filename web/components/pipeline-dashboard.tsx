'use client';

import { useCallback, useEffect, useRef, useState } from 'react';

const API_URL = process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:4001';
const POLL_MS = 5000;

interface Status {
  sources: Array<{
    code: string;
    name: string;
    status: string;
    lastScanAt: string | null;
    lastError: string | null;
  }>;
  counters: {
    documents: number;
    archived: number;
    embedded: number;
    versions: number;
    chunks: number;
    embeddedChunks: number;
  };
  jobs: { queued: number; active: number; failed: number };
  recentDocuments: Array<{
    id: string;
    externalId: string;
    title: string;
    status: string;
    publishedAt: string | null;
    firstSeenAt: string;
  }>;
}

/** Animates a number towards its target with an eased count-up. */
function useCountUp(target: number): number {
  const [shown, setShown] = useState(target);
  const fromRef = useRef(target);

  useEffect(() => {
    const from = fromRef.current;
    if (from === target) return;
    const start = performance.now();
    const duration = 600;
    let raf = 0;
    const tick = (now: number) => {
      const t = Math.min((now - start) / duration, 1);
      const eased = 1 - (1 - t) ** 3;
      setShown(Math.round(from + (target - from) * eased));
      if (t < 1) raf = requestAnimationFrame(tick);
      else fromRef.current = target;
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [target]);

  return shown;
}

function Counter({ value, label }: { value: number; label: string }) {
  const shown = useCountUp(value);
  return (
    <div>
      <div className="font-(family-name:--font-display) text-5xl font-bold tabular-nums text-ink">
        {shown}
      </div>
      <div className="mt-1 text-[10px] uppercase tracking-[0.25em] text-fog-dim">{label}</div>
    </div>
  );
}

function StageCard({
  index,
  title,
  caption,
  active,
  children,
}: {
  index: string;
  title: string;
  caption: string;
  active: boolean;
  children: React.ReactNode;
}) {
  return (
    <section
      className={`rise relative rounded-lg border bg-panel p-5 shadow-sm transition-colors duration-500 ${
        active ? 'border-accent-dim' : 'border-hairline'
      }`}
    >
      <div className="mb-4 flex items-baseline justify-between">
        <h2 className="font-(family-name:--font-display) text-sm font-semibold uppercase tracking-[0.2em] text-fog">
          <span className="mr-2 text-fog-dim">{index}</span>
          {title}
        </h2>
        {active && <span className="blink text-[10px] uppercase tracking-widest text-accent">activo</span>}
      </div>
      {children}
      <p className="mt-4 border-t border-hairline pt-3 text-[11px] leading-relaxed text-fog-dim">{caption}</p>
    </section>
  );
}

function StatusBadge({ status }: { status: string }) {
  const styles: Record<string, string> = {
    embedded: 'text-phosphor border-phosphor-dim',
    archived: 'text-amber border-amber/40',
    discovered: 'text-fog border-hairline',
    failed: 'text-alarm border-alarm/40',
  };
  return (
    <span className={`rounded border px-1.5 py-0.5 text-[10px] uppercase tracking-wider ${styles[status] ?? 'text-fog border-hairline'}`}>
      {status}
    </span>
  );
}

interface RunSummary {
  id: string;
  agentName: string;
  status: string;
  documentTitle: string | null;
  confidence: number | null;
  totalCostUsd: number | null;
  startedAt: string;
  validations: { passed: number; failed: number; warning: number };
}

interface AlertVerdict {
  id: string;
  company_name: string;
  company_state: string;
  document_title: string;
  run_id: string;
  created_at: string;
}

/** A verdict counts as a live alert while it is fresh enough for the demo. */
const ALERT_WINDOW_MS = 30 * 60 * 1000;

export function PipelineDashboard() {
  const [status, setStatus] = useState<Status | null>(null);
  const [runs, setRuns] = useState<RunSummary[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [scanRequested, setScanRequested] = useState(false);
  const [analyzing, setAnalyzing] = useState<string | null>(null);
  const [alerts, setAlerts] = useState<AlertVerdict[]>([]);

  const poll = useCallback(async () => {
    try {
      const res = await fetch(`${API_URL}/api/pipeline/status`, { cache: 'no-store' });
      if (!res.ok) throw new Error(`API ${res.status}`);
      setStatus((await res.json()) as Status);
      setError(null);
      const runsRes = await fetch(`${API_URL}/api/runs?limit=3`, { cache: 'no-store' });
      if (runsRes.ok) setRuns(((await runsRes.json()) as { runs: RunSummary[] }).runs);
      const verdictsRes = await fetch(`${API_URL}/api/verdicts`, { cache: 'no-store' });
      if (verdictsRes.ok) {
        const { verdicts } = (await verdictsRes.json()) as {
          verdicts: Array<AlertVerdict & { verdict: string }>;
        };
        setAlerts(
          verdicts.filter(
            (v) => v.verdict === 'aplica' && Date.now() - new Date(v.created_at).getTime() < ALERT_WINDOW_MS,
          ),
        );
      }
    } catch {
      setError('No se pudo contactar a la API — ¿está corriendo en :4001?');
    }
  }, []);

  const analyzeDoc = useCallback(
    async (docId: string) => {
      setAnalyzing(docId);
      try {
        await fetch(`${API_URL}/api/analyze/${docId}`, { method: 'POST' });
        await poll();
      } finally {
        setTimeout(() => setAnalyzing(null), 4000);
      }
    },
    [poll],
  );

  useEffect(() => {
    void poll();
    const interval = setInterval(() => void poll(), POLL_MS);
    return () => clearInterval(interval);
  }, [poll]);

  const triggerScan = useCallback(async () => {
    setScanRequested(true);
    try {
      const res = await fetch(`${API_URL}/api/pipeline/scan`, { method: 'POST' });
      if (!res.ok) throw new Error(`API ${res.status}`);
      await poll();
    } catch {
      setError('No se pudo encolar el scan.');
    } finally {
      setTimeout(() => setScanRequested(false), 4000);
    }
  }, [poll]);

  const working = (status?.jobs.active ?? 0) > 0 || (status?.jobs.queued ?? 0) > 0;

  return (
    <div className="space-y-8">
      {error && (
        <div className="rise rounded-lg border border-alarm/50 bg-alarm/10 px-4 py-3 text-sm text-alarm">▲ {error}</div>
      )}

      {/* Live regulatory alerts: fresh 'aplica' verdicts */}
      {alerts.map((alert) => (
        <a
          key={alert.id}
          href={`/runs/${alert.run_id}`}
          className="rise flex items-center gap-3 rounded-lg border border-alarm/50 bg-alarm/10 px-4 py-3 text-sm transition-colors hover:bg-alarm/15"
        >
          <span className="blink text-alarm">⚠</span>
          <span className="min-w-0 flex-1">
            <strong className="text-alarm">Cambio regulatorio detectado</strong>
            <span className="text-ink">
              {' '}— aplica a {alert.company_name} ({alert.company_state})
            </span>
            <span className="block truncate text-xs text-fog" title={alert.document_title}>
              {alert.document_title}
            </span>
          </span>
          <span className="shrink-0 text-[11px] text-alarm/80">ver análisis →</span>
        </a>
      ))}

      {/* Control strip */}
      <div className="rise flex flex-wrap items-center justify-between gap-4 rounded-lg border border-hairline bg-panel-2 px-5 py-4">
        <div className="flex items-center gap-6 text-[11px] uppercase tracking-widest text-fog">
          <span>
            cola{' '}
            <strong className="ml-1 text-ink">{status?.jobs.queued ?? '—'}</strong>
          </span>
          <span>
            activos{' '}
            <strong className={`ml-1 ${working ? 'text-accent' : 'text-ink'}`}>
              {status?.jobs.active ?? '—'}
            </strong>
          </span>
          <span>
            fallidos{' '}
            <strong className={`ml-1 ${status?.jobs.failed ? 'text-alarm' : 'text-ink'}`}>
              {status?.jobs.failed ?? '—'}
            </strong>
          </span>
        </div>
        <div className="flex items-center gap-4">
          <button
            onClick={() => void triggerScan()}
            disabled={scanRequested || working}
            className="group relative cursor-pointer rounded-md border border-accent-dim bg-accent/10 px-6 py-2.5 font-(family-name:--font-display) text-sm font-semibold uppercase tracking-[0.2em] text-accent transition-all hover:bg-accent/20 disabled:cursor-wait disabled:opacity-50"
          >
            {working || scanRequested ? (
              <span className="blink">escaneando…</span>
            ) : (
              <>▶ ejecutar scan</>
            )}
          </button>
        </div>
      </div>

      {/* Pipeline stages */}
      <div className="grid gap-px md:grid-cols-[1fr_2rem_1fr_2rem_1fr] md:items-stretch">
        <StageCard
          index="01"
          title="Crawl"
          caption="El crawler lee el índice diario del DOF y descubre las notas publicadas."
          active={working}
        >
          <Counter value={status?.counters.documents ?? 0} label="documentos descubiertos" />
          <div className="mt-4 space-y-1.5">
            {(status?.sources ?? []).map((source) => (
              <div key={source.code} className="text-[11px]">
                <div className="flex items-center gap-2">
                  <span
                    className={`inline-block h-2 w-2 rounded-full ${
                      source.status === 'error' ? 'bg-alarm' : source.status === 'ok' ? 'bg-phosphor' : 'bg-fog-dim'
                    } ${source.status === 'scanning' ? 'blink bg-amber' : ''}`}
                  />
                  <span className="uppercase tracking-wider text-fog">
                    {source.code} · {source.status}
                  </span>
                  <span className="text-fog-dim">
                    {source.lastScanAt ? new Date(source.lastScanAt).toLocaleTimeString('es-MX') : 'sin scan'}
                  </span>
                </div>
                {source.lastError && <p className="ml-4 truncate text-alarm">{source.lastError}</p>}
              </div>
            ))}
          </div>
        </StageCard>

        <div className={`hidden self-center md:block ${working ? 'flow-line' : 'flow-line-idle'} h-0.5`} />

        <StageCard
          index="02"
          title="Archivo"
          caption="Cada documento se preserva como snapshot inmutable, identificado por su hash SHA-256."
          active={working}
        >
          <div className="flex gap-8">
            <Counter value={status?.counters.archived ?? 0} label="archivados" />
            <Counter value={status?.counters.versions ?? 0} label="versiones" />
          </div>
        </StageCard>

        <div className={`hidden self-center md:block ${working ? 'flow-line' : 'flow-line-idle'} h-0.5`} />

        <StageCard
          index="03"
          title="RAG"
          caption="El texto se fragmenta y embebe en pgvector — búsqueda semántica 100% local."
          active={working}
        >
          <div className="flex gap-8">
            <Counter value={status?.counters.chunks ?? 0} label="chunks" />
            <Counter value={status?.counters.embeddedChunks ?? 0} label="con embedding" />
          </div>
        </StageCard>
      </div>

      {/* Recent documents */}
      <section className="rise rounded-lg border border-hairline bg-panel shadow-sm">
        <h2 className="border-b border-hairline px-5 py-3 font-(family-name:--font-display) text-sm font-semibold uppercase tracking-[0.2em] text-fog">
          <span className="mr-2 text-fog-dim">→</span>documentos recientes
        </h2>
        {status === null || status.recentDocuments.length === 0 ? (
          <p className="px-5 py-8 text-center text-sm text-fog-dim">
            {status === null ? 'cargando…' : 'sin documentos aún — ejecuta un scan'}
          </p>
        ) : (
          <ul className="divide-y divide-hairline">
            {status.recentDocuments.map((doc) => (
              <li key={doc.id} className="flex items-center gap-4 px-5 py-3 text-sm">
                <span className="shrink-0 font-mono text-[11px] text-fog-dim">{doc.externalId}</span>
                <span className="min-w-0 flex-1 truncate text-ink" title={doc.title}>
                  {doc.title}
                </span>
                <span className="hidden shrink-0 text-[11px] text-fog-dim sm:inline">
                  {doc.publishedAt ?? ''}
                </span>
                <StatusBadge status={doc.status} />
                <button
                  onClick={() => void analyzeDoc(doc.id)}
                  disabled={analyzing !== null || doc.status !== 'embedded'}
                  className="shrink-0 cursor-pointer rounded border border-accent-dim px-2 py-0.5 text-[10px] uppercase tracking-wider text-accent transition-colors hover:bg-accent/10 disabled:cursor-default disabled:opacity-40"
                >
                  {analyzing === doc.id ? <span className="blink">analizando…</span> : '▶ analizar'}
                </button>
              </li>
            ))}
          </ul>
        )}
      </section>

      {/* Recent runs */}
      <section className="rise rounded-lg border border-hairline bg-panel shadow-sm">
        <h2 className="flex items-center justify-between border-b border-hairline px-5 py-3 font-(family-name:--font-display) text-sm font-semibold uppercase tracking-[0.2em] text-fog">
          <span>
            <span className="mr-2 text-fog-dim">⊙</span>corridas recientes
          </span>
          <a href="/runs" className="text-[10px] normal-case tracking-normal text-accent/70 hover:text-accent">
            ver todas →
          </a>
        </h2>
        {runs.length === 0 ? (
          <p className="px-5 py-6 text-center text-sm text-fog-dim">sin corridas aún — analiza un documento</p>
        ) : (
          <ul className="divide-y divide-hairline">
            {runs.map((run) => (
              <li key={run.id}>
                <a href={`/runs/${run.id}`} className="flex items-center gap-4 px-5 py-3 text-sm hover:bg-panel-2">
                  <span className={run.status === 'completed' ? 'text-phosphor' : run.status === 'failed' ? 'text-alarm' : 'blink text-amber'}>
                    {run.status === 'completed' ? '✔' : run.status === 'failed' ? '✖' : '…'}
                  </span>
                  <span className="min-w-0 flex-1 truncate text-ink">{run.documentTitle ?? run.agentName}</span>
                  <span className="shrink-0 text-[11px] text-fog-dim">
                    <span className="text-phosphor">✔{run.validations.passed}</span>
                    {run.validations.warning > 0 && <span className="text-amber"> ⚠{run.validations.warning}</span>}
                    {run.validations.failed > 0 && <span className="text-alarm"> ✖{run.validations.failed}</span>}
                  </span>
                  {run.confidence != null && (
                    <span className="shrink-0 text-[11px] text-fog-dim">conf {run.confidence}</span>
                  )}
                  <span className="shrink-0 text-[11px] text-fog-dim">
                    {new Date(run.startedAt).toLocaleTimeString('es-MX')}
                  </span>
                </a>
              </li>
            ))}
          </ul>
        )}
      </section>

      <footer className="pb-6 text-center text-[10px] uppercase tracking-[0.3em] text-fog-dim">
        actualización cada 5s · postgres + pgvector · evidencia local inmutable
      </footer>
    </div>
  );
}
