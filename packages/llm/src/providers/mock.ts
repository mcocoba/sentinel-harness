import { createHash } from 'node:crypto';
import type { GenerateOptions, GenerateResult, LlmClient } from '../types.js';

/**
 * Deterministic chat client so dev/CI/demo run fully offline.
 *
 * It recognizes the harness prompt protocol:
 *  - Tool-internal prompts carry `### TASK: <tool_name>` in the system prompt,
 *    a `## DOCUMENT TEXT` section and an optional `## CONTEXT` JSON section.
 *  - Agent-loop prompts carry `### AGENT: <name>`; tool results appear in the
 *    transcript as user messages prefixed `TOOL RESULT (<tool>):`.
 *
 * All "citations" it emits are verbatim substrings of the document text in the
 * prompt — except when the text contains the marker CITA-FALSIFICADA-E2E,
 * which makes it fabricate a quote so citation-grounding can be tested.
 */
export class MockChatClient implements LlmClient {
  readonly provider = 'mock';
  readonly model = 'policy-v1';

  async generate(opts: GenerateOptions): Promise<GenerateResult> {
    const system = opts.system ?? '';
    const transcript = opts.messages;
    const allText = transcript.map((m) => m.content).join('\n');

    let payload: unknown;
    const task = /### TASK: (\S+)/.exec(system)?.[1];
    const agent = /### AGENT: (\S+)/.exec(system)?.[1];

    if (task) payload = this.runTask(task, allText);
    else if (agent) payload = this.runAgentPolicy(agent, transcript);
    else payload = { note: 'mock response' };

    const text = JSON.stringify(payload, null, 2);
    return {
      text,
      provider: this.provider,
      model: this.model,
      promptTokens: Math.round(allText.length / 4),
      completionTokens: Math.round(text.length / 4),
    };
  }

  // ---------- tool-level tasks ----------

  private runTask(task: string, prompt: string): unknown {
    const docText = section(prompt, 'DOCUMENT TEXT');
    const context = parseJsonSection(prompt, 'CONTEXT');
    switch (task) {
      case 'classify_regulation':
        return this.classify(docText);
      case 'evaluate_risk':
        return this.evaluateRisk(docText);
      case 'match_company':
        return this.matchCompany(docText, context);
      default:
        return { note: `mock has no policy for task ${task}` };
    }
  }

  private classify(text: string): unknown {
    const relevant = /combustible|gasolin|expendio|hidrocarburo|petrol[ií]fero|volum[eé]tric|carta porte/i.test(text);
    const falsified = text.includes('CITA-FALSIFICADA-E2E');
    return {
      relevant,
      category: relevant ? 'obligacion_operativa' : 'no_aplica_sector',
      affectedActivities: relevant ? ['expendio de combustibles'] : [],
      reason: relevant
        ? 'El documento impone obligaciones a participantes del mercado de combustibles.'
        : 'El documento no se relaciona con el sector de expendio de combustibles.',
      confidence: 90,
      citations: [
        {
          quote: falsified
            ? 'Los contribuyentes deberán presentar el aviso ante la Agencia Nacional de Combustibles a más tardar en enero.'
            : pickQuote(text, /oblig|deber|combustible|expendio|acuerdo/i),
          note: 'Fragmento que motiva la clasificación',
        },
      ],
    };
  }

  private evaluateRisk(text: string): unknown {
    const seed = hashInt(text);
    const score = (offset: number, min: number, span: number) => min + ((seed >> offset) % span);
    const riskFiscal = score(0, 55, 30);
    const riskOperativo = score(4, 55, 30);
    const riskLegal = score(8, 55, 30);
    const urgencia = score(12, 50, 40);
    const confianza = 80 + (seed % 12);
    const maxRisk = Math.max(riskFiscal, riskOperativo, riskLegal);
    return {
      summary:
        'El documento establece una obligación regulatoria con plazo definido para participantes del sector de combustibles; el incumplimiento expone a sanciones administrativas.',
      impact:
        'Las empresas alcanzadas deben ajustar su operación y presentar la documentación exigida antes del plazo.',
      recommendation:
        'Verificar si el perfil regulatorio de cada empresa cae dentro del supuesto de la norma y preparar el trámite con anticipación.',
      riskFiscal,
      riskOperativo,
      riskLegal,
      urgencia,
      confianza,
      riskLevel: maxRisk >= 80 ? 'Alto' : maxRisk >= 65 ? 'Medio' : 'Bajo',
      effectiveAt: parseSpanishDate(text, /entrar[áa] en vigor el\s+(\d{1,2}) de (\w+) de (\d{4})/i),
      deadline: parseSpanishDate(text, /(?:a m[áa]s tardar el|antes del)\s+(\d{1,2}) de (\w+) de (\d{4})/i),
      citations: [
        { quote: pickQuote(text, /deber|oblig|presentar|acreditar/i), note: 'Obligación principal' },
        { quote: pickQuote(text, /vigor|plazo|tardar|transitorio/i), note: 'Plazo' },
      ],
    };
  }

