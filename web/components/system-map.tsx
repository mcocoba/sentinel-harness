'use client';

import { useCallback, useEffect, useState } from 'react';

const API_URL = process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:4001';
const POLL_MS = 2000;

// viewBox dimensions — a tall canvas for a top→down layered diagram.
const VIEW_W = 880;
const VIEW_H = 720;

type QueueName = 'daily-scan' | 'ingest-document' | 'analyze-document';

interface ActivitySnapshot {
  now: string;
  windowSec: number;
  jobs: Record<QueueName, { queued: number; active: number; failed: number }>;
  sources: Array<{ code: string; status: string; lastScanAt: string | null }>;
  runningAgents: Array<{ runId: string; agentName: string; startedAt: string }>;
  recent: {
    docsDiscovered: number;
    chunksWritten: number;
    llmGenerate: number;
    llmEmbed: number;
    toolCalls: number;
    verdicts: number;
    lastToolName: string | null;
    lastLlmModel: string | null;
  };
  totals: { documents: number; chunks: number; verdicts: number };
}

// ---------- topology (viewBox 0 0 880 720) ----------
// Layout principle: a layered system-design diagram. Data flows top→down
// through labelled zones — Fuentes (ingestion) → Procesamiento (the Worker,
// heart of the pipeline) → Inteligencia (Agentes + LLM) and Datos (Postgres)
// side by side → Salida (Veredictos). Arrows carry the direction of flow.

interface ZoneDef {
  label: string;
  x: number;
  y: number;
  w: number;
  h: number;
}

// container bands, drawn behind everything
const ZONES: ZoneDef[] = [
  { label: 'Fuentes', x: 40, y: 46, w: 800, h: 104 },
  { label: 'Procesamiento', x: 320, y: 176, w: 240, h: 124 },
  { label: 'Inteligencia', x: 40, y: 350, w: 500, h: 235 },
  { label: 'Datos', x: 560, y: 350, w: 280, h: 150 },
  { label: 'Salida', x: 100, y: 618, w: 320, h: 84 },
];

interface NodeDef {
  id: string;
  label: string;
  sub: string;
  x: number; // center
  y: number;
  w: number;
  h: number;
}

const NODES: NodeDef[] = [
  // Fuentes — ingestion pipeline, left→right inside its band. The sources
  // themselves are not a static node: they are rendered as one chip per live
  // source (dof, sat, demo, …) from the snapshot — see SOURCE_GRID below.
  { id: 'crawler', label: 'Crawler', sub: 'playwright', x: 420, y: 104, w: 160, h: 46 },
  { id: 'queue', label: 'Cola', sub: 'pg-boss', x: 680, y: 104, w: 140, h: 46 },
  // Procesamiento — the worker is the heart of the pipeline
  { id: 'worker', label: 'Worker', sub: 'pipeline', x: 440, y: 252, w: 170, h: 54 },
  // Inteligencia — provider-agnostic LLM (OpenAI hoy, LM Studio próximamente)
  { id: 'llm', label: 'LLM', sub: 'chat + embeddings', x: 445, y: 466, w: 150, h: 52 },
  // Datos
  { id: 'postgres', label: 'Postgres', sub: 'pgvector', x: 700, y: 448, w: 170, h: 56 },
  // Salida
  { id: 'verdicts', label: 'Veredictos', sub: 'por empresa', x: 260, y: 662, w: 190, h: 50 },
];

const AGENT_CHIPS = ['orchestrator', 'classifier', 'risk-analyst', 'applicability-matcher', 'judge'];
const AGENTS_BOX = { x: 64, y: 388, w: 270, h: 176 };

// Fuentes — source chips laid out as a 2-column grid inside the Fuentes band.
// One chip is drawn per live source from the snapshot, so the map reflects
// every enabled source (DOF, SAT, demo, …), not just one. Chip ids are
// `source:<code>` so they don't collide with pipeline node ids.
const SOURCE_CHIP = { w: 78, h: 26 };
const SOURCE_GRID = { x: 64, y: 78, colGap: 96, rowGap: 30 };

