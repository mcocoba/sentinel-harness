# Sentinel — MVP "Sentinel Harness"

Inteligencia regulatoria para expendio de combustibles: un crawler consume fuentes oficiales (DOF, SAT), todo documento se archiva con evidencia inmutable y se embebe en un RAG local (Postgres + pgvector), y un agente orquestador multi-modelo —que se auto-valida de forma exigente— dictamina por empresa: **"la empresa X debe hacer Y antes del Z"**. Cada paso del proceso es visible en un dashboard de observabilidad.

Documentos del proyecto: [prd-v2.md](./prd-v2.md) · [plan_2.md](./plan_2.md) (fuente de verdad del progreso — las 3 fases ✅).

---

## Requisitos

| Qué | Versión |
|---|---|
| Node.js | ≥ 22 |
| pnpm | ≥ 10 |
| Docker | con Docker Compose (para Postgres + pgvector) |

## Setup (primera vez)

```bash
# 1. Dependencias
pnpm install
pnpm --filter @sentinel/agent exec playwright install chromium   # navegador para el crawler

# 2. Variables de entorno
cp .env.example .env          # los defaults funcionan tal cual (modo offline)

# 3. Base de datos (Postgres 16 + pgvector en el puerto 5433)
pnpm db:up
pnpm db:migrate
pnpm seed                     # fuentes (DOF, SAT) + 3 empresas demo

# 4. (opcional, requiere red) refrescar los fixtures del DOF con la edición del día
pnpm capture:dof
```

> El repo ya incluye fixtures reales capturados del DOF y del SAT, así que **todo corre offline** desde el primer momento.

## Correr todo

```bash
pnpm dev
```

Levanta los tres procesos:

| Proceso | URL / función |
|---|---|
| `web` | http://localhost:3000 — dashboard de observabilidad |
| `api` | http://localhost:4001 — endpoints read-only + triggers |
| `worker` | pg-boss: cron `daily-scan` + jobs `ingest-document` y `analyze-document` |

También se pueden correr por separado: `pnpm dev:web`, `pnpm dev:api`, `pnpm worker`.

## El recorrido de la demo

1. **http://localhost:3000** — clic en **"▶ ejecutar scan"**: el crawler lee DOF + SAT (fixtures por default), archiva snapshots inmutables y alimenta el RAG. Los contadores avanzan en vivo.
2. En *documentos recientes*, clic en **"▶ analizar"** sobre cualquier documento: el orquestador levanta sus sub-agentes (classifier → risk-analyst → judge → applicability-matcher × empresa).
3. **/runs** → entra a la corrida: árbol de sub-agentes, timeline de pasos, validaciones con badge ✔/✖/⚠, llamadas LLM desplegables y **las citas resaltadas dentro del texto fuente archivado**.
4. **/verdicts** — el resultado núcleo: semáforo por empresa con acción recomendada, deadline, cita y confianza.
5. **/llm** — analítica multi-modelo: llamadas, tokens, latencia y costo USD por proveedor/modelo/rol.

### Demo desde el REPL (equivalente por consola)

```bash
pnpm repl                       # interactivo; o en una línea:
pnpm repl 'run daily-scan'      # scan multi-fuente (acepta: run daily-scan sat | --live)
pnpm repl 'show documents'
pnpm repl 'run analyze <externalId|docId>'
pnpm repl 'replay run last'     # árbol + pasos + validaciones + costos
pnpm repl 'show verdicts'
pnpm repl 'show companies'
pnpm repl 'inject document <ruta.html> --titulo "Mi documento"'
```

Documento de prueba incluido (la obligación solo aplica a quien transporta combustible propio — solo Celaya debe recibir "aplica"):

```bash
cd agent
pnpm exec tsx src/repl/index.ts 'inject document fixtures/tests/acuerdo-transporte-propio.html --titulo "Acuerdo de traslado de combustible propio"'
pnpm exec tsx src/repl/index.ts 'run analyze <externalId que imprime el inject>'
```

