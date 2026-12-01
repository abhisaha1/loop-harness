import type { Dispatch, SetStateAction } from 'react';
import type { Connection, Edge } from '@xyflow/react';
import { newJob, type NewStep } from './saved-graph';
import type { Job } from './job-card';
import { connectWorkflowSteps, insertWorkflowStep } from './graph-editing';

type Props = {
  nodes: Job[];
  edges: Edge[];
  selected: string;
  setNodes: Dispatch<SetStateAction<Job[]>>;
  setInstructions: Dispatch<SetStateAction<Record<string, string>>>;
  setEdges: Dispatch<SetStateAction<Edge[]>>;
  setSelected: Dispatch<SetStateAction<string>>;
  setInspect: Dispatch<SetStateAction<boolean>>;
  setMessage: Dispatch<SetStateAction<string>>;
};

export function useWorkflowGraph(props: Props) {
  function connect(connection: Connection) {
    const conditional =
      props.nodes.find((node) => node.id === connection.source)?.data.spec?.type === 'condition';
    props.setEdges((items) =>
      connectWorkflowSteps(items, connection.source, connection.target, conditional, connection),
    );
  }

  function add(step: NewStep) {
    const job = newJob(step, props.nodes.length);
    const source = props.nodes.find((node) => node.id === props.selected);
    const conditional = source?.data.spec?.type === 'condition';
    const nextEdges = source
      ? insertWorkflowStep(props.edges, source.id, job.id, conditional)
      : props.edges;
    if (source && nextEdges === props.edges) {
      props.setMessage(
        conditional
          ? 'This condition already has true and false branches. Select one of its branch steps before adding another.'
          : 'Remove the mapped handoff before inserting a step on its connection.',
      );
      return;
    }
    props.setNodes((items) => [...items, job]);
    if (source) props.setEdges(nextEdges);
    props.setSelected(job.id);
    props.setInspect(true);
    props.setMessage(
      source ? `Added ${job.data.label} after ${source.data.label}.` : `Added ${job.data.label}.`,
    );
  }

  function removeStep(id: string) {
    props.setNodes((items) => items.filter((node) => node.id !== id));
    props.setEdges((items) => items.filter((edge) => edge.source !== id && edge.target !== id));
    props.setInstructions((items) => {
      const next = { ...items };
      delete next[id];
      return next;
    });
    props.setSelected('');
    props.setInspect(false);
    props.setMessage('Step removed.');
  }

  function removeEdge(id: string) {
    props.setEdges((items) => items.filter((edge) => edge.id !== id));
  }

  return { connect, add, removeStep, removeEdge };
}