interface EdgeDef {
  id: string;
  d: string;
  labelAt?: { x: number; y: number };
}

const EDGES: EdgeDef[] = [
  // Fuentes: left→right pipeline
  { id: 'e-dof-crawler', d: 'M 245 104 H 340' },
  { id: 'e-crawler-queue', d: 'M 500 104 H 610' },
  // Fuentes → Procesamiento
  { id: 'e-queue-worker', d: 'M 680 132 C 668 182, 560 208, 495 226' },
  // Procesamiento → Inteligencia
  { id: 'e-worker-agents', d: 'M 400 279 C 320 322, 232 360, 199 388' },
  { id: 'e-worker-llm', d: 'M 445 279 C 446 340, 445 400, 445 440' },
  // Procesamiento → Datos
  { id: 'e-worker-postgres', d: 'M 500 279 C 600 318, 660 372, 688 420' },
  // within layer 3: shared services
  { id: 'e-llm-postgres', d: 'M 520 460 H 615' },
  { id: 'e-agents-llm', d: 'M 334 466 H 370' },
  { id: 'e-agents-postgres', d: 'M 334 520 C 480 562, 620 530, 700 480', labelAt: { x: 520, y: 556 } },
  // Inteligencia → Salida
  { id: 'e-agents-verdicts', d: 'M 199 564 C 199 600, 232 622, 260 637' },
];

/** Which edges light up, given a snapshot. */
function deriveActiveEdges(snap: ActivitySnapshot): Set<string> {
  const active = new Set<string>();
  const scanning =
    snap.sources.some((s) => s.status === 'scanning') ||
    snap.jobs['daily-scan'].active > 0 ||
    snap.jobs['daily-scan'].queued > 0;
  const anyQueueBusy = (Object.keys(snap.jobs) as QueueName[]).some(
    (q) => snap.jobs[q].active > 0 || snap.jobs[q].queued > 0,
  );

  if (scanning) active.add('e-dof-crawler');
  if (scanning || snap.recent.docsDiscovered > 0) active.add('e-crawler-queue');
  if (anyQueueBusy) active.add('e-queue-worker');
  if (snap.jobs['ingest-document'].active > 0 || snap.recent.chunksWritten > 0) active.add('e-worker-postgres');
  if (snap.recent.llmEmbed > 0) active.add('e-worker-llm');
  if (snap.recent.chunksWritten > 0) active.add('e-llm-postgres');
  if (snap.runningAgents.length > 0 || snap.jobs['analyze-document'].active > 0) active.add('e-worker-agents');
  if (snap.recent.llmGenerate > 0) active.add('e-agents-llm');
  if (snap.recent.toolCalls > 0) active.add('e-agents-postgres');
  if (snap.recent.verdicts > 0) active.add('e-agents-verdicts');
  return active;
}

const EDGE_NODES: Record<string, [string, string]> = {
  'e-dof-crawler': ['dof', 'crawler'],
  'e-crawler-queue': ['crawler', 'queue'],
  'e-queue-worker': ['queue', 'worker'],
  'e-worker-postgres': ['worker', 'postgres'],
  'e-worker-llm': ['worker', 'llm'],
  'e-llm-postgres': ['llm', 'postgres'],
  'e-worker-agents': ['worker', 'agents'],
  'e-agents-llm': ['agents', 'llm'],
  'e-agents-postgres': ['agents', 'postgres'],
  'e-agents-verdicts': ['agents', 'verdicts'],
};

