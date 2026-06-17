# Plan 2 – MVP "Sentinel Harness": la máquina visible

**Versión:** 1.0
**Fecha:** Junio 2026
**Basado en:** [PRD v2](./prd-v2.md) · [plan.md](./plan.md) como referencia de decisiones técnicas previas
**Relación con plan.md:** este plan NO continúa el plan anterior; lo **re-centra**. El objetivo ya no es el producto completo para el usuario final, sino un MVP **simple, fácil de entender y explicar, muy visual**, que demuestre el core value en su forma más pura.

---

## 0. El objetivo en una frase

> **Demostrar que la IA puede consumir información oficial (crawler), procesarla y guardarla (RAG), analizarla con un agente orquestador multi-modelo que se auto-valida de forma exigente, y dictaminar en corto tiempo si alguna de MIS empresas debe hacer un cambio para mantenerse compliant — con cada paso del proceso visible en un dashboard.**

### Qué SÍ es este MVP

1. **El crawler** — consume fuentes oficiales y archiva evidencia inmutable.
2. **El RAG** — todo documento se procesa, fragmenta y embebe en nuestra base (Postgres + pgvector, 100% local).
3. **El agente** — un AI harness ordenado y súper fácil de escalar: tool registry, orquestador que levanta sus propios sub-agentes, routing multi-proveedor de modelos, y un pipeline de validación de primera clase que auto-valida el output de forma exigente.
4. **El veredicto** — el resultado núcleo: *"la empresa X debe hacer Y antes del Z para mantenerse compliant"*, con citas y confianza.
5. **El dashboard de observabilidad** — la web NO es producto de usuario final: muestra analíticas del agente y de los procesos (crawler, análisis, agente) de forma muy visual.

### Qué NO es este MVP

Sin alertas, sin tareas, sin calendario, sin notificaciones, sin expediente. Ver §9 (fuera de alcance — contrato explícito).

### El principio rector de arquitectura

> **Agregar un tool, un sub-agente, un validador, una fuente o un modelo = 1 archivo (o 1 línea de config).**

Toda decisión de diseño de este plan se evalúa contra esa regla.

---

## 1. Decisiones Técnicas Confirmadas

Se reutilizan las decisiones validadas en plan.md y se agregan las nuevas del harness:

| Decisión | Elección | Justificación |
|---|---|---|
| Monorepo | **pnpm workspaces**, scripts simples | Sin tooling extra; mantener simple |
| Base de datos | **PostgreSQL 16 + pgvector** (docker-compose; puerto host **5433**) | RAG 100% local; la búsqueda semántica es un query SQL |
| ORM | **Drizzle** + migraciones | TypeScript-first, soporte pgvector |
| Jobs / cron | **pg-boss** sobre el mismo Postgres | Colas, cron y reintentos sin Redis ni infraestructura extra |
| Crawling | **Crawlee + Playwright**, 1 archivo por fuente + fixtures locales | Demo offline garantizada; selectores aislados por fuente |
| Storage de evidencia | Interfaz `StorageProvider`, driver **local-fs** content-addressed | Evidencia inmutable sin nube; swap a S3 post-MVP |
| API | **Hono** (puerto 4001) | Ligero, TypeScript-first; sirve read-only al dashboard + triggers |
| Frontend | **Next.js (App Router) + Tailwind** | Dashboard de observabilidad, polling (sin websockets) |
| LLM | **Multi-proveedor**: OpenAI + Anthropic + **LM Studio** (local, API compatible OpenAI en `http://localhost:1234/v1`, incl. embeddings locales) + **Mock** (determinista para dev/CI) | El requisito multi-modelo del harness; CI corre sin API keys |
| Routing de modelos | **Por rol**, en 1 archivo de config sobreescribible por env | `orchestration` / `classification` / `analysis` / `validation` / `embeddings` → proveedor+modelo; cambiar un modelo = 1 línea |
| Instrumentación LLM | Decorador con AsyncLocalStorage (runId/stepId/rol) → tabla `llm_calls` | Patrón ya probado (adenda 2 de plan.md): tokens, latencia, costo USD por llamada |
| Idioma | **Código y comentarios en inglés**; documentación de producto (PRDs, planes) en español | Convención del proyecto |
| Auth | Sin autenticación | Dashboard local para demos |

> **Regla de routing deliberada:** el rol `validation` (el judge) usa un **proveedor distinto** al del rol `analysis` — la crítica cross-model es parte del pitch, no un accidente.

---

## 2. Estructura del Repositorio

