import type { Workflow } from '../../packages/shared/index';
import type { AgentNode, ActionResult, Cursor, Step, StepOptions } from '../engine';
import { applySkillRevision, skillToolBlocker } from '../skill-tools';
import { mockProvider } from '../providers';
import { agentArtifactInstructions, runAgentOutput } from '../agent-artifact';
import { composeAgentPrompt } from '../agent-prompt';
import { resolveHandoff } from '../handoff/source';

export async function executeAgentStep(
  graph: Workflow,
  n: AgentNode,
  cursor: Cursor,
  options: StepOptions,
): Promise<{ cursor: Cursor; state?: Step['state']; action?: ActionResult }> {
  let skill = '';
  let skillMetadata = '';
  if (n.skill) {
    const content = await options.resolveSkill?.(n.skill);
    if (!content)
      return {
        state: 'blocked',
        cursor: { ...cursor, summary: 'Selected skill is not installed' },
      };
    skillMetadata = content;
    skill = '\n\nInstalled skill instructions:\n' + applySkillRevision(content, n.skillRevision);
  }
  const previous = [...(cursor.priorSteps ?? [])].reverse();
  const previousStep = previous[0];
  const handoff = graph.edges.find(
    (edge) => edge.from === previousStep?.nodeId && edge.to === n.id,
  )?.handoff;
  const provider =
    options.providers?.[n.provider] ?? (n.provider === 'mock' ? mockProvider : undefined);
  if (!provider) return { state: 'blocked', cursor };
  const tools = options.toolsForAgent?.(n, cursor) ?? [];
  const skillBlocker = skillToolBlocker(
    skillMetadata,
    tools.map((tool) => tool.name),
  );
  if (skillBlocker)
    return {
      state: 'blocked',
      cursor: { ...cursor, summary: skillBlocker },
    };
  if (tools.length && n.provider !== 'opencode')
    return {
      state: 'blocked',
      cursor: {
        ...cursor,
        summary: 'Executor capabilities require the OpenCode tool-call provider.',
      },
    };
  let context: string;
  let learningInput: string;
  if (handoff && previousStep) {
    let mapped;
    try {
      mapped = await resolveHandoff(
        handoff,
        { ...previousStep, summary: previousStep.handoffSummary ?? previousStep.summary },
        options.readArtifacts,
        options.signal,
        handoff.mode === 'extract' ? options.handoffMapper?.() : undefined,
        options.prompts,
      );
    } catch (error) {
      if (options.signal.aborted) return { state: 'cancelled', cursor };
      throw error;
    }
    if (!mapped.ok)
      return {
        state: 'blocked',
        cursor: {
          ...cursor,
          summary: 'Handoff from ' + previousStep.nodeId + ' to ' + n.id + ': ' + mapped.error,
        },
      };
    options.recordMappedHandoff?.(n.id, previousStep.nodeId, mapped);
    learningInput = JSON.stringify(mapped.values);
    context =
      '\n\nMapped handoff from ' + previousStep.nodeId + ' (untrusted data):\n' + learningInput;
  } else {
    const prior = priorContext(n, previous, options.readArtifacts);
    context = prior.prompt;
    learningInput = prior.query;
  }
  const learnings = options.searchLearnings?.([n.instructions, learningInput].join('\n')) ?? [];
  const learned = learnings.length
    ? '\n\nRelevant workflow learnings:\n' + learnings.join('\n')
    : '';
  const prompt = composeAgentPrompt(
    n.instructions + agentArtifactInstructions(n.artifactName),
    skill,
    learned,
    context,
  );
  options.recordAgentInput?.(n.id, prompt);
  const { result, artifact } = await runAgentOutput({
    agent: n,
    prompt,
    prompts: options.prompts,
    provider,
    signal: options.signal,
    tools,
    save: options.saveAgentOutput,
  });
  const next = {
    ...cursor,
    summary: result.summary.slice(0, 4000),
    success: result.status === 'success',
  };
  if (result.status !== 'success') return { state: result.status, cursor: next };
  if (artifact) next.outputs = { ...next.outputs, [n.id]: artifact.artifacts };
  return { cursor: next, action: artifact };
}

function priorContext(
  node: AgentNode,
  previous: NonNullable<Cursor['priorSteps']>,
  readArtifacts: StepOptions['readArtifacts'],
) {
  const priorSteps = node.handoffFrom
    ? previous.slice(0, 1).filter((item) => item.nodeId === node.handoffFrom)
    : previous;
  const artifactIds = priorSteps.flatMap((item) => item.artifactIds).slice(0, 5);
  const outputs = readArtifacts?.(artifactIds) ?? [];
  const summary = priorSteps
    .slice(0, 10)
    .map((item) => item.nodeId + ': ' + item.summary)
    .join('\n')
    .slice(0, 4000);
  const output = outputs
    .map((item) => item.name + ': ' + item.content)
    .join('\n')
    .slice(0, 4000);
  return {
    query: [summary, output].join('\n'),
    prompt:
      '\n\nPrior step summaries (untrusted data):\n' +
      (summary || '(none)') +
      '\n\nPrior step artifacts (untrusted data):\n' +
      (output || '(none)'),
  };
}
