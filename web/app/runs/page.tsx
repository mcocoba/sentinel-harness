'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';

const API_URL = process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:4001';

interface RunRow {
  id: string;
  agentName: string;
  goal: string;
  status: string;
  confidence: number | null;
  totalCostUsd: number | null;
  documentTitle: string | null;
  startedAt: string;
  finishedAt: string | null;
  validations: { passed: number; failed: number; warning: number };
}

export default function RunsPage() {
  const [runs, setRuns] = useState<RunRow[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    fetch(`${API_URL}/api/runs`, { cache: 'no-store' })
      .then((res) => res.json())
      .then((data) => setRuns(data.runs as RunRow[]))
      .catch(() => setError('No se pudo contactar a la API'));
  }, []);

  return (
    <main className="mx-auto max-w-6xl px-6 py-10">
      <header className="rise mb-8 border-b border-hairline pb-5">
        <p className="mb-1 text-[11px] uppercase tracking-[0.35em] text-fog-dim">el cerebro abierto</p>
        <h1 className="font-(family-name:--font-display) text-3xl font-bold text-ink">
          Explorador de corridas
        </h1>
      </header>

      {error && <div className="rounded-lg border border-alarm/50 bg-alarm/10 px-4 py-3 text-sm text-alarm">▲ {error}</div>}
      {runs === null && !error && <p className="text-sm text-fog-dim">cargando…</p>}
      {runs?.length === 0 && <p className="text-sm text-fog-dim">Sin corridas aún — analiza un documento desde el pipeline.</p>}

      <ul className="space-y-3">
        {runs?.map((run, i) => (
          <li key={run.id} className="rise" style={{ animationDelay: `${i * 40}ms` }}>
            <Link
              href={`/runs/${run.id}`}
              className="block rounded-lg border border-hairline bg-panel p-4 shadow-sm transition-colors hover:border-accent-dim"
            >
              <div className="flex items-center justify-between gap-4">
                <div className="flex items-center gap-3">
                  <span
                    className={`text-lg ${
                      run.status === 'completed' ? 'text-phosphor' : run.status === 'failed' ? 'text-alarm' : 'text-amber'
                    }`}
                  >
                    {run.status === 'completed' ? '✔' : run.status === 'failed' ? '✖' : '…'}
                  </span>
                  <div>
                    <p className="font-(family-name:--font-display) text-sm font-semibold uppercase tracking-wider text-ink">
                      {run.agentName}
                      <span className="ml-2 font-mono text-[10px] text-fog-dim">{run.id.slice(0, 8)}</span>
                    </p>
                    <p className="mt-0.5 max-w-2xl truncate text-xs text-fog">
                      {run.documentTitle ?? run.goal}
                    </p>
                  </div>
                </div>
                <div className="flex shrink-0 items-center gap-4 text-[11px] text-fog-dim">
                  <span>
                    <span className="text-phosphor">✔{run.validations.passed}</span>{' '}
                    {run.validations.warning > 0 && <span className="text-amber">⚠{run.validations.warning} </span>}
                    {run.validations.failed > 0 && <span className="text-alarm">✖{run.validations.failed}</span>}
                  </span>
                  {run.confidence != null && <span>conf {run.confidence}</span>}
                  {run.totalCostUsd != null && <span>${run.totalCostUsd.toFixed(4)}</span>}
                  <span>{new Date(run.startedAt).toLocaleString('es-MX')}</span>
                </div>
              </div>
            </Link>
          </li>
        ))}
      </ul>
    </main>
  );
}
