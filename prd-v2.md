# PRD – Sentinel: Inteligencia Regulatoria para el Sector Hidrocarburos

**Versión:** 2.0
**Estado:** Propuesta
**Fecha:** Junio 2026
**Reemplaza a:** PRD v1.0 (Draft)

---

## 1. El Problema (por qué este producto debe existir)

Operar una gasolinera en México es operar bajo uno de los regímenes regulatorios más densos y volátiles de Latinoamérica. Un empresario gasolinero típico responde simultáneamente ante:

| Autoridad | Qué vigila | Qué puede costarte |
|---|---|---|
| **SAT** | Controles volumétricos (Anexo 30/31 RMF), CFDI, complemento Carta Porte | Multas de hasta **$5 millones MXN**, suspensión de actividades y clausura por incumplimiento de controles volumétricos [^1] |
| **CNE** (antes CRE) | Permisos de expendio, precios, obligaciones de reporte | Suspensión o revocación del permiso = cierre del negocio. En sus primeros meses, la CNE sancionó con **$450 millones MXN** y **canceló 35 permisos** [^2] |
| **ASEA** | Seguridad industrial y protección ambiental | Clausura, multas, responsabilidad penal ambiental. En el operativo conjunto de 2025 ASEA ordenó **clausura temporal de 161 gasolineras** [^3] |
| **PROFECO** | Calibración de dispensarios (NOM-005), litros completos | Inmovilización de instrumentos: **780 mangueras/dispensarios inmovilizados y 43 denuncias ante FGR** en un solo operativo (2025) [^3][^4] |
| **SENER / DOF** | Política energética, NOMs, reformas legales | Cambios estructurales con plazos de cumplimiento cortos |
| **STPS** | NOMs laborales y de seguridad | Multas y paros de actividad |

**La realidad operativa del cliente:**

- Las reglas cambian **sin avisarle a nadie**: se publican en el DOF a las 6 AM y el plazo corre desde ese día.
- La reforma energética de 2025 **disolvió la CRE y la CNH y creó la CNE**, con nuevo Reglamento de la Ley del Sector Hidrocarburos publicado el 3 de octubre de 2025. El nuevo marco **eliminó la renovación de permisos al vencimiento**: el permisionario debe tramitar un permiso nuevo, cumpliendo todos los requisitos vigentes [^5][^6]. Miles de permisionarios tuvieron que descifrar solos qué significaba para ellos.
- El empresario promedio opera de 1 a 15 estaciones y **no tiene departamento jurídico**. Depende de un contador, un gestor externo, o de enterarse "por el grupo de WhatsApp de la asociación".
- Una sola omisión (un reporte volumétrico, una renovación, una NOM nueva) puede costar más que **10 años de suscripción a cualquier software**.

> **El insight central:** el gasolinero no necesita "acceso a la información regulatoria" — esa ya es pública. Necesita que alguien la lea por él, todos los días, le diga **qué le aplica a SU negocio, cuánto riesgo tiene y qué hacer antes de qué fecha**, con evidencia para defenderse en una auditoría.

---

## 2. La Solución en una Frase

> **Sentinel es el analista regulatorio que nunca duerme: monitorea DOF, SAT, CNE, ASEA y PROFECO 24/7, detecta lo que cambió, lo traduce a lenguaje de negocio y lo convierte en tareas con fecha límite y evidencia auditable — personalizado por estación.**

Toda alerta de Sentinel responde, en este orden, las cinco preguntas que el empresario realmente hace:

1. **¿Qué cambió?**
2. **¿Por qué me importa?**
3. **¿Cómo afecta a MI negocio?**
4. **¿Qué debo hacer y antes de cuándo?**
5. **¿Qué evidencia respalda esta recomendación?**

### El "antes y después" (la diapositiva que vende)

| Sin Sentinel | Con Sentinel |
|---|---|
| Te enteras del cambio cuando llega la multa o lo comenta el gestor | Alerta a las horas de la publicación en DOF, antes de que corra el plazo |
| "¿Esto me aplica?" → semanas de consultas con abogados | Análisis de aplicabilidad por estación en minutos, con fundamento citado |
| Lenguaje jurídico impenetrable | "Qué cambió, por qué te importa, qué hacer, antes de cuándo" |
| Cumplimiento disperso en correos, carpetas y memoria del contador | Expediente de evidencia centralizado, listo para auditoría |
| El riesgo se descubre en la inspección | Score de riesgo continuo por estación y por obligación |