function nodeTooltip(snap: ActivitySnapshot, nodeId: string): string[] {
  const w = `(${snap.windowSec}s)`;
  switch (nodeId) {
    case 'fuentes':
      return snap.sources.length === 0
        ? ['sin fuentes configuradas']
        : snap.sources.map(
            (s) =>
              `${s.code}: ${s.status}${s.lastScanAt ? ` · último scan ${new Date(s.lastScanAt).toLocaleTimeString('es-MX')}` : ''}`,
          );
    case 'crawler': {
      const scanning = snap.sources.some((s) => s.status === 'scanning') || snap.jobs['daily-scan'].active > 0;
      return [scanning ? 'escaneando fuentes…' : 'inactivo', `${snap.recent.docsDiscovered} docs descubiertos ${w}`];
    }
    case 'queue': {
      const lines = (Object.keys(snap.jobs) as QueueName[]).map(
        (q) => `${q}: ${snap.jobs[q].queued} en cola · ${snap.jobs[q].active} activos`,
      );
      const failed = (Object.keys(snap.jobs) as QueueName[]).reduce((acc, q) => acc + snap.jobs[q].failed, 0);
      if (failed > 0) lines.push(`${failed} fallidos`);
      return lines;
    }
    case 'worker':
      return [
        `ingesta: ${snap.jobs['ingest-document'].active} activa(s)`,
        `análisis: ${snap.jobs['analyze-document'].active} activo(s)`,
      ];
    case 'llm':
      return [
        snap.recent.lastLlmModel ? `último modelo: ${snap.recent.lastLlmModel}` : 'sin llamadas recientes',
        `gen ${snap.recent.llmGenerate} · embed ${snap.recent.llmEmbed} ${w}`,
      ];
    case 'postgres':
      return [
        `${snap.totals.documents} documentos · ${snap.totals.chunks} chunks`,
        `+${snap.recent.chunksWritten} chunks ${w}`,
      ];
    case 'agents':
      return snap.runningAgents.length === 0
        ? ['sin agentes corriendo', `${snap.recent.toolCalls} tool calls ${w}`]
        : [
            ...snap.runningAgents.map((r) => `${r.agentName} · corriendo`),
            snap.recent.lastToolName
              ? `última tool: ${snap.recent.lastToolName}`
              : `${snap.recent.toolCalls} tool calls ${w}`,
          ];
    case 'verdicts':
      return [`${snap.totals.verdicts} veredictos`, `+${snap.recent.verdicts} ${w}`];
    default:
      return [];
  }
}

// ---------- in-diagram status ----------
// Each node's subtitle becomes a live, plain-Spanish status while it works, so
// the human can read what's happening right on the component (not just see dots
// move). Idle nodes fall back to their static technology label.

/** What each agent is doing, in human terms (kept short to fit the box). */
const AGENT_SHORT: Record<string, string> = {
  orchestrator: 'coordinando',
  classifier: 'clasificando',
  'risk-analyst': 'evaluando riesgo',
  'applicability-matcher': 'midiendo aplicabilidad',
  judge: 'emitiendo veredicto',
};

type NodeStatus = { text: string; tone: 'active' | 'warn' };

/** Live status shown in a node's subtitle, or null to keep its static label. */
function nodeStatus(snap: ActivitySnapshot, nodeId: string): NodeStatus | null {
  const r = snap.recent;
  const scan = snap.jobs['daily-scan'];
  const ingest = snap.jobs['ingest-document'];
  const analyze = snap.jobs['analyze-document'];
  switch (nodeId) {
    case 'crawler': {
      const scanning = snap.sources.some((s) => s.status === 'scanning') || scan.active > 0;
      if (scanning) return { text: 'rastreando fuentes…', tone: 'active' };
      if (r.docsDiscovered > 0) return { text: `+${r.docsDiscovered} documentos`, tone: 'active' };
      return null;
    }
    case 'queue': {
      const active = scan.active + ingest.active + analyze.active;
      const queued = scan.queued + ingest.queued + analyze.queued;
      if (active > 0) return { text: `${active} en proceso`, tone: 'active' };
      if (queued > 0) return { text: `${queued} en cola, en espera`, tone: 'warn' };
      return null;
    }
    case 'worker':
      if (ingest.active > 0) return { text: `indexando ${ingest.active} doc.`, tone: 'active' };
      if (analyze.active > 0) return { text: `analizando ${analyze.active} doc.`, tone: 'active' };
      if (ingest.queued + analyze.queued > 0) return { text: 'esperando la cola', tone: 'warn' };
      return null;
    case 'llm':
      if (r.llmGenerate > 0) return { text: 'redactando…', tone: 'active' };
      if (r.llmEmbed > 0) return { text: 'generando embeddings', tone: 'active' };
      return null;
    case 'postgres':
      if (r.chunksWritten > 0) return { text: `+${r.chunksWritten} fragmentos`, tone: 'active' };
      return null;
    case 'verdicts':
      if (r.verdicts > 0) return { text: `+${r.verdicts} veredictos`, tone: 'active' };
      return null;
    default:
      return null;
  }
}

