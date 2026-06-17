'use client';

import { useEffect, useState } from 'react';

const API_URL = process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:4001';

interface ModelRow {
  provider: string;
  model: string;
  calls: number;
  errors: number;
  promptTokens: number;
  completionTokens: number;
  costUsd: number;
  avgLatencyMs: number;
  p95LatencyMs: number;
}

interface RoleRow extends Omit<ModelRow, 'provider' | 'model'> {
  role: string;
}

interface Analytics {
  byModel: ModelRow[];
  byRole: RoleRow[];
  totals: { calls: number; errors: number; tokens: number; costUsd: number; errorRate: number };
  costPerAnalyzedDoc: number;
  analyzedDocs: number;
  recentErrors: Array<{ provider: string; model: string; error: string; created_at: string }>;
}

export default function LlmPage() {
  const [data, setData] = useState<Analytics | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    fetch(`${API_URL}/api/llm/analytics`, { cache: 'no-store' })
      .then((res) => res.json())
      .then((d) => setData(d as Analytics))
      .catch(() => setError('No se pudo contactar a la API'));
  }, []);

  return (
    <main className="mx-auto max-w-6xl px-6 py-10">
      <header className="rise mb-8 border-b border-hairline pb-5">
        <p className="mb-1 text-[11px] uppercase tracking-[0.35em] text-fog-dim">
          el argumento multi-proveedor
        </p>
        <h1 className="font-(family-name:--font-display) text-3xl font-bold text-ink">
          Analítica de modelos
        </h1>
      </header>

      {error && <div className="rounded-lg border border-alarm/50 bg-alarm/10 px-4 py-3 text-sm text-alarm">▲ {error}</div>}
      {!data && !error && <p className="text-sm text-fog-dim">cargando…</p>}

      {data && (
        <div className="space-y-8">
          <div className="rise grid gap-3 sm:grid-cols-4">
            <Stat label="llamadas" value={String(data.totals.calls)} />
            <Stat label="tokens" value={data.totals.tokens.toLocaleString('es-MX')} />
            <Stat label="costo total" value={`$${data.totals.costUsd.toFixed(4)}`} />
            <Stat
              label="costo / documento analizado"
              value={`$${data.costPerAnalyzedDoc.toFixed(4)}`}
              hint={`${data.analyzedDocs} corridas completadas`}
            />
          </div>

          <Table
            title="por proveedor y modelo"
            head={['proveedor', 'modelo', 'llamadas', 'errores', 'tok in', 'tok out', 'lat avg', 'lat p95', 'costo USD']}
            rows={data.byModel.map((r) => [
              r.provider,
              r.model,
              String(r.calls),
              r.errors > 0 ? String(r.errors) : '—',
              r.promptTokens.toLocaleString('es-MX'),
              r.completionTokens.toLocaleString('es-MX'),
              `${r.avgLatencyMs}ms`,
              `${r.p95LatencyMs}ms`,
              `$${r.costUsd.toFixed(4)}`,
            ])}
          />

          <Table
            title="por rol del harness"
            head={['rol', 'llamadas', 'errores', 'tok in', 'tok out', 'lat avg', 'lat p95', 'costo USD']}
            rows={data.byRole.map((r) => [
              r.role,
              String(r.calls),
              r.errors > 0 ? String(r.errors) : '—',
              r.promptTokens.toLocaleString('es-MX'),
              r.completionTokens.toLocaleString('es-MX'),
              `${r.avgLatencyMs}ms`,
              `${r.p95LatencyMs}ms`,
              `$${r.costUsd.toFixed(4)}`,
            ])}
          />

          <section className="rise rounded-lg border border-hairline bg-panel shadow-sm">
            <h2 className="border-b border-hairline px-5 py-3 font-(family-name:--font-display) text-sm font-semibold uppercase tracking-[0.2em] text-fog">
              <span className="mr-2 text-fog-dim">▲</span>errores recientes
              <span className="ml-3 text-[10px] normal-case tracking-normal text-fog-dim">
                tasa de error {(data.totals.errorRate * 100).toFixed(1)}%
              </span>
            </h2>
            {data.recentErrors.length === 0 ? (
              <p className="px-5 py-6 text-center text-sm text-fog-dim">sin errores registrados</p>
            ) : (
              <ul className="divide-y divide-hairline">
                {data.recentErrors.map((e, i) => (
                  <li key={i} className="px-5 py-2 text-xs text-alarm">
                    <span className="text-fog-dim">
                      {e.provider}:{e.model} ·{' '}
                    </span>
                    {e.error}
                  </li>
                ))}
              </ul>
            )}
          </section>
        </div>
      )}
    </main>
  );
}

function Stat({ label, value, hint }: { label: string; value: string; hint?: string }) {
  return (
    <div className="rounded-lg border border-hairline bg-panel p-5 shadow-sm">
      <div className="font-(family-name:--font-display) text-3xl font-bold tabular-nums text-ink">{value}</div>
      <div className="mt-1 text-[10px] uppercase tracking-[0.25em] text-fog-dim">{label}</div>
      {hint && <div className="mt-0.5 text-[10px] text-fog-dim">{hint}</div>}
    </div>
  );
}

function Table({ title, head, rows }: { title: string; head: string[]; rows: string[][] }) {
  return (
    <section className="rise rounded-lg border border-hairline bg-panel shadow-sm">
      <h2 className="border-b border-hairline px-5 py-3 font-(family-name:--font-display) text-sm font-semibold uppercase tracking-[0.2em] text-fog">
        <span className="mr-2 text-fog-dim">▤</span>
        {title}
      </h2>
      <div className="overflow-x-auto">
        <table className="w-full text-xs">
          <thead>
            <tr className="border-b border-hairline text-left text-[10px] uppercase tracking-wider text-fog-dim">
              {head.map((h) => (
                <th key={h} className="px-4 py-2 font-normal">
                  {h}
                </th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y divide-hairline/60">
            {rows.length === 0 && (
              <tr>
                <td colSpan={head.length} className="px-4 py-6 text-center text-fog-dim">
                  sin datos aún
                </td>
              </tr>
            )}
            {rows.map((row, i) => (
              <tr key={i} className="text-fog hover:bg-panel-2">
                {row.map((cell, j) => (
                  <td key={j} className={`px-4 py-2 tabular-nums ${j < 2 ? 'font-mono text-ink' : ''}`}>
                    {cell}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}