---

## 3. Mercado y Oportunidad

- **Más de 14,200 estaciones de servicio con permiso vigente** en México (enero 2026) [^7], operadas mayoritariamente por grupos pequeños y medianos, no por las marcas que abanderan. La AMPES proyecta un crecimiento de ~3.5% anual por la liberación de nuevos permisos [^8].
- Mercado adyacente inmediato: **distribuidores y transportistas de combustible, gaseras (LP), terminales de almacenamiento** — mismas autoridades, mismo dolor.
- Gasto actual del cliente: gestores regulatorios externos, despachos jurídicos por evento, multas y cierres no presupuestados. *(El rango de honorarios de gestores es estimación interna, a validar con los primeros clientes de diseño del MVP.)*
- **No existe hoy un producto vertical de inteligencia regulatoria para hidrocarburos en México.** Los competidores indirectos son boletines genéricos de despachos, software de controles volumétricos (que solo cubre UNA obligación) y el monitoreo manual del DOF.

**Posicionamiento:** no competimos con el gestor ni con el abogado — los hacemos más eficaces. Sentinel es la capa de detección e inteligencia; el humano decide. Esto reduce la fricción de adopción y el riesgo de responsabilidad profesional.

---

## 4. Usuarios y Personas

### Persona 1 — Don Roberto, dueño-operador (decisor de compra)
- 4 estaciones en Guanajuato, 30 años en el negocio.
- No lee el DOF; confía en su contador y su asociación.
- **Le duele:** la incertidumbre. "¿Estoy en regla o no?" Le quita el sueño la revocación del permiso.
- **Qué le vende Sentinel:** un semáforo. Verde/amarillo/rojo por estación, en su teléfono, en español de negocio.

### Persona 2 — Laura, gerente de cumplimiento de grupo gasolinero (usuario diario)
- Grupo de 22 estaciones, 3 estados. Hereda obligaciones de SAT, CNE, ASEA, PROFECO y STPS.
- Vive en Excel; su miedo es que algo se le pase.
- **Qué le vende Sentinel:** la bandeja de trabajo. Alertas priorizadas, tareas asignables, calendario de obligaciones, expediente de evidencia por estación.

### Persona 3 — El gestor / despacho regulatorio (canal y multiplicador)
- Atiende a 10–40 permisionarios.
- **Qué le vende Sentinel:** plan multi-cliente. Detecta él primero, asesora más rápido, factura más. Convierte a un posible detractor en canal de distribución.

---

## 5. Los Momentos WOW (diseñados para la demo)

Estos cinco momentos deben funcionar impecablemente porque son la presentación de ventas:

1. **"Esto se publicó hoy en la mañana."** Abrir el dashboard y mostrar una publicación del DOF de ESE DÍA, ya analizada: resumen ejecutivo, a quién aplica, riesgo, acción recomendada. *(Demuestra: velocidad)*
2. **"Esto le aplica a tu estación de Celaya, no a la de León."** Análisis de aplicabilidad por permiso, ubicación y tipo de operación de cada estación del cliente. *(Demuestra: personalización — nadie más hace esto)*
3. **El traductor jurídico.** Lado a lado: el párrafo original del DOF vs. la explicación en lenguaje de negocio con la cita exacta como respaldo. *(Demuestra: confiabilidad, no es una "alucinación")*
4. **La línea de tiempo de la obligación.** "Publicado el 3, entra en vigor el 18, tu plazo de adecuación vence el 30. Faltan 12 días." Cuenta regresiva por tarea. *(Demuestra: accionabilidad)*
5. **El expediente de auditoría.** Un clic: historial completo de qué se detectó, cuándo se notificó, qué se hizo y qué evidencia lo respalda. *(Demuestra: el valor defensivo — esto justifica el precio solo)*

**Demo killer para el cierre:** cargar en vivo el RFC/permiso de un prospecto y generarle su **diagnóstico regulatorio inicial gratis** — "estas son las 7 obligaciones activas que te aplican y estos 2 cambios recientes que probablemente no has atendido." Eso convierte la demo en una venta.

---

## 6. Alcance del Producto

### 6.1 Pilares funcionales