  private matchCompany(text: string, context: Record<string, unknown>): unknown {
    const company = (context.company ?? {}) as {
      hasOwnTransport?: boolean;
      name?: string;
    };
    const ownTransportRule = /transport\w*\s+(?:su\s+)?propio/i.test(text);
    const applies = ownTransportRule ? company.hasOwnTransport === true : true;
    return {
      verdict: applies ? 'aplica' : 'no_aplica',
      recommendedAction: applies
        ? 'Preparar y presentar la documentación exigida por el acuerdo antes del plazo señalado.'
        : 'Sin acción requerida; conservar este análisis como constancia.',
      deadline: applies
        ? parseSpanishDate(text, /(?:a m[áa]s tardar el|antes del)\s+(\d{1,2}) de (\w+) de (\d{4})/i)
        : undefined,
      rationale: ownTransportRule
        ? company.hasOwnTransport
          ? `${company.name ?? 'La empresa'} realiza el transporte de su propio combustible, por lo que cae en el supuesto de la norma.`
          : `${company.name ?? 'La empresa'} recibe el producto mediante distribuidores autorizados y no transporta combustible propio.`
        : 'La obligación es de aplicación general para el expendio de combustibles.',
      confidence: 85,
      citations: [{ quote: pickQuote(text, /transport|oblig|deber/i), note: 'Supuesto normativo' }],
    };
  }

  // ---------- agent loop policies ----------

  private runAgentPolicy(agent: string, transcript: Array<{ content: string }>): unknown {
    const toolResults = collectToolResults(transcript);
    const context = parseJsonSection(transcript[0]?.content ?? '', 'CONTEXT');

    switch (agent) {
      case 'orchestrator':
        return this.orchestrate(context, toolResults);
      case 'classifier':
        return this.singleToolAgent('classify_regulation', { documentId: context.documentId }, toolResults);
      case 'risk-analyst':
        return this.singleToolAgent('evaluate_risk', { documentId: context.documentId }, toolResults);
      case 'applicability-matcher':
        return this.singleToolAgent(
          'match_company',
          { analysisId: context.analysisId, companyId: context.companyId },
          toolResults,
        );
      case 'judge':
        return this.judge(context, toolResults);
      default:
        return { action: 'finish', output: { note: `mock has no policy for agent ${agent}` } };
    }
  }

  private singleToolAgent(
    tool: string,
    input: Record<string, unknown>,
    results: Map<string, unknown[]>,
  ): unknown {
    const done = results.get(tool)?.at(-1);
    if (!done) {
      return { action: 'use_tool', plan: `Call ${tool} and return its result.`, tool, input };
    }
    return { action: 'finish', output: done };
  }

