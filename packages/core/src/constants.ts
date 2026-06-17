export interface SourceDef {
  code: string;
  name: string;
  baseUrl: string;
}

export const SOURCES: Record<string, SourceDef> = {
  dof: {
    code: 'dof',
    name: 'Diario Oficial de la Federación',
    baseUrl: 'https://www.dof.gob.mx',
  },
  sat: {
    code: 'sat',
    name: 'SAT — Controles Volumétricos',
    baseUrl: 'https://www.sat.gob.mx/minisitio/ControlesVolumetricos',
  },
  demo: {
    code: 'demo',
    name: 'DOF Demo — fuente controlada',
    // The live value lives in sources.base_url and is edited from the sources
    // admin (/fuentes); point it at a new page to simulate a regulatory change.
    baseUrl: 'https://manuelcocoba.com/dof_no_cambios',
  },
};

export const QUEUES = {
  DAILY_SCAN: 'daily-scan',
  INGEST_DOCUMENT: 'ingest-document',
  ANALYZE_DOCUMENT: 'analyze-document',
} as const;

// Chunking parameters (deterministic — same text always yields same chunks)
export const CHUNK_TARGET_CHARS = 1200;
export const CHUNK_MAX_CHARS = 1600;
export const CHUNK_OVERLAP_CHARS = 200;

// Fixed pgvector dimension: native size of OpenAI text-embedding-3-small.
// Mock emits this exactly; smaller local models are zero-padded to fit.
export const EMBEDDING_DIMENSIONS = 1536;

export const EMBED_BATCH_SIZE = 64;

// Worker liveness: the worker writes a heartbeat on this interval; the API treats
// the worker as down once the last beat is older than STALE (3 missed beats).
export const WORKER_HEARTBEAT_MS = 5_000;
export const WORKER_HEARTBEAT_STALE_MS = 15_000;
