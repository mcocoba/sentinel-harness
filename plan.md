# Plan de Ejecución – MVP Sentinel

**Versión:** 2.0
**Fecha:** Junio 2026
**Basado en:** [PRD v2](./prd-v2.md) (Fases 1–3 = MVP) · [PRD original](./prd.md) como referencia técnica
**Nota:** Reorganizado de sprints a **fases de entregables de valor**; este documento trackea además el **estado y progreso de la implementación**.

---

## 1. Resumen y Decisiones Técnicas Confirmadas

Este documento define cómo llevar a la realidad el MVP de Sentinel descrito en el PRD v2, organizado en **6 fases de entregables de valor**: cada fase termina en algo demostrable por sí mismo, sin estimaciones de tiempo. El mapeo contra el roadmap del PRD v2 es: Fases 1–2 del plan ⇒ Fase 1 del PRD (detección con evidencia); Fases 3–4 ⇒ Fase 2 del PRD (inteligencia y aplicabilidad); Fases 5–6 ⇒ Fase 3 del PRD (acción, el producto vendible).

| Decisión | Elección | Justificación |
|---|---|---|
| API REST | **Hono** (hono.dev) sobre Node.js | Ligero, TypeScript-first, middleware moderno |
| Jobs / colas | **pg-boss** sobre PostgreSQL — **sin BullMQ ni Redis** en el MVP | Colas, cron y reintentos sobre la misma base de datos; cero infraestructura extra. Migración a BullMQ solo si pg-boss queda corto en escala (post-MVP) |
| Storage de evidencia | Interfaz **S3-compatible, driver local primero** (`local-fs` en MVP, `s3` post-MVP) | Cumple el requisito de evidencia inmutable sin depender de nube; swap a S3 sin tocar a los llamadores |
| LLM | **OpenAI** como proveedor default, tras capa agnóstica (`generate`/`stream`/`embed`) | GPT para análisis, `text-embedding-3-small` para embeddings |
| RAG | **100% local** con PostgreSQL + pgvector | Documentos, chunks y embeddings viven en nuestra base; la búsqueda semántica corre en Postgres. OpenAI solo recibe los fragmentos necesarios por llamada |
| Frontend | **Next.js (App Router) + TailwindCSS + shadcn/ui + Heroicons** | Stack visual definido |
| Auth | **Sin autenticación en MVP** | Dashboard local para demos; auth llega con multi-tenant (post-MVP) |
| WhatsApp | **Simulado en MVP** (preview estilo chat + registro en DB) | La integración real (Meta Cloud API) requiere cuenta Business verificada; post-MVP |
| Monorepo | **pnpm workspaces**, scripts simples (`pnpm -r`) | Sin Turborepo ni tooling extra; mantener simple |
| ORM | **Drizzle** + migraciones | TypeScript-first, soporte pgvector |

---

## 2. Estructura del Repositorio

Las aplicaciones viven como folders en el root del proyecto:

```text
sentinel/
├── web/                  # Next.js + Tailwind + shadcn/ui + Heroicons — dashboard
├── api/                  # Hono REST API — sirve a web/ y a integraciones futuras
├── agent/                # Agent runtime: crawlers, detección de cambios,
│                         # pipeline AI, scheduler (pg-boss), tools, REPL
├── packages/
│   ├── db/               # Drizzle ORM: esquema Postgres/pgvector, migraciones, seed
│   ├── schemas/          # Zod schemas compartidos (contratos entre api/agent/web)
│   ├── llm/              # Capa proveedor-agnóstica; driver OpenAI primero
│   ├── storage/          # StorageProvider: driver local-fs (MVP), s3 (post-MVP)
│   └── shared/           # Utilidades, tipos, constantes (fuentes, autoridades)
├── data/storage/         # Evidencia local (gitignored)
├── docker-compose.yml    # postgres:16 + pgvector
├── pnpm-workspace.yaml
├── prd.md · prd-v2.md · plan.md
└── .env.example          # DATABASE_URL, OPENAI_API_KEY, STORAGE_DRIVER=local, RESEND_API_KEY
```

---