1. **Monitoreo continuo** — DOF, SAT (RMF, anexos, reglas), CNE, ASEA, PROFECO, SENER, congresos estatales (fase posterior). Detección por hash, diff estructural, diff semántico y monitoreo de metadatos. Cada documento detectado se registra con **hash, versión, fecha de publicación, fuente, clasificación y reporte de diferencias** contra la versión anterior.
2. **Motor de aplicabilidad** — el diferenciador clave. Cada cambio se cruza contra el **perfil regulatorio de cada estación** (tipo de permiso, ubicación, volumen, equipo, franquicia/abanderamiento) para responder "¿me aplica a MÍ?".
3. **Inteligencia y traducción** — resumen ejecutivo, impacto operativo/fiscal/legal, score de riesgo, acción recomendada. **Siempre con cita textual y liga a la fuente oficial.**
   El score de riesgo se compone de cinco dimensiones — **riesgo fiscal, riesgo operativo, riesgo legal, urgencia y confianza del análisis** — y se consolida en cuatro niveles: **Bajo / Medio / Alto / Crítico**.
4. **Gestión de cumplimiento** — tareas con responsable y fecha límite, calendario de obligaciones recurrentes (reportes volumétricos, renovaciones, verificaciones), recordatorios escalonados.
5. **Expediente de evidencia** — snapshot inmutable de cada documento fuente, historial de versiones, bitácora de acciones del cliente. Exportable para auditorías.
6. **Notificaciones donde vive el cliente** — email y **WhatsApp** (canal crítico en este sector; el dashboard es para Laura, WhatsApp es para Don Roberto).

### 6.2 Explícitamente fuera de alcance (v1)

- Asesoría legal formal (Sentinel informa y recomienda; no sustituye dictamen jurídico — esto se declara en el producto).
- Presentación automática de trámites ante autoridades.
- Controles volumétricos como tal (hardware/software de medición) — nos integramos, no competimos.
- Otros países (la arquitectura lo permite; el foco no).

---

## 7. Principios de Confianza (no negociables)

En este dominio, una recomendación equivocada destruye el producto. Por eso:

1. **Toda afirmación lleva cita.** Ningún resumen sin liga al documento oficial y al párrafo exacto.
2. **Score de confianza visible.** El agente declara qué tan seguro está; bajo el umbral, pasa a revisión humana antes de notificar.
3. **Revisión humana en el loop** para alertas de riesgo Alto/Crítico durante los primeros meses (equipo interno + red de expertos regulatorios aliados).
4. **Trazabilidad total.** Cada corrida del agente es reproducible y auditable (replay).
5. **Disclaimers claros.** Sentinel es inteligencia regulatoria, no asesoría legal.

---

## 8. Modelo de Negocio

*(Precios orientativos — hipótesis interna a validar con los primeros clientes de diseño del MVP, no cifras de mercado.)*

| Plan | Para quién | Precio orientativo (MXN/mes) | Incluye |
|---|---|---|---|
| **Estación** | 1–3 estaciones | $2,500 por estación | Monitoreo, alertas, calendario, WhatsApp |
| **Grupo** | 4–25 estaciones | $1,800 por estación | + multiusuario, tareas, expediente de auditoría, API |
| **Corporativo / Gestor** | 25+ o multi-cliente | Cotización | + white-label parcial, SLA, revisión experta dedicada |

- **Ancla de precio:** una sola multa evitada o una renovación no perdida paga años de servicio. El gestor externo cuesta 5–20× más y no monitorea 24/7.
- **Gancho de adquisición:** diagnóstico regulatorio inicial gratuito (el demo killer del punto 5).
- **Expansión:** asientos adicionales, módulos por autoridad, mercado adyacente (LP, transporte, almacenamiento).

---

## 9. Métricas de Éxito

**De producto (North Star): obligaciones atendidas a tiempo gracias a una alerta de Sentinel.**

| Métrica | Objetivo año 1 |
|---|---|
| Latencia publicación → alerta | < 4 horas (DOF), < 24 h resto |
| Precisión de aplicabilidad (validada por revisión humana) | > 95% |
| Falsos negativos en cambios de alto impacto | 0 tolerancia — métrica de guardia |
| Estaciones activas | 300+ |
| Retención lógica (churn mensual) | < 2% |
| % de alertas con acción del usuario en < 7 días | > 60% |

---

## 10. Arquitectura del Sistema

*(Se conserva la base técnica de la v1, que es correcta; se reorganiza alrededor del motor de aplicabilidad.)*

