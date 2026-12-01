import type { Workflow } from '../../packages/shared/index';
import { reviewAction } from '../connectors/review-actions';
import {
  describeReviewResources,
  resourcesForReview,
  type ReviewResources,
} from '../evolution-review-resources';
import { reviewAgentSettings } from '../evolution-review-settings';
import { redactInput } from '../redact-input';
import type { reviewFocus } from './review-context';

export function reviewGraphContext(
  graph: Workflow,
  catalog: ReviewResources,
  focus: ReturnType<typeof reviewFocus>,
) {
  const relevant = graph.nodes.filter(
    (node) => node.id === focus.focal || focus.adjacent.has(node.id),
  );
  const skillIds = new Set(
    relevant.flatMap((node) => (node.type === 'agent' && node.skill ? [node.skill] : [])),
  );
  const search = [
    graph.goal,
    ...relevant.flatMap((node) => (node.type === 'agent' ? [node.instructions] : [node.type])),
  ].join(' ');
  return {
    goal: redactInput(graph.goal).slice(0, 1000),
    metric: graph.metric,
    resources: describeReviewResources(resourcesForReview(graph, catalog), skillIds, search),
    accessRequests: catalog.capabilities.slice(0, 12).map(({ id, name, available }) => ({
      key: id,
      name: redactInput(name).slice(0, 100),
      available,
    })),
    nodes: graph.nodes.map((node) => {
      if (node.type === 'action') return reviewAction(node);
      if (node.type !== 'agent') return { id: node.id, type: node.type };
      const focused = node.id === focus.focal;
      const nearby = focus.adjacent.has(node.id);
      return {
        id: node.id,
        type: node.type,
        settings: reviewAgentSettings(node),
        instructions: redactInput(node.instructions).slice(0, focused ? 1200 : nearby ? 350 : 100),
        handoffFrom: node.handoffFrom,
        localSkillRevision: node.skillRevision && {
          mode: node.skillRevision.mode,
          ...(focused && {
            instructions: redactInput(node.skillRevision.instructions).slice(0, 500),
          }),
        },
      };
    }),
    edges: graph.edges.map(({ handoff, ...edge }) => ({
      ...edge,
      ...(handoff && {
        handoff: {
          mode: handoff.mode,
          fields: handoff.fields.map(({ name, type }) => ({ name, type })),
        },
      }),
    })),
  };
}
