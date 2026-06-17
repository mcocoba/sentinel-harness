import { asc, eq, sql } from 'drizzle-orm';
import { db, companies, verdicts } from '@sentinel/db';

/** Error carrying an HTTP status so route handlers can map it directly. */
export class ApiError extends Error {
  constructor(
    public status: 400 | 404 | 409,
    message: string,
  ) {
    super(message);
  }
}

type Body = Record<string, unknown>;

function reqStr(body: Body, key: string): string {
  const v = body[key];
  if (typeof v !== 'string' || v.trim() === '') throw new ApiError(400, `«${key}» es obligatorio`);
  return v.trim();
}

function optStr(body: Body, key: string): string | undefined {
  const v = body[key];
  if (v === undefined || v === null || v === '') return undefined;
  if (typeof v !== 'string') throw new ApiError(400, `«${key}» debe ser texto`);
  return v.trim();
}

function reqInt(body: Body, key: string): number {
  const v = body[key];
  const n = typeof v === 'number' ? v : Number(v);
  if (!Number.isFinite(n) || n < 0) throw new ApiError(400, `«${key}» debe ser un número ≥ 0`);
  return Math.round(n);
}

function bool(body: Body, key: string, fallback = false): boolean {
  const v = body[key];
  return v === undefined ? fallback : Boolean(v);
}

function optDate(body: Body, key: string): string | null | undefined {
  const v = body[key];
  if (v === undefined) return undefined;
  if (v === null || v === '') return null;
  if (typeof v !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(v))
    throw new ApiError(400, `«${key}» debe ser una fecha (YYYY-MM-DD)`);
  return v;
}

export async function listCompanies() {
  return db
    .select({
      id: companies.id,
      name: companies.name,
      permitNumber: companies.permitNumber,
      permitType: companies.permitType,
      state: companies.state,
      municipality: companies.municipality,
      monthlyVolumeLiters: companies.monthlyVolumeLiters,
      hasDiesel: companies.hasDiesel,
      hasOwnTransport: companies.hasOwnTransport,
      permitExpiresAt: companies.permitExpiresAt,
      active: companies.active,
      createdAt: companies.createdAt,
      verdictCount: sql<number>`count(${verdicts.id})::int`,
    })
    .from(companies)
    .leftJoin(verdicts, eq(verdicts.companyId, companies.id))
    .groupBy(companies.id)
    .orderBy(asc(companies.name));
}

export async function createCompany(body: Body) {
  const values = {
    name: reqStr(body, 'name'),
    permitNumber: reqStr(body, 'permitNumber'),
    permitType: optStr(body, 'permitType') ?? 'expendio',
    state: reqStr(body, 'state'),
    municipality: reqStr(body, 'municipality'),
    monthlyVolumeLiters: reqInt(body, 'monthlyVolumeLiters'),
    hasDiesel: bool(body, 'hasDiesel'),
    hasOwnTransport: bool(body, 'hasOwnTransport'),
    permitExpiresAt: optDate(body, 'permitExpiresAt') ?? null,
    active: bool(body, 'active', true),
  };
  const [row] = await db.insert(companies).values(values).returning();
  return row;
}

export async function updateCompany(id: string, body: Body) {
  const patch: Record<string, unknown> = {};
  if ('name' in body) patch.name = reqStr(body, 'name');
  if ('permitNumber' in body) patch.permitNumber = reqStr(body, 'permitNumber');
  if ('permitType' in body) patch.permitType = optStr(body, 'permitType') ?? 'expendio';
  if ('state' in body) patch.state = reqStr(body, 'state');
  if ('municipality' in body) patch.municipality = reqStr(body, 'municipality');
  if ('monthlyVolumeLiters' in body) patch.monthlyVolumeLiters = reqInt(body, 'monthlyVolumeLiters');
  if ('hasDiesel' in body) patch.hasDiesel = bool(body, 'hasDiesel');
  if ('hasOwnTransport' in body) patch.hasOwnTransport = bool(body, 'hasOwnTransport');
  if ('permitExpiresAt' in body) patch.permitExpiresAt = optDate(body, 'permitExpiresAt') ?? null;
  if ('active' in body) patch.active = bool(body, 'active');

  if (Object.keys(patch).length === 0) throw new ApiError(400, 'Nada que actualizar');

  const [row] = await db.update(companies).set(patch).where(eq(companies.id, id)).returning();
  if (!row) throw new ApiError(404, 'Empresa no encontrada');
  return row;
}

export async function deleteCompany(id: string) {
  const [row] = await db.delete(companies).where(eq(companies.id, id)).returning();
  if (!row) throw new ApiError(404, 'Empresa no encontrada');
  return row;
}
