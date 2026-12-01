import type { Workflow } from '../../packages/shared/index';
import { reviewExcerpts, type recordedReviewEvidence } from '../evolution-review-evidence';
import { promptText, type PromptSnapshot } from '../settings/prompts';
import type { ReviewSummarizer } from './review-summarizer';

type Excerpt = ReturnType<typeof reviewExcerpts>[number];
type RecordedEvidence = ReturnType<typeof recordedReviewEvidence>;

const evidenceBudget = 8000;
const summaryThreshold = 12000;
const expansionBudget = 16000;
const summarizedExcerptBudget = 3800;

const evidencePriority: Record<string, number> = {
  failure: 7,
  'connector outcome': 6,
  'tool activity': 5,
  'JSON artifact': 4,
  artifact: 4,
  'step output': 3,
  'provider input': 1,
};

function pack(sources: Excerpt[], budget: number) {
  const packed: Excerpt[] = [];
  const selected = new Set<string>();
  let size = 2;
  for (const source of sources) {
    if (selected.has(source.id)) continue;
    const length = JSON.stringify(source).length + (packed.length ? 1 : 0);
    if (size + length > budget) continue;
    size += length;
    selected.add(source.id);
    packed.push(source);
  }
  return { sources: packed, size };
}

export function reviewFocus(graph: Workflow, evidence: RecordedEvidence) {
  const focal =
    evidence.sources.find((source) => source.kind === 'failure')?.step ??
    evidence.sources.filter((source) => source.kind === 'step output').at(-1)?.step ??
    evidence.sources.at(-1)?.step ??
    graph.entry;
  const adjacent = new Set(
    graph.edges.flatMap(({ from, to }) => (to === focal ? [from] : from === focal ? [to] : [])),
  );
  return { focal, adjacent };
}

function rankedExcerpts(excerpts: Excerpt[], focus: ReturnType<typeof reviewFocus>) {
  const priority = (source: Excerpt) =>
    (evidencePriority[source.kind] ?? 0) +
    (source.step === focus.focal ? 8 : focus.adjacent.has(source.step) ? 4 : 0) +
    (source.id.endsWith('.1') ? 3 : 0);
  const seen = new Set<string>();
  return excerpts
    .sort((left, right) => priority(right) - priority(left))
    .filter((source) => {
      const key = JSON.stringify([source.step, source.text.replace(/\s+/g, ' ').trim()]);
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    });
}

export async function prepareReviewContext(
  graph: Workflow,
  runId: string,
  evidence: RecordedEvidence,
  signal: AbortSignal,
  prompts?: PromptSnapshot,
  summarize?: ReviewSummarizer,
) {
  const focus = reviewFocus(graph, evidence);
  const original = reviewExcerpts(evidence.sources);
  const ranked = rankedExcerpts([...original], focus);
  const fallback = pack(ranked, evidenceBudget).sources;
  const learnings = evidence.learnings.slice(0, 3).map((learning) => ({
    ...learning,
    text: learning.text.slice(0, 300),
  }));
  function payload(sources: Excerpt[]) {
    return {
      sources,
      learnings,
      focusedStep: focus.focal,
      omittedExcerpts: original.length - sources.length,
    };
  }

  if (!summarize) return payload(fallback);
  const expanded = pack(ranked, expansionBudget);
  if (expanded.size <= summaryThreshold) return payload(fallback);
  const notes = await summarize({
    runId,
    goal: graph.goal.slice(0, 500),
    focusedStep: focus.focal,
    excerpts: expanded.sources,
    guidance: promptText('reviewSummary', prompts),
    signal,
  });
  signal.throwIfAborted();
  if (!notes?.length) return payload(fallback);

  const references = new Set(notes.flatMap((note) => note.evidenceIds));
  const pinned = ['failure', 'tool activity', 'connector outcome', 'step output'].flatMap(
    (kind) => {
      const source = ranked.find((item) => item.kind === kind && item.id.endsWith('.1'));
      return source ? [source] : [];
    },
  );
  const referenced = ranked.filter((source) => references.has(source.id));
  const sources = pack([...pinned, ...referenced, ...ranked], summarizedExcerptBudget).sources;
  const sent = new Set(sources.map((source) => source.id));
  const summary = notes.filter((note) => note.evidenceIds.every((id) => sent.has(id)));
  return summary.length ? { ...payload(sources), summary } : payload(fallback);
}
