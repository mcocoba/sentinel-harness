'use client';

import { useCallback, useEffect, useState } from 'react';

const API_URL = process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:4001';
const POLL_MS = 4000;

interface WorkerStatus {
  worker: {
    alive: boolean;
    pid: number | null;
    startedAt: string | null;
    lastBeatAt: string | null;
    secondsSinceBeat: number | null;
  };
  queues: Array<{
    name: string;
    created: number;
    active: number;
    retry: number;
    completed: number;
    failed: number;
  }>;
  recentFailed: Array<{
    id: string;
    name: string;
    sourceCode: string | null;
    externalId: string | null;
    failedAt: string | null;
    error: string | null;
  }>;
}

export default function SistemaPage() {
  const [data, setData] = useState<WorkerStatus | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      const res = await fetch(`${API_URL}/api/worker/status`, { cache: 'no-store' });
      if (!res.ok) throw new Error();
      setData((await res.json()) as WorkerStatus);
      setError(null);
    } catch {
      setError('No se pudo contactar a la API');
    }
  }, []);

  useEffect(() => {
    void load();
    const t = setInterval(() => void load(), POLL_MS);
    return () => clearInterval(t);
  }, [load]);

  async function act(jobId: string, action: 'retry' | 'cancel') {
    setBusy(jobId);
    try {
      const res = await fetch(`${API_URL}/api/worker/jobs/${jobId}/${action}`, { method: 'POST' });
      if (!res.ok) {
        const d = await res.json().catch(() => ({}));
        setError(d.error ?? `No se pudo ${action === 'retry' ? 'reintentar' : 'cancelar'} el job`);
      } else {
        setError(null);
        await load();
      }
    } finally {
      setBusy(null);
    }
  }

  const w = data?.worker;

  return (
    <main className="mx-auto max-w-6xl px-6 py-10">
      <header className="rise mb-8 border-b border-hairline pb-5">
        <p className="mb-1 text-[11px] uppercase tracking-[0.35em] text-fog-dim">infraestructura</p>
        <h1 className="font-(family-name:--font-display) text-3xl font-bold text-ink">Worker &amp; cola</h1>
      </header>

      {error && (
        <div className="mb-4 rounded-lg border border-alarm/50 bg-alarm/10 px-3 py-3 text-sm text-alarm">▲ {error}</div>
      )}

      {/* Worker liveness */}
      <section className="rise mb-6 rounded-lg border border-hairline bg-panel p-5 shadow-sm">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-3">
            <span
              className={`inline-flex items-center gap-2 rounded-full border px-3 py-1 text-[11px] font-semibold uppercase tracking-wider ${
                w?.alive
                  ? 'border-phosphor-dim bg-phosphor/10 text-phosphor'
                  : 'border-alarm/50 bg-alarm/10 text-alarm'
              }`}
            >
              <span className={`h-2 w-2 rounded-full ${w?.alive ? 'bg-phosphor' : 'bg-alarm'}`} />
              worker {w?.alive ? 'activo' : 'detenido'}
            </span>
            {w && !w.alive && (
              <span className="text-[12px] text-fog-dim">
                Los escaneos que encoles no se procesarán hasta reiniciarlo (<code className="font-mono">pnpm worker</code>).
              </span>
            )}
          </div>
          <dl className="flex gap-6 text-[12px] text-fog">
            <div>
              <dt className="text-[10px] uppercase tracking-wider text-fog-dim">PID</dt>
              <dd className="font-mono">{w?.pid ?? '—'}</dd>
            </div>
            <div>
              <dt className="text-[10px] uppercase tracking-wider text-fog-dim">Arrancado</dt>
              <dd className="font-mono">{w?.startedAt ? new Date(w.startedAt).toLocaleString('es-MX') : '—'}</dd>
            </div>
            <div>
              <dt className="text-[10px] uppercase tracking-wider text-fog-dim">Último latido</dt>
              <dd className="font-mono">
                {w?.secondsSinceBeat != null ? `hace ${w.secondsSinceBeat}s` : '—'}
              </dd>
            </div>
          </dl>
        </div>
      </section>

      {/* Queues */}
      <section className="rise mb-6 overflow-x-auto rounded-lg border border-hairline bg-panel shadow-sm">
        <table className="w-full min-w-[640px] text-sm">
          <thead>
            <tr className="border-b border-hairline text-left text-[10px] uppercase tracking-wider text-fog-dim">
              <th className="px-3 py-3 font-medium">Cola</th>
              <th className="px-3 py-3 text-right font-medium">En espera</th>
              <th className="px-3 py-3 text-right font-medium">Activos</th>
              <th className="px-3 py-3 text-right font-medium">Reintento</th>
              <th className="px-3 py-3 text-right font-medium">Completados</th>
              <th className="px-3 py-3 text-right font-medium">Fallidos</th>
            </tr>
          </thead>
          <tbody>
            {data?.queues.map((q) => (
              <tr key={q.name} className="border-b border-hairline last:border-0 hover:bg-panel-2">
                <td className="px-3 py-3 font-mono text-[12px] text-ink">{q.name}</td>
                <td className="px-3 py-3 text-right font-mono text-fog">{q.created + q.retry}</td>
                <td className="px-3 py-3 text-right font-mono text-accent">{q.active}</td>
                <td className="px-3 py-3 text-right font-mono text-fog">{q.retry}</td>
                <td className="px-3 py-3 text-right font-mono text-phosphor">{q.completed}</td>
                <td className={`px-3 py-3 text-right font-mono ${q.failed > 0 ? 'text-alarm' : 'text-fog-dim'}`}>
                  {q.failed}
                </td>
              </tr>
            ))}
            {!data && (
              <tr>
                <td colSpan={6} className="px-3 py-4 text-sm text-fog-dim">
                  cargando…
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </section>

      {/* Failed jobs */}
      <section className="rise rounded-lg border border-hairline bg-panel shadow-sm">
        <div className="border-b border-hairline px-4 py-3 text-[11px] uppercase tracking-[0.2em] text-fog-dim">
          Jobs fallidos
        </div>
        {data && data.recentFailed.length === 0 && (
          <p className="px-4 py-4 text-sm text-fog-dim">Sin fallos recientes.</p>
        )}
        <ul>
          {data?.recentFailed.map((j) => (
            <li key={j.id} className="flex items-start justify-between gap-4 border-b border-hairline px-4 py-3 last:border-0">
              <div className="min-w-0">
                <div className="flex items-center gap-2">
                  <span className="font-mono text-[12px] text-ink">{j.name}</span>
                  {j.sourceCode && (
                    <span className="rounded border border-hairline bg-panel-2 px-1.5 py-0.5 font-mono text-[10px] text-fog">
                      {j.sourceCode}
                      {j.externalId ? `:${j.externalId}` : ''}
                    </span>
                  )}
                  <span className="text-[10px] text-fog-dim">
                    {j.failedAt ? new Date(j.failedAt).toLocaleString('es-MX') : ''}
                  </span>
                </div>
                {j.error && <p className="mt-1 truncate font-mono text-[11px] text-alarm" title={j.error}>{j.error}</p>}
              </div>
              <div className="flex shrink-0 gap-2">
                <button
                  type="button"
                  disabled={busy === j.id}
                  onClick={() => void act(j.id, 'retry')}
                  className="rounded-md border border-accent-dim bg-accent/10 px-3 py-1 text-[10px] font-semibold uppercase tracking-wider text-accent transition-colors hover:bg-accent/20 disabled:opacity-50"
                >
                  reintentar
                </button>
                <button
                  type="button"
                  disabled={busy === j.id}
                  onClick={() => void act(j.id, 'cancel')}
                  className="rounded-md border border-hairline px-3 py-1 text-[10px] font-semibold uppercase tracking-wider text-fog transition-colors hover:text-alarm disabled:opacity-50"
                >
                  cancelar
                </button>
              </div>
            </li>
          ))}
        </ul>
      </section>
    </main>
  );
}