// ---------- device icons (stroke-drawn) ----------

const STROKE = { fill: 'none', strokeWidth: 1.5, strokeLinecap: 'round', strokeLinejoin: 'round' } as const;

/** Official gazette: a document sheet with text lines and a folded corner. */
function DofIcon({ color }: { color: string }) {
  return (
    <g stroke={color} {...STROKE}>
      <path d="M -8 -11 H 4 L 9 -6 V 11 H -8 Z" />
      <path d="M 4 -11 V -6 H 9" />
      <path d="M -4 -3 H 5 M -4 1 H 5 M -4 5 H 1" />
    </g>
  );
}

/** Browser window with a radar sweep inside (the crawler watching the web). */
function CrawlerIcon({ color, active }: { color: string; active: boolean }) {
  return (
    <g stroke={color} {...STROKE}>
      <rect x="-10" y="-10" width="20" height="20" rx="2.5" />
      <path d="M -10 -5 H 10" />
      <circle cx="-7" cy="-7.5" r="0.4" />
      <circle cx="-4" cy="-7.5" r="0.4" />
      <circle cx="0" cy="2.5" r="5.5" opacity="0.45" />
      <g className={active ? 'map-radar' : ''}>
        <path d="M 0 2.5 L 0 -3" />
      </g>
      <circle cx="0" cy="2.5" r="1" fill={color} stroke="none" />
    </g>
  );
}

/** Inbox tray with queued slips above it. */
function QueueIcon({ color }: { color: string }) {
  return (
    <g stroke={color} {...STROKE}>
      <path d="M -10 2 H -4 L -2 5 H 2 L 4 2 H 10 V 10 H -10 Z" />
      <path d="M -6 -2 H 6 M -4 -6 H 4 M -2 -10 H 2" />
    </g>
  );
}

/** Gear that spins while the worker is processing jobs. */
function WorkerIcon({ color, active }: { color: string; active: boolean }) {
  return (
    <g stroke={color} {...STROKE} className={`map-gear ${active ? 'map-gear-active' : ''}`}>
      <circle cx="0" cy="0" r="5" />
      <circle cx="0" cy="0" r="1.8" />
      {Array.from({ length: 8 }, (_, i) => {
        const a = (i * Math.PI) / 4;
        const x1 = Math.cos(a) * 6.5;
        const y1 = Math.sin(a) * 6.5;
        const x2 = Math.cos(a) * 9.5;
        const y2 = Math.sin(a) * 9.5;
        return <path key={i} d={`M ${x1} ${y1} L ${x2} ${y2}`} />;
      })}
    </g>
  );
}

/** Four-point spark for the LLM; twinkles while answering. Provider-agnostic. */
function LlmIcon({ color, active }: { color: string; active: boolean }) {
  return (
    <g stroke={color} {...STROKE} className={active ? 'map-sparkle-active' : ''}>
      <path d="M 0 -10 C 1.5 -4, 4 -1.5, 10 0 C 4 1.5, 1.5 4, 0 10 C -1.5 4, -4 1.5, -10 0 C -4 -1.5, -1.5 -4, 0 -10 Z" />
      <path d="M 7 -8 l 0.8 2.2 L 10 -5 l -2.2 0.8 L 7 -2 l -0.8 -2.2 L 4 -5 l 2.2 -0.8 Z" opacity="0.6" />
    </g>
  );
}

