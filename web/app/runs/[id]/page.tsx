'use client';

import { use, useEffect, useState } from 'react';

const API_URL = process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:4001';

interface Validation {
  validator: string;
  status: string;
  score: number | null;
  details: unknown;
}

interface Step {
  id: string;
  seq: number;
  type: string;
  name: string;
  payload: unknown;
  durationMs: number | null;
  validations: Validation[];
}

interface LlmCall {
  id: string;
  purpose: string | null;
  role: string | null;
  provider: string;
  model: string;
  promptTokens: number;
  completionTokens: number;
  latencyMs: number;
  costUsd: number;
  ok: boolean;
  error: string | null;
  messages: { system?: string; messages?: Array<{ role: string; content: string }> } | null;
  responseText: string | null;
}

interface RunNode {
  id: string;
  agentName: string;
  goal: string;
  status: string;
  confidence: number | null;
  totalCostUsd: number | null;
  error: string | null;
  steps: Step[];
  llmCalls: LlmCall[];
  children: RunNode[];
}

interface RunDetail {
  run: RunNode;
  document: { id: string; title: string; externalId: string } | null;
  sourceText: string | null;
}

const BADGE: Record<string, { icon: string; cls: string }> = {
  passed: { icon: '✔', cls: 'text-phosphor border-phosphor-dim' },
  failed: { icon: '✖', cls: 'text-alarm border-alarm/50' },
  warning: { icon: '⚠', cls: 'text-amber border-amber/50' },
};

export default function RunDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const [data, setData] = useState<RunDetail | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    fetch(`${API_URL}/api/runs/${id}`, { cache: 'no-store' })
      .then(async (res) => {
        if (!res.ok) throw new Error(`API ${res.status}`);
        setData((await res.json()) as RunDetail);
      })
      .catch(() => setError('No se pudo cargar la corrida'));
  }, [id]);

  if (error) {
    return (
      <main className="mx-auto max-w-6xl px-6 py-10">
        <div className="rounded-lg border border-alarm/50 bg-alarm/10 px-4 py-3 text-sm text-alarm">▲ {error}</div>
      </main>
    );
  }
  if (!data) {
    return <main className="mx-auto max-w-6xl px-6 py-10 text-sm text-fog-dim">cargando…</main>;
  }

  const quotes = collectQuotes(data.run);

  return (
    <main className="mx-auto max-w-6xl px-6 py-10">
      <header className="rise mb-8 border-b border-hairline pb-5">
        <p className="mb-1 text-[11px] uppercase tracking-[0.35em] text-fog-dim">
          replay de corrida · <span className="font-mono">{data.run.id.slice(0, 8)}</span>
        </p>
        <h1 className="font-(family-name:--font-display) text-2xl font-bold text-ink">
          {data.document?.title ?? data.run.goal}
        </h1>
        <div className="mt-2 flex flex-wrap gap-4 text-[11px] uppercase tracking-wider text-fog">
          <span className={data.run.status === 'completed' ? 'text-phosphor' : 'text-alarm'}>
            {data.run.status}
          </span>
          {data.run.confidence != null && <span>confianza final {data.run.confidence}</span>}
          <span>costo total ${sumCost(data.run).toFixed(4)} USD</span>
        </div>
      </header>

      <RunNodeView node={data.run} depth={0} />

      {data.sourceText && (
        <section className="rise mt-10 rounded-lg border border-hairline bg-panel shadow-sm">
          <h2 className="border-b border-hairline px-5 py-3 font-(family-name:--font-display) text-sm font-semibold uppercase tracking-[0.2em] text-fog">
            <span className="mr-2 text-fog-dim">▣</span>texto fuente archivado
            <span className="ml-3 text-[10px] normal-case tracking-normal text-fog-dim">
              {quotes.length} cita(s) verificadas resaltadas
            </span>
          </h2>
          <div className="max-h-[420px] overflow-y-auto whitespace-pre-wrap px-5 py-4 text-xs leading-relaxed text-fog">
            <Highlighted text={data.sourceText} quotes={quotes} />
          </div>
        </section>
      )}
    </main>
  );
}