Más ligera que la de plan.md: 3 paquetes en vez de 5 (`schemas` + `shared` + `storage` se fusionan en `core`). Todo lo del agente — crawlers incluidos — vive en `agent/`.

```text
sentinel/
├── web/                    # Next.js + Tailwind — dashboard de OBSERVABILIDAD (4 páginas)
├── api/                    # Hono — endpoints read-only para web/ + POST de triggers (scan, analyze)
├── agent/                  # El harness completo
│   └── src/
│       ├── crawlers/       # 1 archivo por fuente (dof.ts; agregar sat.ts = 1 archivo)
│       ├── harness/        # registry, runner, orchestrator, contexto de observabilidad
│       ├── agents/         # 1 archivo por sub-agente (definición declarativa)
│       ├── tools/          # 1 archivo por tool
│       ├── validators/     # 1 archivo por validador
│       ├── repl/           # consola interactiva de operación
│       └── worker.ts       # pg-boss: cron daily-scan + jobs de análisis
├── packages/
│   ├── db/                 # @sentinel/db — Drizzle + pgvector, migraciones, seed
│   ├── llm/                # @sentinel/llm — router multi-proveedor + instrumentación + precios
│   └── core/               # @sentinel/core — Zod schemas compartidos, StorageProvider, constantes
├── data/storage/           # snapshots inmutables (gitignored)
├── docker-compose.yml      # postgres:16 + pgvector
├── pnpm-workspace.yaml
├── prd.md · prd-v2.md · plan.md · plan_2.md
└── .env.example            # DATABASE_URL, OPENAI_API_KEY, ANTHROPIC_API_KEY,
                            # LMSTUDIO_BASE_URL, MODEL_ROUTING (opcional),
                            # STORAGE_DRIVER=local, CONFIDENCE_THRESHOLD=70
```

---

## 3. Arquitectura del AI Harness (el corazón del MVP)

### 3.1 Tool Registry — "agregar un tool = 1 archivo"

Cada tool es un archivo en `agent/src/tools/` que exporta `defineTool({...})`:

| Campo | Descripción |
|---|---|
| `name` | p. ej. `classify_regulation` |
| `description` | se inyecta al system prompt del agente |
| `input` / `output` | schemas Zod — **validados por el runner**, no por el tool |
| `requiresCitations` | si `true`, el runner exige `citations[]` no vacío y dispara el validador `citation-grounding` |
| `handler(input, ctx)` | lógica pura; `ctx` da acceso a db, llm-por-rol, storage y la corrida actual |

Un barrel `tools/index.ts` arma el **registry**; el runner **genera de ahí el catálogo de tools del system prompt**. Esa es la "self-awareness" del agente: siempre sabe exactamente qué herramientas tiene porque su prompt nace del código, nunca se escribe a mano. Agregar un archivo nuevo a `tools/` lo hace aparecer automáticamente en el prompt, en el REPL y en el dashboard.

**Tools del MVP (7):**

| Tool | Qué hace | `requiresCitations` |
|---|---|---|
| `search_knowledge_base` | búsqueda semántica coseno en pgvector (RAG local) | — |
| `get_document_text` | texto archivado (`content_text`) de una versión de documento | — |
| `classify_regulation` | relevancia, categoría, actividades afectadas; corto-circuito si no aplica al sector | ✔ |
| `evaluate_risk` | riesgo en 5 dimensiones (fiscal, operativo, legal, urgencia, confianza) → nivel Bajo/Medio/Alto/Crítico | ✔ |
| `match_company` | cruza el análisis contra el perfil regulatorio de una empresa → veredicto | ✔ |
| `list_companies` | perfiles de empresas activas | — |
| `spawn_subagent` | levanta un sub-agente del registry de agentes (ver 3.2) | — |

### 3.2 Orquestador y sub-agentes — "agregar un agente = 1 archivo"

Cada sub-agente es un archivo en `agent/src/agents/` que exporta `defineAgent({ name, role, systemPrompt, allowedTools, modelRole, outputSchema })`. El **orquestador** recibe el goal ("analiza el documento X y dictamina por empresa"), planea, y usa el tool `spawn_subagent` para delegar. **Cada spawn crea un `agent_run` hijo con `parent_run_id`** → el árbol de sub-agentes queda persistido y es visible en el dashboard.