/** Classic database cylinder. */
function PostgresIcon({ color }: { color: string }) {
  return (
    <g stroke={color} {...STROKE}>
      <ellipse cx="0" cy="-7" rx="9" ry="3.5" />
      <path d="M -9 -7 V 7 C -9 9, -4 10.5, 0 10.5 C 4 10.5, 9 9, 9 7 V -7" />
      <path d="M -9 0 C -9 2, -4 3.5, 0 3.5 C 4 3.5, 9 2, 9 0" opacity="0.6" />
    </g>
  );
}

/** Stamped document: the verdict. */
function VerdictsIcon({ color }: { color: string }) {
  return (
    <g stroke={color} {...STROKE}>
      <path d="M -9 -11 H 5 L 9 -7 V 7 H -9 Z" />
      <path d="M -5 -4 H 5 M -5 0 H 2" />
      <circle cx="3.5" cy="6.5" r="4.5" />
      <path d="M 1.5 6.5 l 1.5 1.5 l 3 -3" />
    </g>
  );
}

/** Tiny robot head for agent chips. */
function RobotIcon({ color }: { color: string }) {
  return (
    <g stroke={color} {...STROKE} strokeWidth={1.2}>
      <rect x="-5" y="-3.5" width="10" height="8" rx="2" />
      <path d="M 0 -3.5 V -6.5 M 0 -7 a 0.5 0.5 0 1 0 0.01 0" />
      <circle cx="-2" cy="0.5" r="0.6" fill={color} stroke="none" />
      <circle cx="2" cy="0.5" r="0.6" fill={color} stroke="none" />
    </g>
  );
}

function NodeIcon({ id, color, active }: { id: string; color: string; active: boolean }) {
  switch (id) {
    case 'dof':
      return <DofIcon color={color} />;
    case 'crawler':
      return <CrawlerIcon color={color} active={active} />;
    case 'queue':
      return <QueueIcon color={color} />;
    case 'worker':
      return <WorkerIcon color={color} active={active} />;
    case 'llm':
      return <LlmIcon color={color} active={active} />;
    case 'postgres':
      return <PostgresIcon color={color} />;
    case 'verdicts':
      return <VerdictsIcon color={color} />;
    default:
      return null;
  }
}

// ---------- component ----------

