'use client';

import { useCallback, useEffect, useState } from 'react';

const API_URL = process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:4001';

interface Source {
  id: string;
  code: string;
  name: string;
  baseUrl: string;
  enabled: boolean;
  status: string; // idle | scanning | ok | error
  lastScanAt: string | null;
  lastError: string | null;
  createdAt: string;
  documentCount: number;
  hasCrawler: boolean;
}

interface CatalogEntry {
  code: string;
  name: string;
  baseUrl: string;
  taken: boolean;
}

type Draft = { code: string; name: string; baseUrl: string; enabled: boolean };

const EMPTY_DRAFT: Draft = { code: '', name: '', baseUrl: '', enabled: true };

function toDraft(s: Source): Draft {
  return { code: s.code, name: s.name, baseUrl: s.baseUrl, enabled: s.enabled };
}

const STATUS_STYLE: Record<string, string> = {
  ok: 'border-phosphor-dim bg-phosphor/10 text-phosphor',
  scanning: 'border-accent-dim bg-accent/10 text-accent',
  error: 'border-alarm/50 bg-alarm/10 text-alarm',
  idle: 'border-hairline bg-panel-2 text-fog-dim',
};

export default function FuentesPage() {
  const [sources, setSources] = useState<Source[] | null>(null);
  const [catalog, setCatalog] = useState<CatalogEntry[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [editing, setEditing] = useState<{ code: string | null; draft: Draft } | null>(null);

  const load = useCallback(async () => {
    try {
      const res = await fetch(`${API_URL}/api/sources`, { cache: 'no-store' });
      if (!res.ok) throw new Error();
      const d = await res.json();
      setSources(d.sources as Source[]);
      setCatalog((d.catalog as CatalogEntry[]) ?? []);
      setError(null);
    } catch {
      setError('No se pudo contactar a la API');
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  /** Quick inline toggle of the enabled flag, without opening the editor. */
  async function toggleEnabled(s: Source) {
    setSources((prev) => prev?.map((x) => (x.code === s.code ? { ...x, enabled: !x.enabled } : x)) ?? prev);
    const res = await fetch(`${API_URL}/api/sources/${s.code}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ enabled: !s.enabled }),
    });
    if (!res.ok) {
      setError('No se pudo cambiar el estado');
      void load();
    }
  }

  async function scan(s: Source) {
    const res = await fetch(`${API_URL}/api/sources/${s.code}/scan`, { method: 'POST' });
    if (!res.ok) {
      const d = await res.json().catch(() => ({}));
      setError(d.error ?? 'No se pudo encolar el escaneo');
      return;
    }
    setError(null);
    setSources((prev) => prev?.map((x) => (x.code === s.code ? { ...x, status: 'scanning' } : x)) ?? prev);
  }

  async function remove(s: Source) {
    if (!window.confirm(`¿Borrar la fuente «${s.name}»? Esta acción no se puede deshacer.`)) return;
    const res = await fetch(`${API_URL}/api/sources/${s.code}`, { method: 'DELETE' });
    if (!res.ok) {
      const d = await res.json().catch(() => ({}));
      setError(d.error ?? 'No se pudo borrar la fuente');
      return;
    }
    setError(null);
    void load();
  }

  return (
    <main className="mx-auto max-w-6xl px-6 py-10">
      <header className="rise mb-8 flex items-end justify-between border-b border-hairline pb-5">
        <div>
          <p className="mb-1 text-[11px] uppercase tracking-[0.35em] text-fog-dim">qué vigilamos</p>
          <h1 className="font-(family-name:--font-display) text-3xl font-bold text-ink">Fuentes de información</h1>
        </div>
        <button
          type="button"
          onClick={() => setEditing({ code: null, draft: { ...EMPTY_DRAFT } })}
          className="rounded-md border border-accent-dim bg-accent/10 px-4 py-2 text-[11px] font-semibold uppercase tracking-[0.2em] text-accent transition-colors hover:bg-accent/20"
        >
          + nueva fuente
        </button>
      </header>

      {error && (
        <div className="mb-4 rounded-lg border border-alarm/50 bg-alarm/10 px-3 py-3 text-sm text-alarm">▲ {error}</div>
      )}
      {sources === null && !error && <p className="text-sm text-fog-dim">cargando…</p>}
      {sources?.length === 0 && (
        <p className="text-sm text-fog-dim">Sin fuentes todavía — agrega la primera con «nueva fuente».</p>
      )}

      {sources && sources.length > 0 && (
        <div className="rise overflow-x-auto rounded-lg border border-hairline bg-panel shadow-sm">
          <table className="w-full min-w-[920px] text-sm">
            <thead>
              <tr className="border-b border-hairline text-left text-[10px] uppercase tracking-wider text-fog-dim">
                <th className="px-3 py-3 font-medium">Fuente</th>
                <th className="px-3 py-3 font-medium">URL base</th>
                <th className="px-3 py-3 font-medium">Salud</th>
                <th className="px-3 py-3 font-medium">Último escaneo</th>
                <th className="px-3 py-3 text-right font-medium">Docs</th>
                <th className="px-3 py-3 font-medium">Estado</th>
                <th className="px-3 py-3 text-right font-medium">Acciones</th>
              </tr>
            </thead>
            <tbody>
              {sources.map((s) => (
                <tr key={s.code} className="border-b border-hairline last:border-0 hover:bg-panel-2">
                  <td className="px-3 py-3">
                    <div className="flex items-center gap-2">
                      <span className="font-medium text-ink">{s.name}</span>
                      {!s.hasCrawler && (
                        <span
                          title="No hay módulo de crawler para esta fuente; no se escaneará hasta agregarlo"
                          className="rounded border border-alarm/40 bg-alarm/5 px-1.5 py-0.5 text-[10px] uppercase tracking-wider text-alarm"
                        >
                          sin crawler
                        </span>
                      )}
                    </div>
                    <span className="font-mono text-[11px] text-fog-dim">{s.code}</span>
                  </td>
                  <td className="px-3 py-3 font-mono text-[11px] text-fog">
                    <a href={s.baseUrl} target="_blank" rel="noreferrer" className="hover:text-accent hover:underline">
                      {s.baseUrl}
                    </a>
                  </td>
                  <td className="px-3 py-3">
                    <span
                      title={s.lastError ?? undefined}
                      className={`inline-flex items-center rounded-full border px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wider ${
                        STATUS_STYLE[s.status] ?? STATUS_STYLE.idle
                      }`}
                    >
                      {s.status}
                    </span>
                    {s.status === 'error' && s.lastError && (
                      <p className="mt-1 max-w-[220px] truncate text-[10px] text-alarm" title={s.lastError}>
                        {s.lastError}
                      </p>
                    )}
                  </td>
                  <td className="px-3 py-3 text-[12px] text-fog">
                    {s.lastScanAt ? new Date(s.lastScanAt).toLocaleString('es-MX') : '—'}
                  </td>
                  <td className="px-3 py-3 text-right font-mono text-[12px] text-ink">{s.documentCount}</td>
                  <td className="px-3 py-3">
                    <button
                      type="button"
                      onClick={() => toggleEnabled(s)}
                      title="Clic para habilitar/deshabilitar el escaneo"
                      className={`inline-flex items-center gap-1.5 rounded-full border px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wider transition-colors ${
                        s.enabled
                          ? 'border-phosphor-dim bg-phosphor/10 text-phosphor hover:bg-phosphor/20'
                          : 'border-hairline bg-panel-2 text-fog-dim hover:bg-hairline/50'
                      }`}
                    >
                      <span className={`inline-block h-1.5 w-1.5 rounded-full ${s.enabled ? 'bg-phosphor' : 'bg-fog-dim'}`} />
                      {s.enabled ? 'activa' : 'pausada'}
                    </button>
                  </td>
                  <td className="px-3 py-3 whitespace-nowrap">
                    <div className="flex justify-end gap-2">
                      <button
                        type="button"
                        onClick={() => scan(s)}
                        disabled={!s.hasCrawler}
                        title={s.hasCrawler ? 'Encolar un escaneo ahora' : 'Sin crawler: no se puede escanear'}
                        className="rounded-md border border-hairline px-2.5 py-1 text-[11px] text-fog transition-colors hover:border-accent-dim hover:text-accent disabled:cursor-not-allowed disabled:opacity-40"
                      >
                        escanear
                      </button>
                      <button
                        type="button"
                        onClick={() => setEditing({ code: s.code, draft: toDraft(s) })}
                        className="rounded-md border border-hairline px-2.5 py-1 text-[11px] text-fog transition-colors hover:border-accent-dim hover:text-accent"
                      >
                        editar
                      </button>
                      <button
                        type="button"
                        onClick={() => remove(s)}
                        className="rounded-md border border-hairline px-2.5 py-1 text-[11px] text-fog transition-colors hover:border-alarm/50 hover:text-alarm"
                      >
                        borrar
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {editing && (
        <SourceEditor
          code={editing.code}
          draft={editing.draft}
          catalog={catalog}
          onClose={() => setEditing(null)}
          onSaved={() => {
            setEditing(null);
            void load();
          }}
        />
      )}
    </main>
  );
}

function SourceEditor({
  code,
  draft: initial,
  catalog,
  onClose,
  onSaved,
}: {
  code: string | null;
  draft: Draft;
  catalog: CatalogEntry[];
  onClose: () => void;
  onSaved: () => void;
}) {
  const [draft, setDraft] = useState<Draft>(initial);
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  const isNew = code === null;
  const set = <K extends keyof Draft>(key: K, value: Draft[K]) => setDraft((d) => ({ ...d, [key]: value }));
  const available = catalog.filter((c) => !c.taken);

  /** Prefill from a known crawler-backed source in the catalog. */
  function pickFromCatalog(code: string) {
    const entry = catalog.find((c) => c.code === code);
    if (entry) setDraft((d) => ({ ...d, code: entry.code, name: entry.name, baseUrl: entry.baseUrl }));
  }

  async function save() {
    setSaving(true);
    setFormError(null);
    const payload = isNew
      ? { code: draft.code, name: draft.name, baseUrl: draft.baseUrl, enabled: draft.enabled }
      : { name: draft.name, baseUrl: draft.baseUrl, enabled: draft.enabled };
    try {
      const res = await fetch(`${API_URL}/api/sources${isNew ? '' : `/${code}`}`, {
        method: isNew ? 'POST' : 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      if (!res.ok) {
        const d = await res.json().catch(() => ({}));
        throw new Error(d.error ?? 'No se pudo guardar');
      }
      onSaved();
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'No se pudo guardar');
      setSaving(false);
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-ink/40 p-4 backdrop-blur-sm"
      onClick={onClose}
    >
      <div
        className="rise max-h-[90vh] w-full max-w-lg overflow-y-auto rounded-lg border border-hairline bg-panel p-6 shadow-xl"
        onClick={(e) => e.stopPropagation()}
      >
        <h2 className="mb-5 font-(family-name:--font-display) text-lg font-semibold text-ink">
          {isNew ? 'Nueva fuente' : 'Editar fuente'}
        </h2>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            void save();
          }}
          className="space-y-4"
        >
          {isNew && available.length > 0 && (
            <Field label="Fuente con crawler disponible (opcional)">
              <select
                className={inputCls}
                value=""
                onChange={(e) => e.target.value && pickFromCatalog(e.target.value)}
              >
                <option value="">— elegir para autocompletar —</option>
                {available.map((c) => (
                  <option key={c.code} value={c.code}>
                    {c.name} ({c.code})
                  </option>
                ))}
              </select>
            </Field>
          )}

          <div className="grid grid-cols-2 gap-4">
            <Field label="Código">
              <input
                className={`${inputCls} font-mono disabled:opacity-60`}
                value={draft.code}
                onChange={(e) => set('code', e.target.value.toLowerCase())}
                placeholder="cna"
                disabled={!isNew}
                required
              />
            </Field>
            <Field label="Nombre">
              <input className={inputCls} value={draft.name} onChange={(e) => set('name', e.target.value)} required />
            </Field>
          </div>

          <Field label="URL base">
            <input
              type="url"
              className={`${inputCls} font-mono`}
              value={draft.baseUrl}
              onChange={(e) => set('baseUrl', e.target.value)}
              placeholder="https://…"
              required
            />
          </Field>

          <div className="pt-1">
            <Check label="Activa (incluida en el escaneo diario)" checked={draft.enabled} onChange={(v) => set('enabled', v)} />
          </div>

          {isNew && draft.code !== '' && !catalog.some((c) => c.code === draft.code) && (
            <p className="rounded-md border border-hairline bg-panel-2 px-3 py-2 text-[11px] text-fog-dim">
              ⓘ No hay módulo de crawler para «{draft.code}». La fuente se creará pero no se escaneará hasta agregar el
              crawler en código.
            </p>
          )}

          {formError && (
            <div className="rounded-md border border-alarm/50 bg-alarm/10 px-3 py-2 text-xs text-alarm">▲ {formError}</div>
          )}

          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="rounded-md border border-hairline px-4 py-2 text-[11px] uppercase tracking-[0.2em] text-fog transition-colors hover:text-ink"
            >
              cancelar
            </button>
            <button
              type="submit"
              disabled={saving}
              className="rounded-md border border-accent-dim bg-accent/10 px-4 py-2 text-[11px] font-semibold uppercase tracking-[0.2em] text-accent transition-colors hover:bg-accent/20 disabled:opacity-50"
            >
              {saving ? 'guardando…' : isNew ? 'crear fuente' : 'guardar cambios'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

const inputCls =
  'w-full rounded-md border border-hairline bg-panel-2 px-3 py-2 text-sm text-ink transition-colors focus:border-accent focus:outline-none';

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <label className="block">
      <span className="mb-1 block text-[10px] uppercase tracking-wider text-fog-dim">{label}</span>
      {children}
    </label>
  );
}

function Check({ label, checked, onChange }: { label: string; checked: boolean; onChange: (v: boolean) => void }) {
  return (
    <label className="flex cursor-pointer items-center gap-2 text-sm text-ink">
      <input
        type="checkbox"
        checked={checked}
        onChange={(e) => onChange(e.target.checked)}
        className="h-4 w-4 accent-[var(--color-accent)]"
      />
      {label}
    </label>
  );
}