## 3. Modelo de Datos Núcleo (Drizzle + pgvector)

El esquema se crea **just-in-time**: cada tabla nace en la fase que la consume.

| Tabla | Propósito | Fase en que se crea |
|---|---|---|
| `sources` | Fuentes oficiales monitoreadas (DOF, SAT, CNE, …) con estado de salud | 1 |
| `documents` | Documento detectado: hash SHA-256, versión, fecha de publicación, fuente, clasificación, URL, `storage_key` del snapshot | 1 |
| `document_versions` / `diffs` | Historial de versiones y reporte de diferencias (PRD §6.1.1) | 1 / 2 |
| `chunks` | Fragmentos de texto + columna `embedding vector` (RAG local) | 3 |
| `obligations` | Corpus de ~25 obligaciones recurrentes núcleo del expendio | 3 |
| `analyses` | Resumen ejecutivo, riesgo en 5 dimensiones (fiscal, operativo, legal, urgencia, confianza), nivel Bajo/Medio/Alto/Crítico, **citas obligatorias** | 3 |
| `agent_runs` / `agent_steps` | Trazabilidad total: cada corrida del agente es reproducible (replay, PRD §7.4) | 3 |
| `stations` | **Perfil regulatorio por estación**: tipo de permiso, ubicación, volumen, equipo, abanderamiento — el insumo del moat (PRD §6.1.2) | 4 |
| `applicability` | Resultado cambio × estación: aplica / no aplica / requiere revisión, con fundamento | 4 |
| `alerts` | Alertas publicadas (responden las 5 preguntas del PRD §2) | 4 |
| `tasks` | Tareas con responsable, fecha límite y estado | 6 |
| `evidence_log` | Bitácora inmutable: detectado → analizado → notificado → atendido | 6 |
| `notifications` | Registro de envíos email / WhatsApp-simulado | 6 |

---

## 4. Estado de Implementación

> **Este documento es la fuente de verdad del progreso.** Al trabajar en una fase: marcarla como 🔄 En curso en la tabla, palomear cada tarea (`[x]`) al completarla, y al cerrar la fase marcarla ✅ Completada con fecha y registrar el resultado del criterio de aceptación.

