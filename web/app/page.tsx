import { PipelineDashboard } from '../components/pipeline-dashboard';
import { SystemMap } from '../components/system-map';

export default function Home() {
  return (
    <main className="mx-auto max-w-6xl px-6 py-10">
      <header className="rise mb-10 flex items-end justify-between border-b border-hairline pb-5">
        <div>
          <p className="mb-1 text-[11px] uppercase tracking-[0.35em] text-fog-dim">
            inteligencia regulatoria · observabilidad
          </p>
          <h1 className="font-(family-name:--font-display) text-4xl font-bold tracking-wide text-accent">
            SENTINEL<span className="text-fog-dim">//</span>
            <span className="text-ink">sala de máquinas</span>
          </h1>
        </div>
        <p className="hidden text-right text-[11px] leading-relaxed text-fog-dim sm:block">
          crawl → archivo → RAG
          <br />
          la máquina, visible
        </p>
      </header>
      <div className="mb-8">
        <SystemMap />
      </div>
      <PipelineDashboard />
    </main>
  );
}
