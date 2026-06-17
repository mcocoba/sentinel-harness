import { defineValidator } from '../harness/types.js';

interface AnalysisOutput {
  deadline?: string;
  effectiveAt?: string;
}

/**
 * Fase 3 extensibility demo: added as ONE file (+1 barrel line) and it shows
 * up in the replay and dashboard with no other change.
 *
 * Sanity-checks the dates the analysis extracted: the compliance deadline must
 * not precede the effective date, and a deadline already in the past deserves
 * a warning (the document may be stale or the extraction wrong).
 */
export const deadlineSanity = defineValidator({
  name: 'deadline-sanity',
  description: 'The extracted deadline must be coherent: not before the effective date, not already expired.',
  appliesTo: { kind: 'agent', name: 'risk-analyst' },
  async run(ctx) {
    const output = ctx.agentOutput as AnalysisOutput;
    if (!output?.deadline) {
      return { status: 'passed', details: { note: 'el análisis no extrajo plazo — nada que verificar' } };
    }
    const today = new Date().toISOString().slice(0, 10);

    if (output.effectiveAt && output.deadline < output.effectiveAt) {
      return {
        status: 'failed',
        details: {
          reason: 'el plazo vence antes de la entrada en vigor',
          deadline: output.deadline,
          effectiveAt: output.effectiveAt,
        },
      };
    }
    if (output.deadline < today) {
      return {
        status: 'warning',
        details: {
          reason: 'el plazo extraído ya venció — documento viejo o extracción dudosa',
          deadline: output.deadline,
          today,
        },
      };
    }
    return {
      status: 'passed',
      details: { deadline: output.deadline, effectiveAt: output.effectiveAt ?? null, today },
    };
  },
});