Verificación negativa (una cita falsificada debe hacer **fallar** la corrida en `citation-grounding`):

```bash
pnpm exec tsx src/repl/index.ts 'inject document fixtures/tests/cita-falsificada.html --titulo "Prueba de cita falsificada"'
pnpm exec tsx src/repl/index.ts 'run analyze <externalId>'   # → Run FAILED
```

## Modos de LLM

| Modo | Cómo | Qué hace |
|---|---|---|
| **mock** (default) | `LLM_MODE=mock` | Harness 100% offline y determinista — demo y CI sin API keys ni red |
| **live** | `LLM_MODE=live` + keys | Routing por rol real: `orchestration→anthropic:claude-sonnet-4-6`, `classification→openai:gpt-4o-mini`, `analysis→openai:gpt-4o`, `validation→anthropic:claude-haiku-4-5` (judge en proveedor **distinto** al análisis, a propósito) |

Cambiar un modelo = 1 línea: por env `MODEL_ANALYSIS="lmstudio:qwen2.5-14b-instruct"` (o `MODEL_ROUTING='{"validation":"..."}'`), o editando el default en `packages/llm/src/routing.ts`. Para LM Studio basta tenerlo sirviendo en `http://localhost:1234/v1` (configurable con `LMSTUDIO_BASE_URL`). Embeddings: `EMBEDDINGS_PROVIDER=mock|openai|lmstudio`.

## Estructura

```text
sentinel/
├── web/                  # Next.js + Tailwind — dashboard (/, /runs, /llm, /verdicts)
├── api/                  # Hono :4001 — status, runs, analytics, verdicts, triggers
├── agent/
│   ├── src/crawlers/     # 1 archivo por fuente (dof.ts, sat.ts) — agregar fuente = 1 archivo
│   ├── src/harness/      # registry, prompt generado del catálogo, runner
│   ├── src/agents/       # 1 archivo por sub-agente (orchestrator, classifier, …)
│   ├── src/tools/        # 1 archivo por tool (7)
│   ├── src/validators/   # 1 archivo por validador (6) — agregar validador = 1 archivo
│   ├── src/repl/         # consola de operación
│   ├── src/worker.ts     # pg-boss: cron + jobs
│   └── fixtures/         # DOF/SAT reales + documentos de prueba
├── packages/
│   ├── db/               # Drizzle + pgvector (11 tablas), migraciones, seed
│   ├── llm/              # router multi-proveedor + instrumentación + precios
│   └── core/             # schemas Zod, storage de evidencia, constantes
└── data/storage/         # snapshots inmutables content-addressed (gitignored)
```

## Comandos útiles

```bash
pnpm db:up / db:down      # levantar / tirar Postgres
pnpm db:generate          # generar migración desde el schema Drizzle
pnpm db:migrate           # aplicar migraciones
pnpm seed                 # fuentes + empresas (idempotente)
pnpm trigger              # encolar un daily-scan inmediato (worker corriendo)
pnpm capture:dof [n]      # congelar fixtures reales del DOF (requiere red)
pnpm typecheck            # tsc en los 6 workspaces
```

## Solución de problemas

- **La web muestra "No se pudo contactar a la API"** → la api no está corriendo (`pnpm dev:api`) o la DB está abajo (`pnpm db:up`).
- **El scan en vivo falla con error TLS** → es esperado que el DOF sirva una cadena de certificados incompleta; el crawler ya corre chromium con `--ignore-certificate-errors`. Verifica red/VPN.
- **`run analyze` falla en `citation-grounding`** → es el diseño: alguna cita del modelo no existe verbatim en el texto archivado. En modo live, revisa el modelo del rol `analysis`.
- **Puerto 5433 ocupado** → cambia el mapeo en `docker-compose.yml` y `DATABASE_URL` en `.env`.