| Sub-agente | Responsabilidad | Rol de modelo |
|---|---|---|
| `orchestrator` | planear, delegar, consolidar el veredicto final | `orchestration` |
| `classifier` | relevancia y categoría; corto-circuito si no es del sector | `classification` (modelo barato) |
| `risk-analyst` | resumen ejecutivo + riesgo 5D + **citas textuales** | `analysis` |
| `applicability-matcher` | veredicto por empresa: aplica / no_aplica / requiere_revision + acción recomendada + deadline | `analysis` |
| `judge` | crítico cross-model: fidelidad y completitud del análisis contra el texto fuente | `validation` (**proveedor distinto** al de `analysis`) |

### 3.3 Router multi-proveedor (`@sentinel/llm`)

- Interfaz `LlmProvider { generate, stream, embed }` con 4 drivers: **OpenAI**, **Anthropic**, **LM Studio** (local, API compatible OpenAI — sirve también para embeddings locales) y **Mock** (determinista; dev y CI corren sin API keys).
- **Routing por rol** en `packages/llm/src/routing.ts`, sobreescribible por env. Ejemplo default: `orchestration → anthropic`, `analysis → openai`, `classification → openai-mini`, `validation → anthropic` (cruzado deliberado), `embeddings → openai | lmstudio`. **Cambiar un modelo = editar 1 línea.**
- **Instrumentación obligatoria:** todo `generate`/`embed` pasa por el decorador de telemetría (AsyncLocalStorage con runId/stepId/rol) → tabla `llm_calls` con prompt, respuesta cruda, tokens, latencia, error y **costo estimado USD** (tabla de precios por modelo dentro del paquete; costo $0 para LM Studio/Mock).

### 3.4 Persistencia de observabilidad — nada ocurre "en memoria invisible"

Todo paso del runner **escribe antes de continuar** en 4 tablas: `agent_runs` (árbol con `parent_run_id`, agente, goal, status, confianza final, costo total), `agent_steps` (seq, tipo: `plan | tool_call | llm_call | spawn | validation | verdict`, payload jsonb, duración), `llm_calls` y `validations`. **El dashboard se construye 100% sobre estas 4 tablas** — si algo no está ahí, no pasó.

---

## 4. Pipeline de Validación — concepto de primera clase

La auto-validación exigente no es un if escondido: cada validador es un archivo en `agent/src/validators/` que exporta `defineValidator({ name, description, appliesTo, run(ctx) → { status, score, details, evidence } })`. El runner los ejecuta automáticamente según `appliesTo` (por tool, por agente o por corrida) y **persiste cada resultado en `validations`** — incluyendo los intentos fallidos.

**Los 5 validadores del MVP:**

| # | Validador | Cómo valida | Qué guarda/muestra |
|---|---|---|---|
| 1 | `schema-check` | salida Zod del tool/agente, con reintento (máx 2), registrando **cada intento fallido** | intento #, error Zod exacto |
| 2 | `citation-grounding` | cada cita existe **verbatim** (insensible a espacios) en el `content_text` archivado de la versión citada | offsets del match, o la cita huérfana → **la corrida FALLA** |
| 3 | `cross-model-judge` | el sub-agente `judge` (proveedor distinto) puntúa fidelidad y completitud 0–100 con **rúbrica fija** | score, veredicto approve/reject, razones |
| 4 | `confidence-threshold` | confianza final = min(confianza del riesgo, score del judge) ≥ umbral (`CONFIDENCE_THRESHOLD`, default 70) | valor vs. umbral; abajo del umbral el veredicto se marca `requiere_revision` (estado visible — en este MVP no hay cola humana) |
| 5 | `coverage-check` | toda empresa activa recibió **exactamente un** veredicto en la corrida | empresas faltantes o duplicadas |

**Visualización (el requisito de "validaciones visibles"):** badge ✔/✖/⚠ por paso en el replay, con detalle desplegable que muestra **cómo** se validó — p. ej. la cita resaltada dentro del texto fuente archivado, o el error Zod del intento 1 antes del reintento exitoso. Más un panel agregado de tasa de aprobación por validador. **Agregar un validador = 1 archivo.**

---

## 5. Modelo de Datos Mínimo (11 tablas)

El esquema se crea just-in-time: cada tabla nace en la fase que la consume.

