import type { Handoff } from '../../packages/shared/handoff';
import type { Provider } from '../providers';
import type { openVersions } from '../versions';
import type { openRunHistory } from '../run-history';
import type { openArtifacts } from '../artifacts';
import type { PromptSnapshot } from '../settings/prompts';
import { previewRecordedHandoff, recordedHandoffInput } from '../handoff/recorded';
import { suggestHandoff } from '../handoff/propose';
import { ReviewRequestError } from './evolution-review';

export function handoffTools(options: {
  versions: ReturnType<typeof openVersions>;
  history: ReturnType<typeof openRunHistory>;
  artifacts: ReturnType<typeof openArtifacts>;
  provider?: Provider;
  handoffMapper?: () => Provider | undefined;
  snapshot?: () => PromptSnapshot;
  busy: () => boolean;
  reserve: (work: Promise<unknown>) => void;
}) {
  const { versions, history, artifacts, provider } = options;
  return async (
    id: string,
    request: {
      runId: string;
      from: string;
      to: string;
      handoff?: Handoff;
    },
    clientSignal: AbortSignal,
  ) => {
    const { runId, from, to, handoff } = request;
    if (versions.isArchived(id))
      throw new ReviewRequestError('Restore the workflow before reviewing a handoff.', 409);
    const head = versions.head(id);
    const graph = head ? versions.get(id, head) : undefined;
    const receiver = graph && graph.nodes.find((node) => node.id === to);
    if (
      !graph ||
      graph.entry === to ||
      from === to ||
      receiver?.type !== 'agent' ||
      !graph.nodes.some(
        (node) => node.id === from && (node.type === 'agent' || node.type === 'action'),
      )
    )
      throw new ReviewRequestError(
        'Save an output step and a downstream agent before using recorded samples.',
        409,
      );
    const input = recordedHandoffInput(history, artifacts, id, runId, from);
    if (!input)
      throw new ReviewRequestError('Select a finished run with output from the sending step.', 404);
    const needsModel = !handoff || handoff.mode === 'extract';
    if (needsModel && options.busy())
      throw new ReviewRequestError('Wait for the current agent run to finish.', 409);
    if (!handoff && !provider)
      throw new ReviewRequestError(
        'Configure an Evolution judge in Settings to suggest a handoff.',
        503,
      );

    const signal = AbortSignal.any([clientSignal, AbortSignal.timeout(45000)]);
    const task = (async () => {
      const proposed =
        handoff ??
        (provider && (await suggestHandoff(provider, receiver.instructions, input, signal)));
      if (!proposed) return { handoff: null, preview: null };
      const mapper = proposed.mode === 'extract' ? options.handoffMapper?.() : undefined;
      const preview = await previewRecordedHandoff(
        input,
        proposed,
        signal,
        mapper,
        options.snapshot?.(),
      );
      signal.throwIfAborted();
      return { handoff: proposed, preview };
    })();
    if (needsModel) options.reserve(task);
    return task;
  };
}
