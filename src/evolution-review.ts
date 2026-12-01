import { improvementOperations } from './improvements/review-instructions';
import { prepareReviewContext, reviewFocus } from './improvements/review-context';
import { reviewGraphContext } from './improvements/review-graph-context';
import type { ReviewSummarizer } from './improvements/review-summarizer';
import { promptText, type PromptSnapshot } from './settings/prompts';
import { z } from 'zod';
import type { Workflow } from '../packages/shared/index';
import { type EvidenceContext, type recordedReviewEvidence } from './evolution-review-evidence';
import {
  EvolutionFailure,
  EvolutionResponseFormatError,
  readEvolutionResponse,
} from './evolution-response';
import type { Provider } from './providers';
import { reviewChange, validateReviewChange } from './evolution-review-change';
import { emptyReviewResources, type ReviewResources } from './evolution-review-resources';

const reasonLimit = 2400;
const reviewFormat =
  'Return one JSON object with a top-level reason and recommendation. Put the reason in one non-empty string, ideally under 900 characters, covering the issue, expected effect and how to check it. If no excerpt supports a change, set recommendation to null.';

const verdict = z.object({
  reason: z.string().trim().min(1).max(reasonLimit),
  recommendation: z
    .object({
      change: reviewChange,
      evidenceId: z.string().trim(),
    })
    .nullish(),
});

export async function reviewRecordedRun(
  provider: Provider,
  graph: Workflow,
  runId: string,
  evidence: ReturnType<typeof recordedReviewEvidence>,
  signal: AbortSignal,
  catalog: ReviewResources = emptyReviewResources,
  prompts?: PromptSnapshot,
  summarize?: ReviewSummarizer,
) {
  const context = await prepareReviewContext(graph, runId, evidence, signal, prompts, summarize);
  const graphContext = reviewGraphContext(graph, catalog, reviewFocus(graph, evidence));
  const prompt =
    promptText('review', prompts) +
    ' ' +
    'For execution settings use {kind:"configure_agents",steps:[{step,instructions?,skill?,capabilities?,artifactName?,maxToolCalls?,maxToolOutputChars?,maxOutputChars?}]}. Include only fields that change. Add an artifact name only where none is configured. Tool calls must be 1–128 and character limits 4000–128000. ' +
    improvementOperations +
    ' ' +
    'Sources are excerpts. A clipped excerpt or a saved output at its capture limit cannot establish that the original output ended there or omitted later items. Only claim an omission when the evidence establishes it independently. ' +
    reviewFormat +
    ' A recommendation has an evidenceId copied from the sources and a change. Do not copy or paraphrase the source into a quote field. For prompt updates use {kind:"update_prompt",step,instructions}. To insert an agent use {kind:"add_step",step,before?,after?,instructions,skill?,capabilities?,downstreamInstructions?} with exactly one insertion point and a unique short ID. Inserting before the entry makes the new step the entry. When inserting before an agent, use downstreamInstructions to have that agent consume the new step’s handoff. To remove an agent that does not save an artifact, use {kind:"delete_step",step}. ' +
    'Use the summary as a lead and verify it against the original excerpts. Cite only the supplied excerpts. Do not claim the recommendation was executed or improved a measured score.\n' +
    JSON.stringify({ ...graphContext, ...context });
  async function check(input: string) {
    const review = readEvolutionResponse(
      await provider.run(input, signal),
      verdict,
      'The recorded run reviewer',
    );
    const source = context.sources.find((item) => item.id === review.recommendation?.evidenceId);
    if (review.recommendation && !source)
      throw new EvolutionResponseFormatError(
        'The reviewer selected an evidence ID that is not in the recorded run.',
      );
    try {
      return {
        review,
        source,
        planned:
          review.recommendation &&
          validateReviewChange(graph, review.recommendation.change, catalog),
      };
    } catch (error) {
      if (!(error instanceof EvolutionFailure)) throw error;
      throw new EvolutionResponseFormatError(error.message);
    }
  }
  let decision;
  try {
    decision = await check(prompt);
  } catch (error) {
    if (!(error instanceof EvolutionResponseFormatError) || signal.aborted) throw error;
    decision = await check(
      prompt +
        '\nRegenerate the response. ' +
        error.message +
        ' ' +
        reviewFormat +
        ` The reason must fit within ${reasonLimit} characters. When recommending a change, use an exact evidenceId from the sources.`,
    );
  }
  const { review, source, planned } = decision;
  if (!planned || !source) return { runId, reason: review.reason, recommendation: null };
  return {
    runId,
    reason: review.reason,
    recommendation: {
      change: planned.change,
      preview: planned.preview,
      evidenceStep: source.step,
      evidenceKind: source.kind,
      quote: source.text,
      evidenceContext: source.context as EvidenceContext | undefined,
    },
  };
}

export type RecordedRunReview = Awaited<ReturnType<typeof reviewRecordedRun>>;

type Decision = { choice: 'yes' | 'no'; version: string | null };
export type SavedRecordedReview = RecordedRunReview & {
  test?: import('./improvements/results').ImprovementTest;
  id: number;
  version: string;
  decision: Decision | null;
};

export function restoreRecordedReview(value: unknown): RecordedRunReview {
  const result = value as RecordedRunReview;
  // Reviews created before graph editing stored the prompt change as flat fields.
  const proposal = result.recommendation;
  if (!proposal || proposal.change) return result;
  const old = proposal as unknown as {
    step: string;
    instructions: string;
    currentInstructions: string;
    evidenceStep: string;
    evidenceKind: string;
    quote: string;
  };
  return {
    ...result,
    recommendation: {
      change: { kind: 'update_prompt', step: old.step, instructions: old.instructions },
      preview: {
        currentInstructions: old.currentInstructions,
        instructions: old.instructions,
        addedEdges: [],
        removedEdges: [],
        entry: null,
      },
      evidenceStep: old.evidenceStep,
      evidenceKind: old.evidenceKind,
      quote: old.quote,
      evidenceContext: undefined,
    },
  };
}
