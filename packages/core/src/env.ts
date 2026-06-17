import { existsSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';

let loaded = false;

/**
 * Loads the repo-root .env into process.env (without overriding existing vars).
 * Walks up from cwd so it works from any workspace directory.
 */
export function loadEnv(): void {
  if (loaded) return;
  loaded = true;

  let dir = process.cwd();
  while (true) {
    const candidate = join(dir, '.env');
    if (existsSync(candidate) && existsSync(join(dir, 'pnpm-workspace.yaml'))) {
      parseInto(candidate);
      return;
    }
    const parent = dirname(dir);
    if (parent === dir) return;
    dir = parent;
  }
}

function parseInto(path: string): void {
  const content = readFileSync(path, 'utf8');
  for (const line of content.split('\n')) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#')) continue;
    const eq = trimmed.indexOf('=');
    if (eq === -1) continue;
    const key = trimmed.slice(0, eq).trim();
    const value = trimmed.slice(eq + 1).trim();
    if (!(key in process.env)) process.env[key] = value;
  }
}

/** Returns the repo root directory (the one containing pnpm-workspace.yaml). */
export function repoRoot(): string {
  let dir = process.cwd();
  while (true) {
    if (existsSync(join(dir, 'pnpm-workspace.yaml'))) return dir;
    const parent = dirname(dir);
    if (parent === dir) return process.cwd();
    dir = parent;
  }
}
