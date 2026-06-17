import { asc, eq, sql } from 'drizzle-orm';
import { SOURCES } from '@sentinel/core';
import { db, sources, documents } from '@sentinel/db';
import { ApiError } from './companies.js';

type Body = Record<string, unknown>;

/** Source codes that ship with a crawler module (kept in sync with agent/src/crawlers). */
const CRAWLER_CODES = new Set(Object.keys(SOURCES));

const CODE_RE = /^[a-z][a-z0-9_-]*$/;

function reqStr(body: Body, key: string): string {
  const v = body[key];
  if (typeof v !== 'string' || v.trim() === '') throw new ApiError(400, `«${key}» es obligatorio`);
  return v.trim();
}

function reqCode(body: Body): string {
  const code = reqStr(body, 'code').toLowerCase();
  if (!CODE_RE.test(code))
    throw new ApiError(400, '«code» debe ser minúsculas, empezar con letra y usar solo a-z, 0-9, «-» o «_»');
  return code;
}

function bool(body: Body, key: string, fallback = false): boolean {
  const v = body[key];
  return v === undefined ? fallback : Boolean(v);
}

export async function listSources() {
  const rows = await db
    .select({
      id: sources.id,
      code: sources.code,
      name: sources.name,
      baseUrl: sources.baseUrl,
      enabled: sources.enabled,
      status: sources.status,
      lastScanAt: sources.lastScanAt,
      lastError: sources.lastError,
      createdAt: sources.createdAt,
      documentCount: sql<number>`count(${documents.id})::int`,
    })
    .from(sources)
    .leftJoin(documents, eq(documents.sourceId, sources.id))
    .groupBy(sources.id)
    .orderBy(asc(sources.name));

  return rows.map((s) => ({
    ...s,
    lastScanAt: s.lastScanAt?.toISOString() ?? null,
    createdAt: s.createdAt.toISOString(),
    hasCrawler: CRAWLER_CODES.has(s.code),
  }));
}

/** The crawler-backed sources known to the system, with whether one already exists. */
export async function sourceCatalog() {
  const existing = new Set((await db.select({ code: sources.code }).from(sources)).map((r) => r.code));
  return Object.values(SOURCES).map((s) => ({
    code: s.code,
    name: s.name,
    baseUrl: s.baseUrl,
    taken: existing.has(s.code),
  }));
}

export async function createSource(body: Body) {
  const values = {
    code: reqCode(body),
    name: reqStr(body, 'name'),
    baseUrl: reqStr(body, 'baseUrl'),
    enabled: bool(body, 'enabled', true),
  };
  const [row] = await db.insert(sources).values(values).returning();
  return row;
}

export async function updateSource(code: string, body: Body) {
  // code is immutable: it binds the row to its crawler module.
  const patch: Record<string, unknown> = {};
  if ('name' in body) patch.name = reqStr(body, 'name');
  if ('baseUrl' in body) patch.baseUrl = reqStr(body, 'baseUrl');
  if ('enabled' in body) patch.enabled = bool(body, 'enabled');

  if (Object.keys(patch).length === 0) throw new ApiError(400, 'Nada que actualizar');

  const [row] = await db.update(sources).set(patch).where(eq(sources.code, code)).returning();
  if (!row) throw new ApiError(404, 'Fuente no encontrada');
  return row;
}

export async function deleteSource(code: string) {
  const [row] = await db.delete(sources).where(eq(sources.code, code)).returning();
  if (!row) throw new ApiError(404, 'Fuente no encontrada');
  return row;
}
