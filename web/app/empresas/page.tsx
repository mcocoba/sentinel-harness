'use client';

import Link from 'next/link';
import { useCallback, useEffect, useState } from 'react';

const API_URL = process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:4001';

interface Company {
  id: string;
  name: string;
  permitNumber: string;
  permitType: string;
  state: string;
  municipality: string;
  monthlyVolumeLiters: number;
  hasDiesel: boolean;
  hasOwnTransport: boolean;
  permitExpiresAt: string | null;
  active: boolean;
  createdAt: string;
  verdictCount: number;
}

type Draft = {
  name: string;
  permitNumber: string;
  permitType: string;
  state: string;
  municipality: string;
  monthlyVolumeLiters: string;
  hasDiesel: boolean;
  hasOwnTransport: boolean;
  permitExpiresAt: string;
  active: boolean;
};

const EMPTY_DRAFT: Draft = {
  name: '',
  permitNumber: '',
  permitType: 'expendio',
  state: '',
  municipality: '',
  monthlyVolumeLiters: '',
  hasDiesel: false,
  hasOwnTransport: false,
  permitExpiresAt: '',
  active: true,
};

const PERMIT_TYPES = ['expendio', 'distribución', 'almacenamiento', 'transporte', 'comercialización'];

function toDraft(c: Company): Draft {
  return {
    name: c.name,
    permitNumber: c.permitNumber,
    permitType: c.permitType,
    state: c.state,
    municipality: c.municipality,
    monthlyVolumeLiters: String(c.monthlyVolumeLiters),
    hasDiesel: c.hasDiesel,
    hasOwnTransport: c.hasOwnTransport,
    permitExpiresAt: c.permitExpiresAt ?? '',
    active: c.active,
  };
}