```text
Fuentes oficiales (DOF, SAT, CNE, ASEA, PROFECO, SENER)
        |
        v
+------------------------+
| Capa de Crawling       |  Crawlee + Playwright, por fuente
+------------------------+
        |
        v
+------------------------+
| Detección de Cambios   |  hash, diff estructural, diff semántico
+------------------------+
        |
        v
+------------------------+
| Procesamiento Docs     |  extracción, chunking, embeddings
+------------------------+
        |
        v
+------------------------+
| Base de Conocimiento   |  PostgreSQL + pgvector; documentos,
|                        |  versiones, obligaciones, evidencia
+------------------------+
        |
        v
+------------------------+     +---------------------------+
| Agent Runtime          | <-- | Perfil Regulatorio        |
| (análisis + riesgo)    |     | por Estación (el moat)    |
+------------------------+     +---------------------------+
        |
        v
+------------------------+
| Revisión Humana        |  umbral por confianza/severidad
+------------------------+
        |
        v
+------------------------+
| Alertas, Tareas,       |  dashboard, email, WhatsApp,
| Calendario, Expediente |  exportes de auditoría
+------------------------+
```

### Principios del agente
- Agnóstico de proveedor LLM mediante una interfaz común (`generate` / `stream` / `embed`): OpenAI, Anthropic, Gemini, OpenRouter, Ollama, vLLM, LM Studio.
- Orientado a herramientas (tool registry), auditable, explicable, con replay de corridas.
- Flujo: Goal → Planner → Tools → Observación → Razonamiento → Evaluación → Recomendación.

### Base de conocimiento
Almacena documentos fuente, snapshots inmutables, chunks y embeddings (pgvector), obligaciones mapeadas, alertas y evidencia — el sustrato del motor de aplicabilidad y del expediente de auditoría.

### Agent REPL (operación y depuración)
Consola interactiva (`agent repl`) para el equipo interno y soporte: `run daily-scan`, `show alerts`, `inspect document`, `replay run`, `evaluate alert`, `search obligations`, `compare versions`. Es la herramienta que hace tangible la trazabilidad del principio 4 de la sección 7: cualquier corrida se puede reproducir paso a paso.

### Herramientas núcleo
`crawl_url`, `crawl_site`, `download_document`, `extract_text`, `compare_documents`, `classify_regulation`, **`match_applicability`** (nuevo — cruza cambio vs. perfil de estación), `evaluate_risk`, `search_knowledge_base`, `create_alert`, `create_task`, `notify_user` (email/WhatsApp), `save_evidence`.

### Stack técnico
Node.js, TypeScript, Crawlee, Playwright, PostgreSQL + pgvector, Redis, BullMQ, S3-compatible, Next.js. Monorepo: `/apps` (api, dashboard, worker, cli) y `/packages` (agent-runtime, crawler, llm-providers, tool-registry, knowledge-base, schemas, prompts, evaluators, shared).

---

## 11. Roadmap

### Fase 1 — Detección con evidencia (el motor)
- Crawlers DOF + SAT + CNE, detección de cambios, almacenamiento de evidencia inmutable.
- Corpus inicial: mapear las ~25 obligaciones recurrentes núcleo del expendio de gasolina.
- **Entregable demostrable:** "detectamos y archivamos todo lo publicado, con diff".

### Fase 2 — Inteligencia (el cerebro)
- Clasificación AI, resúmenes con cita, score de riesgo, **motor de aplicabilidad v1** sobre perfiles de estación.
- Pipeline de revisión humana con umbrales.
- **Entregable demostrable:** los momentos WOW 1, 2 y 3.

### Fase 3 — Acción (el producto vendible) → **lanzamiento con 5–10 clientes de diseño**
- Tareas, calendario de obligaciones, notificaciones email + WhatsApp, dashboard, expediente de auditoría exportable.
- **Entregable demostrable:** los momentos WOW 4 y 5; demo killer del diagnóstico inicial.

### Fase 4 — Escala
- Multi-tenant SaaS, billing, organizaciones y roles, plan Gestor multi-cliente, ASEA + PROFECO + STPS como fuentes adicionales.

---

## 12. Riesgos y Mitigaciones

| Riesgo | Mitigación |
|---|---|
| Alucinación / interpretación errónea del LLM | Citas obligatorias, score de confianza, revisión humana en alto riesgo, evals continuos por tipo de documento |
| Cambios en portales gubernamentales rompen crawlers | Monitoreo de salud por fuente, alertas internas, diseño de scrapers por capas |
| Percepción de "esto sustituye a mi gestor" genera resistencia | Posicionar al gestor como canal (Persona 3, plan multi-cliente) |
| Responsabilidad por omisión (no detectamos algo) | SLA claro de fuentes cubiertas, métrica de falsos negativos con tolerancia cero, términos de servicio explícitos |
| Volatilidad regulatoria extrema (p. ej. reforma CRE→CNE) | Es nuestro mejor argumento de venta, no un riesgo: cada reforma valida el producto |