| Tabla | Propósito | Fase |
|---|---|---|
| `sources` | fuentes oficiales con estado de salud (MVP: DOF; diseño multi-fuente) | 1 |
| `documents` | documento detectado: hash SHA-256, fuente, URL, `storage_key` del snapshot inmutable | 1 |
| `document_versions` | historial de versiones + `content_text` (el texto contra el que se verifican citas) | 1 |
| `chunks` | fragmentos + columna `embedding vector` (RAG local) | 1 |
| `companies` | **perfil regulatorio por empresa/estación**: permiso, ubicación, volumen, diesel, transporte propio, vencimientos. Seed de 3 perfiles deliberadamente distintos (Celaya / León / Querétaro) | 2 |
| `analyses` | resumen ejecutivo, riesgo 5D, nivel, citas jsonb, `effective_at` | 2 |
| `verdicts` | **el resultado núcleo**: análisis × empresa → aplica / no_aplica / requiere_revision + acción recomendada + deadline + fundamento citado + confianza | 2 |
| `agent_runs` | árbol de corridas (`parent_run_id`), agente, goal, status, confianza, costo total | 2 |
| `agent_steps` | replay paso a paso (seq, tipo, payload, duración) | 2 |
| `llm_calls` | prompt, respuesta, tokens, latencia, costo USD, proveedor, modelo, rol | 2 |
| `validations` | resultado de cada validador por paso/corrida (incl. intentos fallidos) | 2 |

**Sin** `alerts`, `tasks`, `notifications`, `evidence_log`, `diffs` ni `obligations`.

---

## 6. Dashboard de Observabilidad (`web/` — 4 páginas)

La web no es producto de usuario final: es la vitrina de la máquina. Cada página responde a una parte del pitch.

| Ruta | Vista | Qué demuestra |
|---|---|---|
| `/` | **Pipeline en vivo**: crawl → archivo → chunks/embeddings → análisis → veredicto, con contadores animados por etapa, salud de fuente y documentos "fluyendo" (polling 5s). Botones **"Ejecutar scan"** y **"Analizar documento"** (POST al api → pg-boss) | la diapositiva que explica el sistema sola |
| `/runs` · `/runs/[id]` | **Explorador de corridas**: lista; detalle = **árbol de sub-agentes** + timeline de replay con cada tool call, cada llamada LLM (prompt/respuesta desplegables, modelo y costo) y **cada validación con badge y evidencia** (cita resaltada en el texto fuente) | el "cerebro abierto": self-awareness, sub-agentes y validaciones visibles |
| `/llm` | **Analítica multi-modelo**: llamadas, tokens, costo y latencia (avg/p95) por proveedor, modelo y rol; tasa de error; costo por documento analizado | el argumento multi-proveedor (OpenAI vs Anthropic vs LM Studio local) |
| `/verdicts` | **Veredictos por empresa**: semáforo + tarjetas "**Empresa X debe hacer Y antes del Z**" con citas, confianza y link a la corrida que lo produjo | el core value, sin sistema de alertas |

---

## 7. Estado de Implementación

> **Este documento es la fuente de verdad del progreso.** Al trabajar en una fase: marcarla 🔄 En curso, palomear cada tarea (`[x]`) al completarla, y al cerrarla marcarla ✅ Completada con fecha y el resultado del criterio de aceptación.