export default function EmpresasPage() {
  const [companies, setCompanies] = useState<Company[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [editing, setEditing] = useState<{ id: string | null; draft: Draft } | null>(null);

  const load = useCallback(async () => {
    try {
      const res = await fetch(`${API_URL}/api/companies`, { cache: 'no-store' });
      if (!res.ok) throw new Error();
      const d = await res.json();
      setCompanies(d.companies as Company[]);
      setError(null);
    } catch {
      setError('No se pudo contactar a la API');
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  /** Quick inline toggle of the active flag, without opening the editor. */
  async function toggleActive(c: Company) {
    setCompanies((prev) => prev?.map((x) => (x.id === c.id ? { ...x, active: !x.active } : x)) ?? prev);
    const res = await fetch(`${API_URL}/api/companies/${c.id}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ active: !c.active }),
    });
    if (!res.ok) {
      setError('No se pudo cambiar el estado');
      void load();
    }
  }

  async function remove(c: Company) {
    if (!window.confirm(`¿Borrar «${c.name}»? Esta acción no se puede deshacer.`)) return;
    const res = await fetch(`${API_URL}/api/companies/${c.id}`, { method: 'DELETE' });
    if (!res.ok) {
      const d = await res.json().catch(() => ({}));
      setError(d.error ?? 'No se pudo borrar la empresa');
      return;
    }
    setError(null);
    void load();
  }

  return (
    <main className="mx-auto max-w-6xl px-6 py-10">
      <header className="rise mb-8 flex items-end justify-between border-b border-hairline pb-5">
        <div>
          <p className="mb-1 text-[11px] uppercase tracking-[0.35em] text-fog-dim">a quién vigilamos</p>
          <h1 className="font-(family-name:--font-display) text-3xl font-bold text-ink">Empresas registradas</h1>
        </div>
        <button
          type="button"
          onClick={() => setEditing({ id: null, draft: { ...EMPTY_DRAFT } })}
          className="rounded-md border border-accent-dim bg-accent/10 px-4 py-2 text-[11px] font-semibold uppercase tracking-[0.2em] text-accent transition-colors hover:bg-accent/20"
        >
          + nueva empresa
        </button>
      </header>

      {error && (
        <div className="mb-4 rounded-lg border border-alarm/50 bg-alarm/10 px-3 py-3 text-sm text-alarm">▲ {error}</div>
      )}
      {companies === null && !error && <p className="text-sm text-fog-dim">cargando…</p>}
      {companies?.length === 0 && (
        <p className="text-sm text-fog-dim">Sin empresas todavía — agrega la primera con «nueva empresa».</p>
      )}

      {companies && companies.length > 0 && (
        <div className="rise overflow-x-auto rounded-lg border border-hairline bg-panel shadow-sm">
          <table className="w-full min-w-[860px] text-sm">
            <thead>
              <tr className="border-b border-hairline text-left text-[10px] uppercase tracking-wider text-fog-dim">
                <th className="px-3 py-3 font-medium">Empresa</th>
                <th className="px-3 py-3 font-medium">Ubicación</th>
                <th className="px-3 py-3 font-medium">Permiso</th>
                <th className="px-3 py-3 text-right font-medium">Volumen/mes</th>
                <th className="px-3 py-3 font-medium">Atributos</th>
                <th className="px-3 py-3 font-medium">Vence</th>
                <th className="px-3 py-3 text-right font-medium">Veredictos</th>
                <th className="px-3 py-3 font-medium">Estado</th>
                <th className="px-3 py-3 text-right font-medium">Acciones</th>
              </tr>
            </thead>
            <tbody>
              {companies.map((c) => (
                <tr key={c.id} className="border-b border-hairline last:border-0 hover:bg-panel-2">
                  <td className="px-3 py-3">
                    <span className="font-medium text-ink">{c.name}</span>
                  </td>
                  <td className="px-3 py-3 text-fog">
                    {c.municipality}, {c.state}
                  </td>
                  <td className="px-3 py-3">
                    <span className="font-mono text-[12px] text-ink">{c.permitNumber}</span>
                    <span className="ml-2 text-[10px] uppercase tracking-wider text-fog-dim">{c.permitType}</span>
                  </td>
                  <td className="px-3 py-3 text-right font-mono text-[12px] text-ink">
                    {c.monthlyVolumeLiters.toLocaleString('es-MX')} L
                  </td>
                  <td className="px-3 py-3">
                    <div className="flex gap-1">
                      {c.hasDiesel && <Tag>diésel</Tag>}
                      {c.hasOwnTransport && <Tag>transporte propio</Tag>}
                      {!c.hasDiesel && !c.hasOwnTransport && <span className="text-[11px] text-fog-dim">—</span>}
                    </div>
                  </td>
                  <td className="px-3 py-3 text-[12px] text-fog">{c.permitExpiresAt ?? '—'}</td>
                  <td className="px-3 py-3 text-right font-mono text-[12px]">
                    {c.verdictCount > 0 ? (
                      <Link href="/verdicts" className="text-accent hover:underline" title="Ver veredictos">
                        {c.verdictCount}
                      </Link>
                    ) : (
                      <span className="text-fog-dim">0</span>
                    )}
                  </td>
                  <td className="px-3 py-3">
                    <button
                      type="button"
                      onClick={() => toggleActive(c)}
                      title="Clic para cambiar el estado"
                      className={`inline-flex items-center gap-1.5 rounded-full border px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wider transition-colors ${
                        c.active
                          ? 'border-phosphor-dim bg-phosphor/10 text-phosphor hover:bg-phosphor/20'
                          : 'border-hairline bg-panel-2 text-fog-dim hover:bg-hairline/50'
                      }`}
                    >
                      <span className={`inline-block h-1.5 w-1.5 rounded-full ${c.active ? 'bg-phosphor' : 'bg-fog-dim'}`} />
                      {c.active ? 'activa' : 'inactiva'}
                    </button>
                  </td>
                  <td className="px-3 py-3 whitespace-nowrap">
                    <div className="flex justify-end gap-2">
                      <button
                        type="button"
                        onClick={() => setEditing({ id: c.id, draft: toDraft(c) })}
                        className="rounded-md border border-hairline px-2.5 py-1 text-[11px] text-fog transition-colors hover:border-accent-dim hover:text-accent"
                      >
                        editar
                      </button>
                      <button
                        type="button"
                        onClick={() => remove(c)}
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
        <CompanyEditor
          id={editing.id}
          draft={editing.draft}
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

function Tag({ children }: { children: React.ReactNode }) {
  return (
    <span className="rounded border border-accent-dim bg-accent/5 px-1.5 py-0.5 text-[10px] uppercase tracking-wider text-accent">
      {children}
    </span>
  );
}

function CompanyEditor({
  id,
  draft: initial,
  onClose,
  onSaved,
}: {
  id: string | null;
  draft: Draft;
  onClose: () => void;
  onSaved: () => void;
}) {
  const [draft, setDraft] = useState<Draft>(initial);
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  const set = <K extends keyof Draft>(key: K, value: Draft[K]) => setDraft((d) => ({ ...d, [key]: value }));

  async function save() {
    setSaving(true);
    setFormError(null);
    const payload = {
      name: draft.name,
      permitNumber: draft.permitNumber,
      permitType: draft.permitType,
      state: draft.state,
      municipality: draft.municipality,
      monthlyVolumeLiters: Number(draft.monthlyVolumeLiters),
      hasDiesel: draft.hasDiesel,
      hasOwnTransport: draft.hasOwnTransport,
      permitExpiresAt: draft.permitExpiresAt || null,
      active: draft.active,
    };
    try {
      const res = await fetch(`${API_URL}/api/companies${id ? `/${id}` : ''}`, {
        method: id ? 'PUT' : 'POST',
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
          {id ? 'Editar empresa' : 'Nueva empresa'}
        </h2>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            void save();
          }}
          className="space-y-4"
        >
          <Field label="Nombre">
            <input className={inputCls} value={draft.name} onChange={(e) => set('name', e.target.value)} required />
          </Field>

          <div className="grid grid-cols-2 gap-4">
            <Field label="No. de permiso">
              <input
                className={inputCls}
                value={draft.permitNumber}
                onChange={(e) => set('permitNumber', e.target.value)}
                required
              />
            </Field>
            <Field label="Tipo de permiso">
              <select className={inputCls} value={draft.permitType} onChange={(e) => set('permitType', e.target.value)}>
                {PERMIT_TYPES.map((t) => (
                  <option key={t} value={t}>
                    {t}
                  </option>
                ))}
              </select>
            </Field>
          </div>

          <div className="grid grid-cols-2 gap-4">
            <Field label="Municipio">
              <input
                className={inputCls}
                value={draft.municipality}
                onChange={(e) => set('municipality', e.target.value)}
                required
              />
            </Field>
            <Field label="Estado">
              <input className={inputCls} value={draft.state} onChange={(e) => set('state', e.target.value)} required />
            </Field>
          </div>

          <div className="grid grid-cols-2 gap-4">
            <Field label="Volumen mensual (litros)">
              <input
                type="number"
                min={0}
                className={inputCls}
                value={draft.monthlyVolumeLiters}
                onChange={(e) => set('monthlyVolumeLiters', e.target.value)}
                required
              />
            </Field>
            <Field label="Permiso vence (opcional)">
              <input
                type="date"
                className={inputCls}
                value={draft.permitExpiresAt}
                onChange={(e) => set('permitExpiresAt', e.target.value)}
              />
            </Field>
          </div>

          <div className="flex flex-wrap gap-x-6 gap-y-2 pt-1">
            <Check label="Maneja diésel" checked={draft.hasDiesel} onChange={(v) => set('hasDiesel', v)} />
            <Check label="Transporte propio" checked={draft.hasOwnTransport} onChange={(v) => set('hasOwnTransport', v)} />
            <Check label="Activa" checked={draft.active} onChange={(v) => set('active', v)} />
          </div>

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
              {saving ? 'guardando…' : id ? 'guardar cambios' : 'crear empresa'}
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