function RunNodeView({ node, depth }: { node: RunNode; depth: number }) {
  const statusColor =
    node.status === 'completed' ? 'border-phosphor-dim' : node.status === 'failed' ? 'border-alarm/60' : 'border-amber/50';
  return (
    <div className={`rise ${depth > 0 ? 'ml-5 border-l border-hairline pl-5' : ''} mt-4`}>
      <div className={`rounded-lg border ${statusColor} bg-panel shadow-sm`}>
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-hairline px-4 py-2.5">
          <p className="font-(family-name:--font-display) text-sm font-semibold uppercase tracking-wider text-ink">
            <span className={node.status === 'completed' ? 'text-phosphor' : node.status === 'failed' ? 'text-alarm' : 'text-amber'}>
              {node.status === 'completed' ? '✔' : node.status === 'failed' ? '✖' : '…'}
            </span>{' '}
            {node.agentName}
            <span className="ml-2 font-mono text-[10px] font-normal text-fog-dim">{node.id.slice(0, 8)}</span>
          </p>
          <p className="text-[10px] text-fog-dim">
            {node.llmCalls.length} llamadas LLM · ${(node.totalCostUsd ?? 0).toFixed(4)}
          </p>
        </div>
        {node.error && <p className="border-b border-hairline px-4 py-2 text-xs text-alarm">{node.error.slice(0, 240)}</p>}

        <ol className="divide-y divide-hairline/60">
          {node.steps.map((step) => (
            <StepRow key={step.id} step={step} />
          ))}
        </ol>

        {node.llmCalls.length > 0 && (
          <details className="border-t border-hairline">
            <summary className="cursor-pointer px-4 py-2 text-[11px] uppercase tracking-widest text-fog-dim hover:text-accent">
              interacciones LLM ({node.llmCalls.length})
            </summary>
            <div className="space-y-2 px-4 pb-3">
              {node.llmCalls.map((call) => (
                <LlmCallView key={call.id} call={call} />
              ))}
            </div>
          </details>
        )}
      </div>
      {node.children.map((child) => (
        <RunNodeView key={child.id} node={child} depth={depth + 1} />
      ))}
    </div>
  );
}

function StepRow({ step }: { step: Step }) {
  const hasDetail = step.validations.length > 0 || step.type === 'validation' || step.type === 'plan' || step.type === 'verdict';
  const summary = (
    <div className="flex items-center gap-3 px-4 py-1.5 text-xs">
      <span className="w-6 shrink-0 text-right text-[10px] text-fog-dim">{String(step.seq).padStart(2, '0')}</span>
      <span className="w-20 shrink-0 text-[10px] uppercase tracking-wider text-fog-dim">{step.type}</span>
      <span className="min-w-0 flex-1 truncate text-fog">{step.name}</span>
      {step.durationMs != null && <span className="shrink-0 text-[10px] text-fog-dim">{step.durationMs}ms</span>}
      <span className="flex shrink-0 gap-1">
        {step.validations.map((v, i) => {
          const badge = BADGE[v.status] ?? BADGE.warning;
          return (
            <span key={i} className={`rounded border px-1 text-[9px] ${badge.cls}`} title={v.validator}>
              {badge.icon} {v.validator}
            </span>
          );
        })}
      </span>
    </div>
  );

  if (!hasDetail) return <li>{summary}</li>;
  return (
    <li>
      <details>
        <summary className="cursor-pointer list-none hover:bg-panel-2 [&::-webkit-details-marker]:hidden">{summary}</summary>
        <pre className="mx-4 mb-2 max-h-56 overflow-auto rounded border border-hairline bg-panel-2 p-3 text-[10px] leading-relaxed text-fog">
          {JSON.stringify(step.type === 'validation' ? step.payload : { payload: step.payload, validations: step.validations }, null, 2)}
        </pre>
      </details>
    </li>
  );
}

