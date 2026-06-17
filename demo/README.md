# Demo: detección de cambios regulatorios en tiempo real

Guion end-to-end: una fuente DOF controlada (`demo`) que primero apunta a una página **sin cambios** (el sistema no hace nada) y luego a una página con una **modificación al IVA fronterizo** que el sistema detecta, analiza con agentes y convierte en una alerta para la gasolinera de Sonora (**Nogales Frontera**).

100% offline: el harness corre sobre **LM Studio local** (ver `.env`: `LLM_MODE=live`, modelos `lmstudio:*`), sin proveedores externos.

## Las dos páginas

La fuente `demo` lee su URL base de `sources.base_url` en cada scan. Para la demo usamos dos páginas controladas en manuelcocoba.com, cada una una sola página con un `<h1>`:

- **Sin cambios** — `https://manuelcocoba.com/dof_no_cambios` → `<h1>NO CAMBIOS</h1>`
- **Con cambio** — `https://manuelcocoba.com/dof_si_cambios` → `<h1>Cambios, nuevo impuesto de IVA fronterizo donde el IVA será del 20%</h1>`

El crawler (`agent/src/crawlers/demo.ts`) trata la página activa como **un solo documento** con un `externalId` estable (`dof-demo-frontera`) y extrae el texto de `main#skip`. Por eso, cambiar la URL de "sin cambios" a "con cambio" se ve como **el mismo documento con contenido nuevo** (hash distinto → `new_version`), que es lo que dispara el análisis.

## El interruptor: editar la URL en /fuentes

Ya **no hay toggle** en el dashboard. El cambio se controla **manualmente** desde el admin de fuentes:

- UI: **/fuentes** → editar la fuente `demo` → cambiar la **URL base** → guardar.
- o API: `PUT /api/sources/demo` con `{"baseUrl":"https://manuelcocoba.com/dof_si_cambios"}`
- o SQL: `update sources set base_url='…' where code='demo';`

El worker encola un análisis automáticamente **solo** cuando una ingesta resulta en `new_version` (cambio real sobre un documento conocido). La primera ingesta (baseline) no analiza nada.

## Preparación (una vez, antes del demo)

1. `pnpm db:up && pnpm seed` — siembra la fuente `demo` y las 4 empresas (incluida **Gasolinera Nogales Frontera, Sonora**, el objetivo de la alerta).
2. LM Studio arriba con el modelo de chat y el de embeddings cargados (`LMSTUDIO_BASE_URL=http://127.0.0.1:1234/v1` — usar `127.0.0.1`, no `localhost`).
3. En **/fuentes**, apuntar la fuente `demo` a la página **sin cambios** (`…/dof_no_cambios`).
4. **Baseline**: con worker + api + web corriendo, "ejecutar scan" y esperar a que el documento quede `created`/`embedded`. Esto NO dispara análisis.

## Guion del demo

1. **Estado normal** — "ejecutar scan" con la URL sin cambios → `unchanged`. "Hoy no hay nada que hacer."
2. **El cambio** — en **/fuentes**, cambiar la URL base de la fuente `demo` a la página con cambio (IVA 20%). "Ejecutar scan" → el sistema detecta `new_version` y encola el análisis solo.
3. **El análisis** — los agentes se encienden (orquestador → clasificador → analista de riesgo → juez → matchers), cada uno con su modelo local; validaciones con badges y la cita verbatim resaltada contra el texto archivado.
4. **El outcome** — banner: *"Cambio regulatorio detectado — aplica a Gasolinera Nogales Frontera (Sonora)"*. En `/verdicts`: Nogales **aplica** y las empresas no fronterizas **no_aplica**. Abrir la corrida para mostrar las citas verificadas.

## Reset (para repetir el demo)

El índice único `(document_id, content_hash)` impide reinsertar un contenido que ya existió en el historial: ciclar la misma página dos veces colisiona. Para volver al estado pre-demo:

**Lo más simple** — `pnpm db:reset`: borra TODA la actividad del pipeline (documentos, análisis, veredictos, corridas, jobs de cola) y conserva fuentes y empresas. (Para un wipe de esquema completo: `docker compose down -v && pnpm db:up && pnpm db:migrate && pnpm seed`.)

**Quirúrgico** — solo la fuente demo, dejando intactos dof/sat:

```sql
begin;
delete from validations where run_id in (select id from agent_runs where document_id in (select d.id from documents d join sources s on s.id=d.source_id where s.code='demo'));
delete from llm_calls   where run_id in (select id from agent_runs where document_id in (select d.id from documents d join sources s on s.id=d.source_id where s.code='demo'));
delete from agent_steps where run_id in (select id from agent_runs where document_id in (select d.id from documents d join sources s on s.id=d.source_id where s.code='demo'));
delete from verdicts    where document_id in (select d.id from documents d join sources s on s.id=d.source_id where s.code='demo');
delete from analyses    where document_id in (select d.id from documents d join sources s on s.id=d.source_id where s.code='demo');
delete from agent_runs  where document_id in (select d.id from documents d join sources s on s.id=d.source_id where s.code='demo');
delete from chunks      where document_version_id in (select v.id from document_versions v join documents d on d.id=v.document_id join sources s on s.id=d.source_id where s.code='demo');
delete from document_versions where document_id in (select d.id from documents d join sources s on s.id=d.source_id where s.code='demo');
delete from documents   where source_id = (select id from sources where code='demo');
commit;
```

Luego: apuntar la URL a "sin cambios" → scan baseline → listo para repetir.

## Costos y tiempos

- 100% local/offline: **sin costo de API**. El tiempo del análisis depende del modelo local (qwen3-vl-8b, contexto 8192) — del orden de minutos.

## Legacy

Las subcarpetas `dof_no_cambios/` y `dof_si_cambios/` (con `index.html` + `notas/*.html`) son del diseño anterior: un índice de 3 notas servido como fixtures estáticos. El demo actual usa páginas únicas servidas desde el sitio Next.js de manuelcocoba.com; esos archivos quedan solo como referencia y pueden eliminarse.