export function SystemMap() {
  const [snap, setSnap] = useState<ActivitySnapshot | null>(null);
  const [offline, setOffline] = useState(false);
  const [hover, setHover] = useState<string | null>(null);

  const poll = useCallback(async () => {
    try {
      const res = await fetch(`${API_URL}/api/activity`, { cache: 'no-store' });
      if (!res.ok) throw new Error(`API ${res.status}`);
      setSnap((await res.json()) as ActivitySnapshot);
      setOffline(false);
    } catch {
      setOffline(true);
    }
  }, []);

  useEffect(() => {
    void poll();
    const interval = setInterval(() => void poll(), POLL_MS);
    return () => clearInterval(interval);
  }, [poll]);

  const activeEdges = snap ? deriveActiveEdges(snap) : new Set<string>();
  const activeNodes = new Set<string>();
  for (const edgeId of activeEdges) {
    const pair = EDGE_NODES[edgeId];
    if (pair) {
      activeNodes.add(pair[0]);
      activeNodes.add(pair[1]);
    }
  }
  const running = snap?.runningAgents ?? [];
  const runningNames = new Set(running.map((r) => r.agentName));
  const anyAgentRunning = runningNames.size > 0;
  const writingChunks = (snap?.recent.chunksWritten ?? 0) > 0;
  const agentsSub =
    running.length === 0
      ? 'harness'
      : running.length === 1
        ? (AGENT_SHORT[running[0].agentName] ?? 'trabajando')
        : `${running.length} agentes activos`;

  const sources = snap?.sources ?? [];

  const hoverNode = hover ? NODES.find((n) => n.id === hover) : undefined;
  const hoverPos = hoverNode
    ? { x: hoverNode.x, y: hoverNode.y - hoverNode.h / 2 }
    : hover === 'agents'
      ? { x: AGENTS_BOX.x + AGENTS_BOX.w / 2, y: AGENTS_BOX.y }
      : hover === 'fuentes'
        ? { x: SOURCE_GRID.x + SOURCE_GRID.colGap / 2 + SOURCE_CHIP.w / 2, y: SOURCE_GRID.y - 8 }
        : null;

  return (
    <section className="rise relative rounded-lg border border-hairline bg-panel p-4 shadow-sm">
      <div className="mb-2 flex items-center justify-between">
        <h2 className="font-(family-name:--font-display) text-sm font-semibold uppercase tracking-[0.2em] text-fog">
          mapa del sistema
        </h2>
        <span className="flex items-center gap-2 text-[10px] uppercase tracking-widest text-fog-dim">
          <span className={`inline-block h-2 w-2 rounded-full ${offline ? 'bg-alarm' : 'blink bg-phosphor'}`} />
          {offline ? 'sin conexión' : 'en vivo'}
        </span>
      </div>

      <svg
        viewBox={`0 0 ${VIEW_W} ${VIEW_H}`}
        className={`w-full ${offline ? 'opacity-40' : ''}`}
        role="img"
        aria-label="Mapa del sistema en vivo"
      >
        <defs>
          {/* blueprint dot grid */}
          <pattern id="map-grid" width="24" height="24" patternUnits="userSpaceOnUse">
            <circle cx="1" cy="1" r="1" fill="var(--color-hairline)" />
          </pattern>
          {/* directional arrowheads (open chevron) */}
          <marker id="map-arrow" viewBox="0 0 12 12" refX="9" refY="6" markerWidth="7" markerHeight="7" orient="auto-start-reverse">
            <path d="M 2 2 L 9 6 L 2 10" fill="none" stroke="var(--color-hairline)" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
          </marker>
          <marker id="map-arrow-active" viewBox="0 0 12 12" refX="9" refY="6" markerWidth="7" markerHeight="7" orient="auto-start-reverse">
            <path d="M 2 2 L 9 6 L 2 10" fill="none" stroke="var(--color-accent)" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
          </marker>
        </defs>
        <rect x="0" y="0" width={VIEW_W} height={VIEW_H} fill="url(#map-grid)" opacity="0.55" />

        {/* zone containers (drawn behind nodes and edges) */}
        {ZONES.map((zone) => (
          <g key={zone.label}>
            <rect
              x={zone.x}
              y={zone.y}
              width={zone.w}
              height={zone.h}
              rx="16"
              fill="var(--color-panel-2)"
              fillOpacity="0.35"
              stroke="var(--color-hairline)"
              strokeWidth="1"
              strokeDasharray="2 7"
            />
            <text
              x={zone.x + 18}
              y={zone.y + 24}
              className="fill-fog-dim text-[10px] font-semibold uppercase tracking-[0.22em]"
            >
              {zone.label}
            </text>
          </g>
        ))}

        {/* edges: hairline base (carries the path id for animateMotion + arrowhead) + accent dashed overlay */}
        {EDGES.map((edge) => {
          const active = activeEdges.has(edge.id);
          return (
            <g key={edge.id}>
              <path
                id={edge.id}
                d={edge.d}
                fill="none"
                stroke={active ? 'var(--color-accent)' : 'var(--color-hairline)'}
                strokeWidth="1.5"
                markerEnd={active ? 'url(#map-arrow-active)' : 'url(#map-arrow)'}
              />
              <path
                d={edge.d}
                fill="none"
                stroke="var(--color-accent)"
                strokeWidth="1.5"
                strokeDasharray="6 18"
                className={`map-edge ${active ? 'map-edge-active' : ''}`}
              />
              {active &&
                [0, -0.8].map((begin) => (
                  <circle key={begin} r="3" fill="var(--color-accent)">
                    <animateMotion dur="1.6s" begin={`${begin}s`} repeatCount="indefinite">
                      <mpath href={`#${edge.id}`} />
                    </animateMotion>
                  </circle>
                ))}
              {edge.labelAt && active && snap?.recent.lastToolName && (
                <g>
                  <rect
                    x={edge.labelAt.x - 62}
                    y={edge.labelAt.y - 11}
                    width="124"
                    height="16"
                    rx="8"
                    fill="var(--color-panel)"
                    stroke="var(--color-accent-dim)"
                  />
                  <text x={edge.labelAt.x} y={edge.labelAt.y + 1} textAnchor="middle" className="fill-accent font-mono text-[9px]">
                    {snap.recent.lastToolName}
                  </text>
                </g>
              )}
            </g>
          );
        })}

        {/* device nodes */}
        {NODES.map((node) => {
          const lit = activeNodes.has(node.id);
          const iconX = node.x - node.w / 2 + 24;
          const status = snap ? nodeStatus(snap, node.id) : null;
          return (
            <g
              key={node.id}
              onMouseEnter={() => setHover(node.id)}
              onMouseLeave={() => setHover(null)}
              className={`cursor-default map-node ${lit ? 'map-node-active' : ''}`}
            >
              <rect
                x={node.x - node.w / 2}
                y={node.y - node.h / 2}
                width={node.w}
                height={node.h}
                rx="10"
                fill="var(--color-panel)"
                stroke={lit ? 'var(--color-accent)' : 'var(--color-hairline)'}
                strokeWidth={lit ? 1.5 : 1}
              />
              {/* write pulse on the database while vectors land */}
              {node.id === 'postgres' && writingChunks && (
                <circle cx={iconX} cy={node.y} r="12" fill="none" stroke="var(--color-accent)" strokeWidth="1.5" className="map-ring" />
              )}
              <g transform={`translate(${iconX} ${node.y})`}>
                <NodeIcon id={node.id} color={lit ? 'var(--color-accent)' : 'var(--color-fog)'} active={lit} />
              </g>
              <text x={iconX + 18} y={node.y - 1} className="fill-ink text-[12px] font-semibold">
                {node.label}
              </text>
              {status ? (
                <text
                  x={iconX + 18}
                  y={node.y + 14}
                  className={`text-[9px] font-medium ${status.tone === 'warn' ? 'fill-alarm' : 'fill-accent'}`}
                >
                  {status.text}
                </text>
              ) : (
                <text x={iconX + 18} y={node.y + 14} className="fill-fog-dim text-[9px] uppercase tracking-wider">
                  {node.sub}
                </text>
              )}
            </g>
          );
        })}

        {/* fuentes: one chip per live source (dof, sat, demo, …), inside the Fuentes band */}
        <g onMouseEnter={() => setHover('fuentes')} onMouseLeave={() => setHover(null)} className="cursor-default">
          {sources.length === 0 ? (
            <g className="map-node">
              <rect
                x={SOURCE_GRID.x}
                y={SOURCE_GRID.y}
                width={SOURCE_CHIP.w}
                height={SOURCE_CHIP.h}
                rx="8"
                fill="var(--color-panel)"
                stroke="var(--color-hairline)"
              />
              <g transform={`translate(${SOURCE_GRID.x + 16} ${SOURCE_GRID.y + SOURCE_CHIP.h / 2})`}>
                <DofIcon color="var(--color-fog-dim)" />
              </g>
              <text x={SOURCE_GRID.x + 30} y={SOURCE_GRID.y + SOURCE_CHIP.h / 2 + 3} className="fill-fog-dim text-[9px] uppercase tracking-wider">
                fuentes
              </text>
            </g>
          ) : (
            sources.map((s, i) => {
              const scanning = s.status === 'scanning';
              const cx = SOURCE_GRID.x + (i % 2) * SOURCE_GRID.colGap;
              const cy = SOURCE_GRID.y + Math.floor(i / 2) * SOURCE_GRID.rowGap;
              return (
                <g key={s.code} className={`map-node ${scanning ? 'map-node-active' : ''}`}>
                  <rect
                    x={cx}
                    y={cy}
                    width={SOURCE_CHIP.w}
                    height={SOURCE_CHIP.h}
                    rx="8"
                    fill="var(--color-panel)"
                    stroke={scanning ? 'var(--color-accent)' : 'var(--color-hairline)'}
                    strokeWidth={scanning ? 1.5 : 1}
                  />
                  <g transform={`translate(${cx + 16} ${cy + SOURCE_CHIP.h / 2})`} className={scanning ? 'blink' : ''}>
                    <DofIcon color={scanning ? 'var(--color-accent)' : 'var(--color-fog)'} />
                  </g>
                  <text
                    x={cx + 30}
                    y={cy + SOURCE_CHIP.h / 2 + 3}
                    className={`text-[10px] font-semibold uppercase ${scanning ? 'fill-accent' : 'fill-ink'}`}
                  >
                    {s.code}
                  </text>
                </g>
              );
            })
          )}
        </g>

        {/* agents group box (inside the Inteligencia zone) */}
        <g
          onMouseEnter={() => setHover('agents')}
          onMouseLeave={() => setHover(null)}
          className={`cursor-default map-node ${anyAgentRunning ? 'map-node-active' : ''}`}
        >
          <rect
            x={AGENTS_BOX.x}
            y={AGENTS_BOX.y}
            width={AGENTS_BOX.w}
            height={AGENTS_BOX.h}
            rx="12"
            fill="var(--color-panel)"
            stroke={anyAgentRunning ? 'var(--color-accent)' : 'var(--color-hairline)'}
            strokeWidth={anyAgentRunning ? 1.5 : 1}
          />
          <g transform={`translate(${AGENTS_BOX.x + 22} ${AGENTS_BOX.y + 21})`}>
            <RobotIcon color={anyAgentRunning ? 'var(--color-accent)' : 'var(--color-fog)'} />
          </g>
          <text x={AGENTS_BOX.x + 38} y={AGENTS_BOX.y + 25} className="fill-ink text-[12px] font-semibold">
            Agentes
          </text>
          <text
            x={AGENTS_BOX.x + 96}
            y={AGENTS_BOX.y + 25}
            className={
              anyAgentRunning ? 'fill-accent text-[9px] font-medium' : 'fill-fog-dim text-[9px] uppercase tracking-wider'
            }
          >
            {agentsSub}
          </text>
          {AGENT_CHIPS.map((name, i) => {
            const cx = AGENTS_BOX.x + 14 + (i % 2) * 112;
            const cy = AGENTS_BOX.y + 42 + Math.floor(i / 2) * 34;
            const running = runningNames.has(name);
            return (
              <g key={name}>
                <rect
                  x={cx}
                  y={cy}
                  width={104}
                  height={26}
                  rx="7"
                  fill="var(--color-panel-2)"
                  stroke={running ? 'var(--color-accent)' : 'var(--color-hairline)'}
                />
                <g transform={`translate(${cx + 12} ${cy + 13})`} className={running ? 'blink' : ''}>
                  <RobotIcon color={running ? 'var(--color-accent)' : 'var(--color-fog-dim)'} />
                </g>
                <text x={cx + 23} y={cy + 17} className={`text-[8px] ${running ? 'fill-accent' : 'fill-fog-dim'}`}>
                  {name}
                </text>
              </g>
            );
          })}
        </g>
      </svg>

      {/* tooltip */}
      {snap && hover && hoverPos && (
        <div
          className="pointer-events-none absolute z-10 -translate-x-1/2 -translate-y-full rounded-md border border-hairline bg-panel px-3 py-2 text-xs shadow-md"
          style={{ left: `${(hoverPos.x / VIEW_W) * 100}%`, top: `${(hoverPos.y / VIEW_H) * 100}%` }}
        >
          {nodeTooltip(snap, hover).map((line, i) => (
            <p key={i} className={i === 0 ? 'text-ink' : 'text-fog'}>
              {line}
            </p>
          ))}
        </div>
      )}
    </section>
  );
}
