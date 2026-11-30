import type { Edge } from '@xyflow/react';
import type { Job } from './job-card';

export const initialNodes: Job[] = ['Research', 'Synthesize', 'Evaluate'].map((label, i) => ({
  id: label.toLowerCase(),
  type: 'job',
  position: { x: 0, y: i * 145 },
  data: { label, kind: label, provider: 'Mock' },
}));
export const initialEdges: Edge[] = [
  {
    id: 'a',
    source: 'research',
    sourceHandle: 'source-right',
    target: 'synthesize',
    targetHandle: 'target-left',
  },
  {
    id: 'b',
    source: 'synthesize',
    sourceHandle: 'source-right',
    target: 'evaluate',
    targetHandle: 'target-left',
  },
  {
    id: 'c',
    source: 'evaluate',
    sourceHandle: 'source-right',
    target: 'research',
    targetHandle: 'target-left',
    label: 'Next iteration',
    style: { stroke: '#8580c5', strokeDasharray: '5 4' },
  },
];