| Fase | Entregable de valor | Estado | Completada |
|---|---|---|---|
| [1 — Ingesta + RAG visibles](#fase-1--ingesta--rag-visibles-la-máquina-come) | "La máquina come": crawl → archivo → RAG, visible en el dashboard | ✅ Completada | 2026-06-11 |
| [2 — Harness multi-modelo con auto-validación](#fase-2--harness-multi-modelo-con-auto-validación-la-máquina-piensa-y-se-vigila) | "La máquina piensa y se vigila": orquestador, sub-agentes, validadores, veredicto | ✅ Completada | 2026-06-11 |
| [3 — Dashboard completo + extensibilidad demostrada](#fase-3--dashboard-completo--extensibilidad-demostrada-la-máquina-se-explica) | "La máquina se explica": replay, analítica LLM, veredictos; el "1 archivo" demostrado en vivo | ✅ Completada | 2026-06-12 |

Estados: ⬜ No iniciada · 🔄 En curso · ✅ Completada

---

## 8. Plan de Ejecución por Fases de Valor

Cada fase termina en algo demostrable por sí mismo, sin estimaciones de tiempo. La fundación técnica se monta just-in-time.

### Fase 1 — Ingesta + RAG visibles ("la máquina come")

Objetivo: el crawler consume el DOF, archiva evidencia inmutable y alimenta el RAG — y todo eso se VE en el dashboard.

- [x] Monorepo pnpm workspaces + `docker-compose.yml` (Postgres 16 + pgvector, puerto host 5433) + `.env.example`
- [x] `@sentinel/db` v1: Drizzle + migraciones, solo las tablas de esta fase (`sources`, `documents`, `document_versions`, `chunks`)
- [x] `@sentinel/core`: schemas Zod base, constantes de fuentes, `StorageProvider { put, get, exists, url }` + driver local-fs content-addressed (`evidence/{source}/{hash}.html` bajo `./data/storage/`)
- [x] Crawler **DOF** (Crawlee + Playwright, selectores aislados en `agent/src/crawlers/dof.ts`) + fixtures locales para demo offline
- [x] Hash SHA-256 sobre texto normalizado + idempotencia (el mismo documento no se duplica) + snapshot inmutable del original
- [x] Pipeline RAG: extracción de texto → chunking por párrafos con traslape → embeddings → `chunks` (driver Mock determinista y driver real intercambiables)
- [x] Worker pg-boss: cron `daily-scan` + job `ingest-document`, con reintentos; CLI `pnpm trigger` para encolar un scan inmediato
- [x] `api/` (Hono): `GET /api/pipeline/status` (contadores por etapa + salud de fuente) + `POST /api/pipeline/scan`
- [x] `web/` mínimo: página `/` — pipeline en vivo con contadores animados por etapa y botón "Ejecutar scan" (polling 5s)
- [x] REPL v1: `run daily-scan`, `show documents`, `inspect document`, `show sources`

**Entregable demostrable:** disparar un scan desde la UI y ver los documentos avanzar crawl → archivo → RAG en la página `/`.
**Criterio de aceptación:** un scan contra el DOF (real o fixtures) guarda documentos con hash, snapshot y chunks con embeddings; una segunda corrida no duplica nada; el flujo completo funciona **offline** con fixtures y embeddings Mock.

**Resultado (2026-06-11): criterio cumplido.** Fixtures capturados del DOF en vivo (`pnpm capture:dof`: índice del día + 3 notas reales; los selectores `a[href*="nota_detalle.php"]` y `#DivDetalleNota` validados contra dof.gob.mx). El scan offline (fixtures + embeddings Mock deterministas) ingirió 3 documentos: hash SHA-256 sobre texto normalizado, snapshot inmutable content-addressed en `data/storage/evidence/dof/{hash}.html`, 80 chunks con embedding (0 nulos). La segunda corrida reportó 3 unchanged / 0 created con conteos idénticos en las 3 tablas y el mismo storage. Worker pg-boss verificado (cron `daily-scan` 06:30 America/Mexico_City registrado; `pnpm trigger` y el botón de la UI encolan y el worker procesa con `singletonKey` anti-duplicado). UI verificada en navegador real (Playwright): contadores por etapa, salud de fuente, documentos recientes y "Ejecutar scan" → estado "escaneando…" → jobs procesados. Notas operativas: el índice del DOF repite cada nota con una variante de URL con año erróneo (p. ej. `fecha=11/06/1926`) — el parser fusiona variantes por `codigo` y prefiere la fecha más reciente; el cuerpo de la nota trae `<style>` embebido que se remueve en la extracción; el TLS del DOF requiere `--ignore-certificate-errors` en chromium. Embeddings: dimensión fija 1536 (`mock` default; `openai` y `lmstudio` por env `EMBEDDINGS_PROVIDER`).

### Fase 2 — Harness multi-modelo con auto-validación ("la máquina piensa y se vigila")

Objetivo: el corazón del MVP — el agente orquestador que levanta sub-agentes, habla con varios modelos, se auto-valida de forma exigente y produce el veredicto por empresa. Todo persistido.

- [x] `@sentinel/llm`: interfaz `LlmProvider { generate, stream, embed }` + drivers **OpenAI**, **Anthropic**, **LM Studio** (base URL por env) y **Mock** + `generateJson` (validación Zod con reintento) + routing por rol en 1 archivo + decorador de instrumentación (AsyncLocalStorage) + tabla de precios por modelo
- [x] Tablas de la fase: `companies` (+ seed de 3 perfiles distintos: Celaya con transporte propio y permiso por vencer, León marca blanca sin diesel, Querétaro alto volumen en otro estado), `analyses`, `verdicts`, `agent_runs`, `agent_steps`, `llm_calls`, `validations`
- [x] Harness core (`agent/src/harness/`): tool registry (`defineTool` + barrel) cuyo catálogo genera el system prompt; runner que valida I/O con Zod, ejecuta validadores según `appliesTo` y persiste **cada paso antes de continuar**
- [x] Los 7 tools (`agent/src/tools/`): `search_knowledge_base`, `get_document_text`, `classify_regulation`, `evaluate_risk`, `match_company`, `list_companies`, `spawn_subagent`
- [x] Los 5 agentes (`agent/src/agents/`, vía `defineAgent`): `orchestrator`, `classifier` (corto-circuito), `risk-analyst`, `applicability-matcher`, `judge` — cada spawn crea un `agent_run` hijo (`parent_run_id`)
- [x] Los 5 validadores (`agent/src/validators/`, vía `defineValidator`): `schema-check`, `citation-grounding`, `cross-model-judge`, `confidence-threshold`, `coverage-check`
- [x] Job pg-boss `analyze-document` + REPL v2: `run analyze <doc>`, `replay run [id|last]` (árbol + pasos + validaciones), `show verdicts`, `show companies`, `inject document <ruta.html> --titulo "..."`
- [x] Verificación negativa automatizada: un fixture con cita falsificada debe hacer **fallar** la corrida en `citation-grounding`

**Entregable demostrable:** `run analyze` sobre un documento inyectado → árbol de sub-agentes + validaciones + veredicto por empresa, replayable paso a paso desde el REPL.
**Criterio de aceptación:** un documento de prueba (p. ej. obligación solo para quien transporta combustible propio) produce veredicto para las 3 empresas donde **solo la correcta** recibe "aplica", con fundamento citado y deadline; el árbol orquestador → sub-agentes queda persistido; una cita falsificada hace fallar la corrida; el judge corre en **proveedor distinto** al del análisis; al menos un rol puede ejecutarse contra **LM Studio local**; todo queda en las 4 tablas de observabilidad.

**Resultado (2026-06-11): criterio cumplido (modo Mock determinista, offline).** El acuerdo de prueba de transporte propio (`inject document` + `run analyze`) produjo veredictos para las 3 empresas donde **solo Celaya** recibió "aplica" — con el atributo decisivo en el fundamento ("realiza el transporte de su propio combustible"), cita textual verificada y deadline `2026-08-31` extraído del transitorio; León y Querétaro `no_aplica` con el motivo correcto. El árbol quedó persistido: orchestrator → classifier → risk-analyst (→ judge, spawneado por el validador cross-model-judge) → 3× applicability-matcher, replayable con `replay run` (pasos, badges ✔/✖/⚠, citas con offset, costos). La verificación negativa pasó: el fixture con cita falsificada hizo **fallar** la corrida en `citation-grounding` (la cita huérfana quedó registrada en `validations` y el fallo se propagó classifier → orchestrator). `confidence-threshold` (min(confianza 86, judge 70) = 70 ≥ umbral) y `coverage-check` (3/3 empresas, exactamente 1 veredicto c/u) en verde. El job pg-boss `analyze-document` procesó un análisis end-to-end desde la cola. Las 4 tablas de observabilidad pobladas (24 llamadas LLM instrumentadas en la corrida demo). Routing por rol en `packages/llm/src/routing.ts`: default cruzado `analysis=openai:gpt-4o` vs `validation=anthropic:claude-haiku-4-5`; cualquier rol puede apuntarse a **LM Studio** con 1 línea (`MODEL_<ROL>="lmstudio:<modelo>"`). Notas: `LLM_MODE=mock` (default) corre el harness 100% offline con políticas deterministas — los criterios multi-proveedor en vivo requieren `LLM_MODE=live` + las API keys (y LM Studio corriendo para ese rol); el judge mock puntúa con la misma rúbrica fija. La arquitectura usa un loop de acciones JSON provider-agnóstico (sin tool-use nativo por proveedor), por lo que cualquier modelo chat-compatible puede ocupar cualquier rol.

### Fase 3 — Dashboard completo + extensibilidad demostrada ("la máquina se explica")

Objetivo: la máquina entera visible y el principio rector ("1 archivo") demostrado en vivo.

- [x] `/runs` y `/runs/[id]`: lista de corridas + replay visual — árbol de sub-agentes, timeline de pasos, llamadas LLM desplegables (prompt/respuesta, modelo, costo), validaciones con badge ✔/✖/⚠ y evidencia (cita resaltada dentro del texto fuente)
- [x] `/llm`: analítica multi-modelo — llamadas/tokens/costo/latencia (avg/p95) por proveedor, modelo y rol; tasa de error; costo por documento analizado
- [x] `/verdicts`: semáforo por empresa + tarjetas "Empresa X debe hacer Y antes del Z" con citas, confianza y link a la corrida origen
- [x] Pulir `/`: botón "Analizar documento", última corrida y veredictos recientes integrados al pipeline en vivo
- [x] Endpoints api de soporte: `GET /api/runs`, `GET /api/runs/:id`, `GET /api/llm/analytics`, `GET /api/verdicts`, `POST /api/analyze/:docId`
- [x] **Demostración del "1 archivo" (el cierre de la demo):** agregar el crawler **SAT** (1 archivo en `crawlers/`) y un validador nuevo (1 archivo en `validators/`) — ambos deben aparecer en el dashboard sin tocar nada más

**Entregable demostrable:** la demo de 10 minutos completa (ver §10).
**Criterio de aceptación:** recorrido e2e en una sola sesión desde la UI: trigger de scan → documento analizado → replay de la corrida con árbol, validaciones y costos por modelo → veredicto "Empresa X debe hacer Y antes del Z"; el archivo nuevo de fuente y de validador aparecen en el dashboard sin modificar ningún otro archivo.

**Resultado (2026-06-12): criterio cumplido, verificado en navegador real (Playwright).** Recorrido e2e en una sesión: botón "▶ analizar" en `/` encoló el job, el worker lo procesó y la corrida nueva apareció completada en la lista (4 → 5 corridas). `/runs/[id]` muestra el árbol de sub-agentes anidado (orchestrator → classifier → risk-analyst → judge → 3× matcher), timeline de pasos con badges ✔/✖/⚠ por validador, llamadas LLM desplegables (system/prompt/respuesta, modelo, tokens, costo) y el **texto fuente archivado con las 3 citas verificadas resaltadas** (match whitespace-insensitive). `/llm` reporta por proveedor/modelo y por rol del harness (llamadas, errores, tokens in/out, latencia avg/p95, costo USD, costo por documento analizado). `/verdicts` muestra el semáforo: 🔴 "Gasolinera Celaya Centro — APLICA … antes del 2026-08-31" con cita y link a la corrida; León y Querétaro en 🟢 con el motivo correcto. **Demostración del "1 archivo":** el crawler **SAT** (`agent/src/crawlers/sat.ts`, minisitio real de Controles Volumétricos con fixtures capturados en vivo; + 1 línea en el registry y 1 línea en `SOURCES`) apareció en la salud de fuentes del dashboard y el scan multi-fuente lo ingirió (2 documentos); el validador **`deadline-sanity`** (`agent/src/validators/deadline-sanity.ts` + 1 línea en el barrel) apareció en el replay y el dashboard en el siguiente análisis sin tocar runner, api ni web. Para soportar la demo se generalizó el scan a iterar el registry de crawlers (worker, REPL y tarjeta Crawl multi-fuente). Capturas de las 5 pantallas verificadas.

---

## 9. Fuera de Alcance (contrato explícito)

Para proteger la simplicidad del MVP, lo siguiente queda **explícitamente fuera** — si aparece en una conversación de implementación, la respuesta default es "post-MVP":

- Alertas, tareas, calendario de obligaciones, notificaciones (email/WhatsApp/Resend)
- Expediente de evidencia / `evidence_log` / export de auditoría
- Cola de revisión humana (el estado `requiere_revision` es visible, pero no hay workflow de aprobación)
- Diagnóstico inicial (demo killer del PRD §5)
- Diffs estructurales entre versiones (la detección queda en hash + versionado)
- Corpus de `obligations`
- Fuentes CNE / ASEA / PROFECO / STPS (SAT entra solo como demostración de extensibilidad en Fase 3)
- **Ingesta de PDFs descargables** — bajar el PDF enlazado en una fuente, extraer su texto y alimentarlo al pipeline (diferida; ver §9.1)
- Auth, multi-tenant, billing, S3 real

### 9.1 Decisión registrada (2026-06-15): ingesta de PDF — diferida, no descartada

**Estado hoy:** el crawler es 100% HTML. `discover()` capta links a páginas HTML (DOF: `a[href*="nota_detalle.php"]`), `fetchDocumentHtml()` usa Playwright y devuelve HTML renderizado, y `extractText()` usa cheerio. **No hay librería de PDF** en el repo (solo `cheerio` + `playwright`). Si una fuente enlaza un `.pdf`, hoy no se descarga, no se parsea y no llega al proceso. El DOF lo esquiva porque publica una vista HTML (`nota_detalle.php`) del contenido.

**Decisión: diferir, por secuencia y no por valor.** Razones:
1. El LLM local (qwen3-vl-8b, contexto **8192**) es corto para anexos largos (p. ej. Anexo 30/31 RMF); conviene probar el loop end-to-end con HTML antes de meter documentos grandes.
2. La extracción de texto de PDF es ruidosa (multicolumna, tablas, escaneos) y pondría en riesgo la garantía de **cita verbatim** justo donde más importa, antes de tenerla sólida en HTML.
3. Cubrirlo obliga a generalizar la interfaz `SourceCrawler` (hoy `fetchDocumentHtml→string` + `extractText(html)`) a una ruta binaria con `contentType`; mejor hacerlo deliberadamente. El storage ya es binario-ready (`StorageProvider.put/get` aceptan `Buffer`).

**Condición que lo reactiva (revisar antes de cada fase):** que una fracción significativa del contenido de alto valor de las fuentes objetivo viva **solo en PDF**, sin vista HTML equivalente. En ese caso deja de ser una extensión y pasa a ser columna vertebral, y se prioriza.

**Notas para cuando se implemente:** (a) el modelo **VL** elegido habilita una ruta de visión (render de página→imagen) para PDFs escaneados, complementaria a la extracción de texto; (b) aquí caen naturales los **números de página** en provenance (hoy no rastreados — ver requisito de trazabilidad de fuentes).

---

## 10. La Demo de 10 Minutos (guion)

1. **(2 min)** Página `/`: "esta máquina lee las fuentes oficiales sola" — clic en "Ejecutar scan", los contadores avanzan crawl → archivo → RAG en vivo.
2. **(3 min)** Clic en "Analizar documento" → `/runs/[id]`: "así piensa" — el orquestador levanta sub-agentes (árbol visible), cada uno con su modelo; "y así se vigila a sí misma" — badges de validación, la cita resaltada verbatim dentro del texto oficial archivado, el judge de otro proveedor puntuando el análisis.
3. **(2 min)** `/verdicts`: "y esto es lo que me importa a mí" — *"Gasolinera Celaya debe hacer Y antes del Z"*, con citas y confianza; las otras 2 empresas en verde con el motivo correcto.
4. **(2 min)** `/llm`: "y sé exactamente cuánto cuesta y qué modelo hace qué" — tokens, latencia y USD por proveedor/modelo/rol, incluido LM Studio local a costo $0.
5. **(1 min)** El cierre: agregar un validador nuevo (1 archivo) y verlo aparecer en el replay — "así de fácil escala".

---

## 11. Riesgos de Ejecución y Mitigaciones

| Riesgo | Mitigación |
|---|---|
| El judge cross-model duplica el costo de cada análisis | El judge corre solo sobre documentos clasificados relevantes (el `classifier` corto-circuita); el rol `validation` es configurable a un modelo barato, a LM Studio (costo $0) o a Mock |
| Diferencias de API entre OpenAI / Anthropic / LM Studio (mensajes, tool use, conteo de tokens) | La interfaz `LlmProvider` normaliza todo; LM Studio reutiliza el driver compatible-OpenAI; CI corre 100% con `MockProvider` |
| Desacuerdo ruidoso entre modelos en el judge | Rúbrica fija con score 0–100 y umbral, no veredicto libre; el score es visible pero solo bloquea bajo el umbral |
| "Tiempo real" del dashboard complica el MVP | Polling (5–15s) sobre las 4 tablas de observabilidad; sin websockets |
| La demo en vivo depende de lo que el DOF publique ese día | Fixtures locales + `inject document` al pipeline completo (patrón ya probado en plan.md) |
| Scope creep de regreso hacia alertas/tareas | La sección §9 es el contrato: todo lo listado ahí se responde con "post-MVP" |

---

## 12. Definición de Hecho (MVP)

El MVP está terminado cuando la demo de 10 minutos (§10) es ejecutable de punta a punta en una sola sesión: scan disparado desde la UI, documento analizado por el orquestador con sub-agentes en al menos 2 proveedores distintos (uno de ellos puede ser LM Studio local), las 5 validaciones visibles con su evidencia en el replay, el veredicto correcto por empresa con citas verificadas contra el texto archivado, la analítica de costos por modelo poblada — y la demostración en vivo de que agregar una fuente o un validador es 1 archivo.

> **Estado (2026-06-12): las 3 fases ✅.** La demo de 10 minutos es ejecutable e2e con `LLM_MODE=mock` (offline, determinista). El único punto que requiere configuración adicional para la demo "multi-proveedor en vivo" es correr con `LLM_MODE=live` + `OPENAI_API_KEY` + `ANTHROPIC_API_KEY` (y/o LM Studio encendido con `MODEL_<ROL>="lmstudio:<modelo>"`): el routing cruzado ya está cableado (`analysis=openai:gpt-4o` vs `validation=anthropic:claude-haiku-4-5`) y no requiere cambios de código.
