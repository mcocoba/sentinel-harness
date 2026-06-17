import { resolveRouting } from '@sentinel/llm';
import { defineValidator } from '../harness/types.js';

interface JudgeOutput {
  fidelity: number;
  completeness: number;
  verdict: 'approve' | 'reject';
  reasons: string[];
}

/**
 * Spawns the `judge` sub-agent (validation role → a DIFFERENT provider than
 * analysis) right after risk-analyst finishes. Its score feeds the
 * confidence-threshold validator; a reject is visible but only blocks through
 * the threshold.
 */
export const crossModelJudge = defineValidator({
  name: 'cross-model-judge',
  description: 'Cross-model critic scoring fidelity and completeness (0-100, fixed rubric) of the analysis.',
  appliesTo: { kind: 'agent', name: 'risk-analyst' },
  async run(ctx) {
    const routing = resolveRouting();
    const result = await ctx.spawn('judge', 'Score the analysis against the archived source text', {
      documentId: ctx.state.documentId,
      analysis: ctx.agentOutput,
    });
    const output = result.output as JudgeOutput;
    const score = Math.min(output.fidelity, output.completeness);
    ctx.state.judgeScore = score;
    return {
      status: output.verdict === 'approve' ? 'passed' : 'failed',
      score,
      details: {
        fidelity: output.fidelity,
        completeness: output.completeness,
        verdict: output.verdict,
        reasons: output.reasons,
        judgeRunId: result.runId,
        judgeModel: `${routing.validation.provider}:${routing.validation.model}`,
        analysisModel: `${routing.analysis.provider}:${routing.analysis.model}`,
      },
    };
  },
});