| Fase | Entregable de valor | Estado | Completada |
|---|---|---|---|
| [1 — Detección DOF e2e](#fase-1--pipeline-de-detección-dof-e2e-mínimo) | "Esto se publicó hoy, archivado con hash y snapshot" | ✅ Completada | 2026-06-10 |
| [2 — Multi-fuente y diffs](#fase-2--cobertura-multi-fuente-y-detección-de-cambios-diffs) | "Detectamos qué cambió entre versiones (DOF, SAT, CNE)" | ✅ Completada | 2026-06-10 |
| [3 — Inteligencia con citas](#fase-3--inteligencia-con-citas-el-cerebro) | WOW 1 y 3 (analizado hoy + traductor jurídico) | ✅ Completada | 2026-06-10 |
| [4 — Motor de aplicabilidad](#fase-4--motor-de-aplicabilidad-el-moat) | WOW 2 ("aplica a Celaya, no a León") | ✅ Completada | 2026-06-10 |
| [5 — Dashboard accionable](#fase-5--dashboard-accionable) | WOW 4 (y WOW 1–3 visibles en UI) | ✅ Completada | 2026-06-10 |
| [6 — Cumplimiento y expediente](#fase-6--cumplimiento-expediente-y-demo-killer--mvp-completo) | WOW 5 + demo killer = **MVP completo** | ✅ Completada | 2026-06-10 |

> **🎉 MVP COMPLETO (2026-06-10):** las 6 fases verificadas; ver Definición de Hecho (§8).
>
> **Adenda post-MVP (2026-06-10):** vista de **estado del agente** en el dashboard (`/agent`, auto-refresh 15s): salud por fuente, contadores del pipeline, cola pg-boss (cron + jobs) y corridas recientes con **replay paso a paso en la web** (`/agent/runs/[id]`) — la trazabilidad del PRD §7.4 visible para el usuario. Endpoints: `GET /api/agent/status`, `GET /api/agent/runs/:id`.
>
> **Adenda 2 — observabilidad de ingeniería (2026-06-10):** capa LLM instrumentada con decorador de telemetría (`instrument()` en `@sentinel/llm`, contexto runId/propósito vía AsyncLocalStorage) → tabla **`llm_calls`** con prompt, respuesta cruda, tokens, latencia y errores de cada generate/embed. En `/agent`: sección **Analítica de ingeniería** — tabla por propósito (llamadas, errores, tokens in/out, latencia avg/p95/max), por modelo con **costo estimado USD**, tasa de éxito de corridas, distribución de pasos, ingesta por día/fuente (barras) y errores LLM recientes. En el replay de corrida: sección **Interacciones LLM** con prompts y respuestas crudas desplegables. Endpoint: `GET /api/agent/analytics`. Dato de referencia: un análisis completo + alertas ≈ 6 llamadas generate + 2 embed ≈ $0.002 USD con gpt-4o-mini.

Estados: ⬜ No iniciada · 🔄 En curso · ✅ Completada

---

## 5. Plan de Ejecución por Fases de Valor

Cada fase se define por su **entregable demostrable** y su **criterio de aceptación** — no por duración. La fundación técnica se monta **just-in-time**: cada fase construye solo la infraestructura que su entregable necesita.

### Fase 1 — Pipeline de detección DOF (e2e mínimo)

Objetivo: detectar y archivar con evidencia inmutable lo que el DOF publica hoy, de punta a punta.

- [x] Monorepo pnpm workspaces + `docker-compose.yml` (Postgres 16 + pgvector) + `.env.example`
- [x] `packages/db` v1: Drizzle + migraciones, solo las tablas de esta fase (`sources`, `documents`, `document_versions`)
- [x] `packages/storage`: interfaz `StorageProvider { put, get, exists, url }` + driver `LocalFsStorage` (claves content-addressed tipo S3: `evidence/{fuente}/{hash}.html` bajo `./data/storage/`)
- [x] `packages/shared` + `packages/schemas` (base mínima: fuentes, autoridades, contratos Zod iniciales)
- [x] Crawler **DOF** con Crawlee + Playwright, selectores aislados por fuente: edición diaria, notas por dependencia
- [x] Hash SHA-256 por documento + idempotencia (el mismo documento no se duplica) + snapshot inmutable del original (PDF/HTML) al storage
- [x] Scheduler pg-boss: job cron `daily-scan` con reintentos (+ CLI `pnpm trigger` para encolar un scan inmediato)
- [x] REPL v1 (`agent repl`): `run daily-scan`, `show documents`, `inspect document` (+ `show sources` para salud por fuente)
- [x] Fixtures locales de páginas DOF (desarrollo y demo offline — índice real del 2026-06-10 + 2 notas, una de SENER)

**Entregable demostrable:** "esto se publicó hoy en el DOF, archivado con hash y snapshot".
**Criterio de aceptación:** `run daily-scan` contra el DOF real guarda documento con hash y snapshot; una segunda corrida no duplica nada.

**Resultado (2026-06-10): criterio cumplido.** `run daily-scan` en vivo contra dof.gob.mx ingirió las 22 notas de la edición del día (22 documentos = 22 versiones = 22 snapshots inmutables content-addressed); la segunda corrida reportó 0 nuevas / 22 sin cambios. El hash sobre texto normalizado del cuerpo oficial (`#DivDetalleNota`) es estable entre fixture y página viva. Worker pg-boss verificado: cron `daily-scan` registrado (06:30 America/Mexico_City) y un job encolado con `pnpm trigger` fue procesado por el worker. Notas operativas: el puerto host de Postgres es **5433** (5432 estaba ocupado); el índice diario usado es `index_113.php`.

### Fase 2 — Cobertura multi-fuente y detección de cambios (diffs)

Objetivo: las tres fuentes núcleo monitoreadas y todo cambio entre versiones detectado y reportado.

- [x] Crawlers **SAT** y **CNE**, mismo diseño por capas (selectores/config de API aislados por fuente). Alcance decidido en implementación: **SAT** monitorea el minisitio de Controles Volumétricos (15 páginas, incluida `co_expendio.html` — la obligación núcleo del expendio; la RMF y anexos como tal se publican en el DOF, ya monitoreado, y el portal nuevo del SAT es un SPA). **CNE** consume la API pública de resoluciones (`api-publico.cne.gob.mx`, ventana de las 50 más recientes por corrida; 27,660 históricas disponibles para backfill futuro)
- [x] Versionado de documentos + diff estructural línea-por-línea sobre texto normalizado → tabla `diffs` (+ columna `content_text` en `document_versions`); arquitectura generalizada con interfaz `SourceCrawler` y pipeline de ingesta único multi-fuente
- [x] Registro de salud por fuente (tabla `sources`) + alerta interna de crawler roto a partir de 2 fallas consecutivas
- [x] REPL: `compare versions <doc> [vDesde vHasta]` (usa el diff almacenado o lo calcula al vuelo) + flags `--source` y `--fixtures-dir` en `run daily-scan`
- [x] Fixtures locales SAT (índice + 2 páginas) y CNE (respuesta JSON real de la API)

**Entregable demostrable:** "detectamos qué cambió entre dos versiones de un documento, en tres fuentes".
**Criterio de aceptación:** un documento modificado entre corridas produce nueva versión con reporte de diff; las tres fuentes reportan salud.

**Resultado (2026-06-10): criterio cumplido.** Un fixture de `co_expendio.html` editado produjo v2 con diff legible (+1/−1 mostrando exactamente la frase modificada de la obligación), y el scan en vivo posterior revirtió a v3 con su propio diff — el snapshot de v3 reutilizó el de v1 por content-addressing. Scan en vivo de las 3 fuentes OK (dof: 22, sat: 15, cne: 50 documentos) y `show sources` reporta salud ✔ en las tres; la alerta interna se disparó a las 2 fallas consecutivas y la salud se recuperó al sanar el crawler. Evidencia CNE = registro JSON de la API; el PDF oficial de cada resolución se incorpora con la extracción de documentos (Fase 3).

### Fase 3 — Inteligencia con citas (el cerebro)

Objetivo: cada documento relevante analizado por el agente, con resumen, riesgo y citas verificables — los principios de confianza del PRD §7 como código.

- [x] `packages/llm`: interfaz `LlmProvider { generate, stream, embed }` + `OpenAIProvider` (fetch directo, modelos por env) + `MockProvider` determinista para desarrollo/CI sin API key + `generateJson` (validación Zod con reintento)
- [x] Pipeline de procesamiento: extracción de texto (priorizando la versión HTML del DOF), chunking por párrafos con traslape, embeddings → tabla `chunks` en pgvector (+ backfill de `content_text` para versiones pre-Fase 2, verificado contra hash: 22/22)
- [x] Tools del agente con salida estructurada Zod y **`citations[]` obligatorio no vacío** (verificado: una corrida sin citas FALLA — PRD §7.1):
  - `classify_regulation` — relevancia, categoría y actividades afectadas, con citas; corto-circuito si no es relevante
  - `evaluate_risk` — 5 dimensiones (fiscal, operativo, legal, urgencia, confianza) → nivel Bajo/Medio/Alto/Crítico
  - `search_knowledge_base` — búsqueda semántica coseno en pgvector (RAG 100% local)
- [x] Agent runtime: loop Goal → Planner → Tools → Observación → Evaluación → Recomendación, persistiendo cada paso en `agent_runs`/`agent_steps`; `confianza` final = min(confianza del riesgo, confidence de la autoevaluación)
- [x] Tabla `analyses` (5 preguntas + 5 dimensiones + citas jsonb + status para la cola de Fase 4) + corpus inicial de **26 `obligations`** (SAT 9 · CNE 5 · ASEA 5 · PROFECO 3 · STPS 3 · PC 1) — *pendiente validación por experto regulatorio (§7.3)*
- [x] REPL v3: `analyze document`, `process document`, `replay run [id|last]`, `search obligations`, `show analyses`

**Entregable demostrable:** momentos WOW 1 ("publicado hoy y ya analizado") y WOW 3 (traductor jurídico lado a lado con cita exacta) — verificables desde el REPL.
**Criterio de aceptación:** un documento inyectado genera análisis con resumen, riesgo y citas verificables; `replay run` reproduce la corrida paso a paso.

**Resultado (2026-06-10): criterio cumplido con modelo real (gpt-4o-mini).** La página SAT de obligaciones del expendio generó análisis de riesgo **Alto** (fiscal 80 · operativo 70 · legal 75 · urgencia 60 · confianza 80) con resumen/impacto/recomendación en español de negocio y **2 citas textuales verificadas programáticamente contra el texto archivado**. Discriminación correcta en negativos: el aviso SENER/IMP y una resolución CNE de electricidad se clasificaron NO relevantes (corto-circuito sin análisis, con cita del motivo). Búsqueda semántica real validada (top-3 correcto para "reporte mensual de volúmenes"). `replay run` reproduce los 7 pasos de cada corrida. Antes ya se había verificado con el `MockProvider` que el pipeline corre sin API key y que una salida sin citas hace fallar la corrida (PRD §7.1). Los artefactos mock (chunks/análisis) se purgaron al activar la key real.

### Fase 4 — Motor de aplicabilidad (el moat)

Objetivo: el diferenciador clave — cruzar cada cambio contra el perfil regulatorio de cada estación, con revisión humana en el loop.

- [x] Tabla `stations` (perfil regulatorio: permiso, marca, ubicación, volumen, dispensarios, diesel, transporte propio, fechas de inicio/vencimiento) + seed de 3 estaciones con perfiles deliberadamente distintos: Celaya (transporte propio, permiso por vencer), León (marca blanca, sin diesel ni transporte) y Querétaro (alto volumen, otro estado)
- [x] Tool `match_applicability`: cruza el análisis del cambio contra el perfil de cada estación → aplica / no_aplica / requiere_revision con fundamento citado y `obligationCodes` del corpus → tabla `applicability` (upsert idempotente por análisis × estación; valida cobertura de todas las estaciones)
- [x] Generación de `alerts` por estación (`generate alerts <doc>`), con `deadline` extraído del texto del documento al componer el análisis; las 5 preguntas del PRD §2 se arman desde analysis + applicability
- [x] Cola de revisión humana: confianza < umbral (`REVIEW_CONFIDENCE_THRESHOLD`, default 70), riesgo Alto/Crítico o veredicto requiere_revision → `pending_review`; REPL `evaluate alert <id> [--approve|--reject] [--note]` muestra las 5 preguntas y resuelve; `show alerts [pending|published]`, `show stations`

**Entregable demostrable:** momento WOW 2 — "esto le aplica a tu estación de Celaya, no a la de León".
**Criterio de aceptación:** el documento de prueba aplica únicamente a la estación correcta del seed, con fundamento citado; una alerta de riesgo Alto queda retenida en revisión hasta aprobarse.

**Resultado (2026-06-10): criterio cumplido — WOW 2 demostrado.** Un acuerdo de prueba de Carta Porte (solo obliga a quien transporta combustible propio, inyectado por fixtures como nota DOF `9999001`) generó **1 alerta únicamente para Celaya** con el atributo decisivo en el fundamento ("la estación realiza el transporte propio…"), citas textuales y deadline `2026-08-31` extraído del transitorio; León y Querétaro quedaron `no_aplica` con el motivo correcto ("recibe el producto mediante distribuidores autorizados"). Por riesgo **Alto** la alerta nació retenida en `pending_review` y solo se publicó tras `evaluate alert --approve`. Caso de contraste: la página SAT de controles volumétricos (obligación universal) generó alertas para las **3** estaciones, las 3 retenidas por riesgo Alto. Las corridas de alertas también quedan en `agent_runs`/`agent_steps` y son replayables.

### Fase 5 — Dashboard accionable

Objetivo: todo lo construido hasta aquí, visible y operable en UI — la vista de Don Roberto.

- [x] `api/` (Hono, puerto 4001): health check + endpoints REST de estaciones (con semáforo calculado solo sobre alertas publicadas), alertas (lista filtrable + detalle con las 5 preguntas y el texto oficial), revisión (`POST /api/alerts/:id/review`), documentos y versiones/diffs
- [x] `web/`: Next.js 16 (App Router) + Tailwind v4 + Heroicons, layout base con navegación y disclaimer permanente ("inteligencia regulatoria, no asesoría legal"). *Desviación menor: el CLI nuevo de shadcn es interactivo (selector de temas) y no se pudo automatizar; los primitivos de UI se escribieron a mano en el mismo estilo.* Diseño "gaceta de control": papel cálido + tinta petróleo, Fraunces/Archivo/IBM Plex Mono, sellos de estado, grano de papel y pleca tricolor
- [x] Inbox de alertas priorizadas con tarjetas de semáforo físico por estación (la vista de Don Roberto)
- [x] Detalle de alerta: las 5 preguntas numeradas + vista lado a lado del texto oficial (pauta de gaceta, citas resaltadas con marcador ámbar, coincidencia insensible a espacios) vs. la traducción a lenguaje de negocio + huella sha-256 del snapshot
- [x] Línea de tiempo de la obligación con cuenta regresiva en numerales grandes: publicado → entra en vigor → vence tu plazo, con marcador de HOY (se agregó columna `effective_at` a `analyses` y su extracción en el análisis)
- [x] Revisión humana en UI: panel de aprobación con nota en el detalle de alertas pendientes; aprobar publica y enciende el semáforo, rechazar descarta

**Entregable demostrable:** momento WOW 4 (línea de tiempo con cuenta regresiva) y los WOW 1–3 ahora visibles en UI.
**Criterio de aceptación:** recorrido scan → análisis → revisión → alerta visible en dashboard con su línea de tiempo, en una sola sesión.

**Resultado (2026-06-10): criterio cumplido, verificado en navegador real (Playwright).** El acuerdo de prueba de Carta Porte recorrió scan (fixtures) → análisis (gpt-4o-mini) → alerta pendiente → **aprobación desde la UI** con nota de revisor → estado "Publicada" → semáforo de Celaya en rojo (León y Querétaro en verde) → detalle con línea de tiempo "82 días restantes" (publicado 11-jun → vigor 01-ago → vence 31-ago) y citas resaltadas dentro del texto oficial. Capturas de las 4 pantallas verificadas visualmente. Arranque: `pnpm dev` (api 4001 + web 3000).

### Fase 6 — Cumplimiento, expediente y demo killer (= MVP completo)

Objetivo: cerrar el ciclo de acción — tareas, calendario, notificaciones, expediente de auditoría y el diagnóstico inicial que convierte la demo en venta.

- [x] Tabla `tasks` (responsable, fecha límite, estado) con dos orígenes: automáticas al publicar una alerta (con su deadline) y recurrentes del **calendario** (`generate calendar`: mensuales/semestrales/anuales con fecha estimada de planeación + la tarea real de **permiso nuevo 90 días antes del vencimiento**). UI `/tasks` agrupada por mes con cuenta regresiva y marcar-atendida (la vista de Laura)
- [x] Notificaciones al publicar alerta: **email vía Resend** (real con `RESEND_API_KEY`; simulado sin ella) + **WhatsApp simulado** con preview estilo chat en `/notifications`; todo registrado en `notifications`. Destinatarios del perfil de la estación (`ownerName`/`contactEmail`/`contactPhone`)
- [x] `evidence_log` (bitácora solo-inserción) cableada en todo el pipeline: detectado → actualizado → analizado → alerta_generada → alerta_publicada/rechazada → notificado → tarea_creada → tarea_atendida → diagnostico_inicial; backfill histórico con timestamps originales (95 asientos). Expediente por estación en `/stations/[id]/expediente` con timeline + **export JSON** autocontenido (`/api/expediente/:id/export`)
- [x] Diagnóstico inicial (demo killer): alta de estación en `/stations/new` → obligaciones activas por regla determinista sobre el corpus (honra condiciones como transporte propio) + cambios recientes analizados cruzados con `match_applicability` (genera alertas reales) → reporte "estas son tus N obligaciones y M cambios no atendidos"
- [x] Modo demo: datos reales pre-cargados (DOF/SAT/CNE en vivo desde la Fase 2) + REPL `inject document <ruta.html> --titulo "..." [--full]` que inyecta un documento al pipeline completo (ingesta → análisis → alertas)

**Entregable demostrable:** momento WOW 5 (expediente de auditoría) + demo killer del diagnóstico inicial. **= MVP completo.**
**Criterio de aceptación:** el recorrido E2E completo de la Definición de Hecho (§8) es ejecutable en una sola sesión de demo, incluyendo el diagnóstico inicial con una estación nueva dada de alta en vivo.

**Resultado (2026-06-10): criterio cumplido — MVP completo, verificado en navegador real (Playwright) en una sola sesión.** Tarea marcada atendida desde la UI (asiento en expediente); alerta aprobada desde la UI → tarea automática + email + WhatsApp simulado visibles en `/notifications`; expediente de Celaya con 21 eventos y export JSON funcionando; y el demo killer en vivo: estación nueva "Gasolinera San Miguel Centro" dada de alta en el formulario produjo el reporte **"estas son las 25 obligaciones activas que te aplican y 1 cambio reciente que probablemente no has atendido"** — 25 y no 26 porque la regla condicional excluyó Carta Porte (sin transporte propio), y el cambio reciente fue la página SAT de controles volumétricos con su alerta real en revisión. Capturas de todas las pantallas verificadas.

### Post-MVP (fuera de este plan)

Auth y multi-tenant, billing, organizaciones y roles, WhatsApp real (Meta Cloud API), driver S3 real, fuentes ASEA/PROFECO/STPS, plan Gestor multi-cliente. BullMQ/Redis solo si pg-boss queda corto en escala. Corresponde a la Fase 4 (Escala) del roadmap del PRD v2.

---

## 6. Detalles Técnicos Clave

- **Jobs sin BullMQ:** pg-boss corre sobre el mismo Postgres y da colas, cron, reintentos y dead-letter sin infraestructura adicional. Los productores/consumidores se escriben contra una interfaz delgada de jobs, de modo que una migración futura a BullMQ no toque la lógica de negocio.
- **Storage local-first:** todos los llamadores usan `StorageProvider`; cambiar `STORAGE_DRIVER=local` a `s3` es la única diferencia cuando se contrate el bucket.
- **RAG local con OpenAI:** pgvector almacena todos los embeddings; la búsqueda semántica es un query SQL. A OpenAI solo viajan los fragmentos relevantes de cada análisis — los documentos nunca se hospedan fuera.
- **Principios de confianza como código:** los schemas Zod de salida del agente exigen `citations[]` no vacío (falla la corrida si el modelo no cita); el umbral de confianza enruta a revisión humana; `agent_runs`/`agent_steps` hacen toda corrida reproducible desde el REPL.

---

## 7. Riesgos de Ejecución y Mitigaciones

| Riesgo | Mitigación |
|---|---|
| DOF/SAT cambian su HTML o limitan el scraping | Scrapers por capas (selectores aislados por fuente), monitoreo de salud por fuente, fixtures locales para desarrollo |
| PDFs del DOF con texto no extraíble | Priorizar la versión HTML del DOF; fallback OCR queda post-MVP |
| La demo en vivo depende de que el DOF publique algo relevante ese día | Modo demo con datos reales pre-cargados + capacidad de inyectar un documento manualmente al pipeline completo |
| Costos de API OpenAI | Embeddings de bajo costo; el análisis profundo corre solo sobre documentos nuevos clasificados como relevantes |

---

## 8. Definición de Hecho (MVP)

El MVP está terminado cuando los 5 momentos WOW del PRD §5 y el demo killer del diagnóstico inicial funcionan de punta a punta sobre datos reales del DOF/SAT/CNE, con evidencia almacenada localmente, citas en cada análisis, revisión humana operando y el recorrido E2E de la Fase 6 ejecutable en una sola sesión de demo.