  private orchestrate(context: Record<string, unknown>, results: Map<string, unknown[]>): unknown {
    const spawns = (results.get('spawn_subagent') ?? []) as Array<{
      agent: string;
      output: Record<string, unknown>;
    }>;
    const byAgent = (name: string) => spawns.filter((s) => s.agent === name);
    const documentId = context.documentId;

    const classifier = byAgent('classifier').at(-1);
    if (!classifier) {
      return {
        action: 'use_tool',
        plan: 'Classify the document; if relevant, analyze risk and match every active company.',
        tool: 'spawn_subagent',
        input: { agent: 'classifier', goal: 'Classify the regulatory relevance of the document', context: { documentId } },
      };
    }
    if (classifier.output.relevant !== true) {
      return {
        action: 'finish',
        output: {
          relevant: false,
          reason: classifier.output.reason ?? 'Documento no relevante para el sector',
          analysisId: null,
          verdicts: [],
        },
      };
    }

    const analyst = byAgent('risk-analyst').at(-1);
    if (!analyst) {
      return {
        action: 'use_tool',
        tool: 'spawn_subagent',
        input: { agent: 'risk-analyst', goal: 'Produce executive risk analysis with citations', context: { documentId } },
      };
    }
    const analysisId = analyst.output.analysisId;

    const companiesResult = (results.get('list_companies') ?? []).at(-1) as
      | { companies: Array<{ id: string; name: string }> }
      | undefined;
    if (!companiesResult) {
      return { action: 'use_tool', tool: 'list_companies', input: {} };
    }

    const matched = new Set(
      byAgent('applicability-matcher').map((s) => (s.output as { companyId?: string }).companyId),
    );
    const pending = companiesResult.companies.find((c) => !matched.has(c.id));
    if (pending) {
      return {
        action: 'use_tool',
        tool: 'spawn_subagent',
        input: {
          agent: 'applicability-matcher',
          goal: `Decide whether the analyzed regulation applies to ${pending.name}`,
          context: { documentId, analysisId, companyId: pending.id },
        },
      };
    }

    return {
      action: 'finish',
      output: {
        relevant: true,
        analysisId,
        verdicts: byAgent('applicability-matcher').map((s) => ({
          companyId: (s.output as { companyId?: string }).companyId,
          verdict: (s.output as { verdict?: string }).verdict,
        })),
        reason: 'Análisis y veredictos completados para todas las empresas activas.',
      },
    };
  }

  private judge(context: Record<string, unknown>, results: Map<string, unknown[]>): unknown {
    const docText = results.get('get_document_text')?.at(-1) as { contentText?: string } | undefined;
    if (!docText) {
      return {
        action: 'use_tool',
        plan: 'Read the archived source text, then score the analysis against it.',
        tool: 'get_document_text',
        input: { documentId: context.documentId },
      };
    }
    const seed = hashInt(JSON.stringify(context.analysis ?? '') + (docText.contentText ?? ''));
    const fidelity = 82 + (seed % 12);
    const completeness = 80 + ((seed >> 3) % 12);
    return {
      action: 'finish',
      output: {
        fidelity,
        completeness,
        verdict: 'approve',
        reasons: [
          'El resumen refleja la obligación principal del texto fuente.',
          'Las citas corresponden a pasajes textuales del documento.',
          'No se detectaron afirmaciones sin sustento en la fuente.',
        ],
      },
    };
  }
}

// ---------- prompt parsing helpers ----------

function section(text: string, name: string): string {
  const re = new RegExp(`## ${name}\\n([\\s\\S]*?)\\n## END ${name}`, 'm');
  return re.exec(text)?.[1] ?? '';
}

function parseJsonSection(text: string, name: string): Record<string, unknown> {
  try {
    const raw = section(text, name);
    return raw ? (JSON.parse(raw) as Record<string, unknown>) : {};
  } catch {
    return {};
  }
}

function collectToolResults(transcript: Array<{ content: string }>): Map<string, unknown[]> {
  const map = new Map<string, unknown[]>();
  for (const msg of transcript) {
    const m = /^TOOL RESULT \(([\w-]+)\):\n([\s\S]*)$/.exec(msg.content);
    if (!m) continue;
    try {
      const list = map.get(m[1]) ?? [];
      list.push(JSON.parse(m[2]));
      map.set(m[1], list);
    } catch {
      // ignore unparseable results
    }
  }
  return map;
}

/** Picks a verbatim quote (a slice of one line) matching the pattern, or the first long line. */
function pickQuote(text: string, pattern: RegExp): string {
  const lines = text.split('\n').filter((l) => l.trim().length >= 40);
  const line = lines.find((l) => pattern.test(l)) ?? lines[0] ?? text.slice(0, 120);
  if (line.length <= 160) return line;
  const cut = line.lastIndexOf(' ', 160);
  return line.slice(0, cut > 80 ? cut : 160);
}

const MONTHS: Record<string, string> = {
  enero: '01', febrero: '02', marzo: '03', abril: '04', mayo: '05', junio: '06',
  julio: '07', agosto: '08', septiembre: '09', octubre: '10', noviembre: '11', diciembre: '12',
};

function parseSpanishDate(text: string, pattern: RegExp): string | undefined {
  const m = pattern.exec(text);
  if (!m) return undefined;
  const month = MONTHS[m[2].toLowerCase()];
  if (!month) return undefined;
  return `${m[3]}-${month}-${m[1].padStart(2, '0')}`;
}

function hashInt(input: string): number {
  return createHash('sha256').update(input).digest().readUInt32BE(0);
}