---

## 13. Visión a Largo Plazo

Convertirse en el **sistema operativo de cumplimiento del sector energético en Latinoamérica**: empezar con expendio de gasolina en México, expandir a gas LP, transporte y almacenamiento, y replicar el modelo en mercados con dolor regulatorio comparable (Colombia, Perú, Brasil). El moat se construye con cada perfil regulatorio de estación y cada obligación mapeada: un grafo propietario de "qué aplica a quién" que ningún boletín jurídico ni LLM genérico puede replicar.

---

## Fuentes

[^1]: One Goal ERP / AB Pro Systems, ["Anexo 30: Incumplimiento y Multas del SAT para el Sector de Hidrocarburos"](https://www.abprosystems.com/blog/anexo-30-multas-para-hidrocarburos) — multas de hasta $5 millones MXN, suspensión de actividades y clausura. Ver también [SAT, minisitio oficial de Controles Volumétricos](https://www.sat.gob.mx/minisitio/ControlesVolumetricos/index.html) y [PwC México, "Controles volumétricos 2025"](https://www.pwc.com/mx/es/impuestos/novedades-fiscales/controles-volumetricos-2025.html).
[^2]: El Imparcial (sep 2025), ["Nueva Comisión de Energía sancionó a empresas irregulares por 450 millones de pesos y canceló 35 permisos"](https://www.elimparcial.com/mexico/2025/09/04/nueva-comision-de-energia-que-sustituyo-a-la-cre-sanciono-a-empresas-irregulares-de-hidrocarburos-y-energia-por-450-millones-de-pesos-ademas-de-que-cancelo-35-permisos/).
[^3]: Infobae (dic 2025), ["Profeco y ASEA sancionan a 161 gasolineras y presentan 43 denuncias por irregularidades en litros despachados"](https://www.infobae.com/mexico/2025/12/20/profeco-y-asea-sancionan-a-161-gasolineras-y-presentan-43-denuncias-por-irregularidades-en-litros-despachados/) — operativo extraordinario: 230 estaciones verificadas, 780 instrumentos de medición inmovilizados.
[^4]: Factor Energético, ["Las 9 causales de inmovilización de Profeco a estaciones de servicio"](https://factorenergetico.mx/las-9-causales-de-inmovilizacion-de-profeco-a-estaciones-de-servicio/).
[^5]: Holland & Knight (oct 2025), ["Reglamento de la Ley del Sector Hidrocarburos en México"](https://www.hklaw.com/en/insights/publications/2025/10/reglamento-de-la-ley-del-sector-hidrocarburos-en-mexico) — publicado el 3 de octubre de 2025, sustituye los reglamentos de 2014.
[^6]: Kavanagh Gorozpe, ["Nuevo Reglamento de la Ley del Sector Hidrocarburos"](https://www.k-g.com.mx/en/nuevo-reglamento-de-la-ley-del-sector-hidrocarburos/) — eliminación de la renovación de permisos al vencimiento. Ver también [Ley de la Comisión Nacional de Energía (texto oficial, Cámara de Diputados)](https://www.diputados.gob.mx/LeyesBiblio/pdf/LCNE.pdf).
[^7]: Petróleo y Energía (ene 2026), ["Las gasolineras con mayor presencia en México 2026"](https://petroleoenergia.com/industrias/oil-gas/las-gasolineras-con-mayor-presencia-en-mexico-2026/) — más de 14,200 estaciones con permiso vigente; Pemex, Mobil y G500 concentran ~70%.
[^8]: Milenio, ["Estaciones de servicio crecerán en 2026: asociación gasolinera (AMPES)"](https://www.milenio.com/negocios/estaciones-servicio-creceran-2026-asociacion-gasolinero) — proyección de crecimiento de 3.5% por liberación de nuevos permisos.

> **Nota metodológica:** los precios de los planes y los honorarios de gestores externos son hipótesis internas, no datos de fuente pública; se validan con los primeros clientes de diseño del MVP. Las cifras de sanciones citadas provienen de medios y despachos especializados; antes de la presentación final se recomienda verificar los montos directamente contra el CFF vigente y los comunicados oficiales de PROFECO/ASEA/CNE en gob.mx.