function LlmCallView({ call }: { call: LlmCall }) {
  return (
    <details className="rounded border border-hairline bg-panel-2">
      <summary className="flex cursor-pointer flex-wrap items-center gap-3 px-3 py-2 text-[11px]">
        <span className={call.ok ? 'text-phosphor' : 'text-alarm'}>{call.ok ? '✔' : '✖'}</span>
        <span className="text-ink">{call.purpose ?? call.role}</span>
        <span className="font-mono text-fog-dim">
          {call.provider}:{call.model}
        </span>
        <span className="text-fog-dim">
          {call.promptTokens}→{call.completionTokens} tok · {call.latencyMs}ms · ${call.costUsd.toFixed(5)}
        </span>
      </summary>
      <div className="space-y-2 border-t border-hairline p-3">
        {call.messages?.system && (
          <div>
            <p className="mb-1 text-[10px] uppercase tracking-widest text-fog-dim">system</p>
            <pre className="max-h-40 overflow-auto whitespace-pre-wrap border border-hairline p-2 text-[10px] text-fog">{call.messages.system}</pre>
          </div>
        )}
        {call.messages?.messages?.map((m, i) => (
          <div key={i}>
            <p className="mb-1 text-[10px] uppercase tracking-widest text-fog-dim">{m.role}</p>
            <pre className="max-h-40 overflow-auto whitespace-pre-wrap border border-hairline p-2 text-[10px] text-fog">{m.content}</pre>
          </div>
        ))}
        <div>
          <p className="mb-1 text-[10px] uppercase tracking-widest text-fog-dim">respuesta</p>
          <pre className="max-h-40 overflow-auto whitespace-pre-wrap rounded border border-hairline bg-panel p-2 text-[10px] text-ink">
            {call.responseText ?? call.error ?? '—'}
          </pre>
        </div>
      </div>
    </details>
  );
}

// ---------- citation evidence ----------

function collectQuotes(node: RunNode): string[] {
  const quotes: string[] = [];
  for (const v of node.steps.flatMap((s) => s.validations)) {
    if (v.validator !== 'citation-grounding') continue;
    const matches = (v.details as { matches?: Array<{ quote: string }> })?.matches ?? [];
    quotes.push(...matches.map((m) => m.quote));
  }
  for (const child of node.children) quotes.push(...collectQuotes(child));
  return [...new Set(quotes)];
}

function Highlighted({ text, quotes }: { text: string; quotes: string[] }) {
  const ranges: Array<[number, number]> = [];
  for (const quote of quotes) {
    const pattern = quote
      .trim()
      .split(/\s+/)
      .map((token) => token.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'))
      .join('\\s+');
    try {
      const match = new RegExp(pattern).exec(text);
      if (match) ranges.push([match.index, match.index + match[0].length]);
    } catch {
      // skip malformed patterns
    }
  }
  ranges.sort((a, b) => a[0] - b[0]);
  const merged: Array<[number, number]> = [];
  for (const range of ranges) {
    const last = merged[merged.length - 1];
    if (last && range[0] <= last[1]) last[1] = Math.max(last[1], range[1]);
    else merged.push([...range] as [number, number]);
  }

  const parts: React.ReactNode[] = [];
  let cursor = 0;
  merged.forEach(([start, end], i) => {
    if (start > cursor) parts.push(text.slice(cursor, start));
    parts.push(
      <mark key={i} className="rounded-sm bg-accent/10 px-0.5 text-accent">
        {text.slice(start, end)}
      </mark>,
    );
    cursor = end;
  });
  if (cursor < text.length) parts.push(text.slice(cursor));
  return <>{parts}</>;
}

function sumCost(node: RunNode): number {
  return (node.totalCostUsd ?? 0) + node.children.reduce((acc, c) => acc + sumCost(c), 0);
}
