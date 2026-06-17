import { eq, and, ne } from 'drizzle-orm';
import { db, verdicts } from '@sentinel/db';
import { defineValidator } from '../harness/types.js';

/**
 * Final confidence = min(risk confianza, judge score). Below the threshold
 * (CONFIDENCE_THRESHOLD, default 70) the run's verdicts are marked
 * requiere_revision — a visible state; there is no human queue in this MVP.
 */
export const confidenceThreshold = defineValidator({
  name: 'confidence-threshold',
  description: 'min(confianza del riesgo, score del judge) must reach the threshold or verdicts become requiere_revision.',
  appliesTo: { kind: 'run' },
  async run(ctx) {
    if (!ctx.state.analysisId) {
      return { status: 'passed', details: { note: 'short-circuited: no analysis was produced' } };
    }
    const threshold = Number(process.env.CONFIDENCE_THRESHOLD ?? 70);
    const final = Math.min(ctx.state.confianza ?? 100, ctx.state.judgeScore ?? 100);
    ctx.state.finalConfidence = final;

    if (final >= threshold) {
      return {
        status: 'passed',
        score: final,
        details: { final, threshold, confianza: ctx.state.confianza, judgeScore: ctx.state.judgeScore },
      };
    }

    const demoted = await db
      .update(verdicts)
      .set({ verdict: 'requiere_revision' })
      .where(and(eq(verdicts.analysisId, ctx.state.analysisId), ne(verdicts.verdict, 'no_aplica')))
      .returning({ id: verdicts.id });
    return {
      status: 'warning',
      score: final,
      details: {
        final,
        threshold,
        confianza: ctx.state.confianza,
        judgeScore: ctx.state.judgeScore,
        action: `marked ${demoted.length} verdict(s) as requiere_revision`,
      },
    };
  },
});
