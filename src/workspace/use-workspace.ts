import { useState, useEffect } from 'react';
import { useNodesState, useEdgesState, type Connection } from '@xyflow/react';
import type { Workflow } from '../../packages/shared/index';
import { initialNodes, initialEdges } from './initial-graph';
import { listSkills, type SavedWorkflow, type SkillSummary } from './api';
import { newJob, savedGraphToNodes, type NewStep } from './saved-graph';
import { useRunHistory } from './use-run-history';
import { connectWorkflowSteps, insertWorkflowStep } from './graph-editing';
import { createWorkflowActions } from './use-workflow-actions';
export function useWorkspace() {
  const [nodes, setNodes, onNodesChange] = useNodesState(initialNodes);
  const history = useRunHistory();
  const [edges, setEdges, onEdgesChange] = useEdgesState(initialEdges);
  const [selected, setSelected] = useState('research');
  const [instructions, setInstructions] = useState<Record<string, string>>({
    research: 'Find relevant developments from trusted sources.',
    synthesize: 'Summarize findings into concise reading items.',
    evaluate: 'Check relevance and evidence quality.',
  });
  const [metric, setMetric] = useState<Workflow['metric']>({
    name: 'relevance',
    direction: 'maximize',
  });
  const [goal, setGoal] = useState('Discover important AI developments worth reading.');
  const [tab, setTab] = useState('Logs'),
    [inspectorTab, setInspectorTab] = useState('Configuration');
  const [creating, setCreating] = useState(false),
    [skillsOpen, setSkillsOpen] = useState(false),
    [draft, setDraft] = useState(''),
    [name, setName] = useState('AI reading inbox'),
    [schedule, setSchedule] = useState<Workflow['schedule']>({ type: 'manual' }),
    [query, setQuery] = useState(''),
    [nav, setNav] = useState(false),
    [inspect, setInspect] = useState(false);
  const [saved, setSaved] = useState<SavedWorkflow[]>([]),
    [selectedWorkflow, setSelectedWorkflow] = useState<SavedWorkflow>(),
    [skills, setSkills] = useState<SkillSummary[]>([]),
    [busy, setBusy] = useState(false),
    [message, setMessage] = useState(''),
    [events, setEvents] = useState<{ nodeId: string; state: string; summary: string }[]>([]);
  useEffect(() => {
    fetch('/api/workflows')
      .then(async (r) => {
        if (!r.ok) throw Error('API unavailable');
        setSaved(await r.json());
      })
      .catch(() => setMessage('Workflow API unavailable'));
  }, []);
  async function refreshSkills() {
    setSkills(await listSkills());
  }
  useEffect(() => {
    void refreshSkills().catch(() => setMessage('Skill library unavailable'));
  }, []);
  function load(item: SavedWorkflow) {
    const g = item.graph;
    setSelectedWorkflow(item.version ? item : undefined);
    history.selectWorkflow(g.id);
    setGoal(g.goal);
    setMetric(g.metric);
    setName(g.goal.slice(0, 45));
    setNodes(savedGraphToNodes(g));
    setEdges(
      g.edges.map((edge, i) => ({
        id: String(i),
        source: edge.from,
        target: edge.to,
        label: edge.when === 'always' ? undefined : edge.when,
      })),
    );
    setInstructions(
      Object.fromEntries(g.nodes.map((n) => [n.id, n.type === 'agent' ? n.instructions : ''])),
    );
    setSelected(g.entry);
    setSchedule(g.schedule);
    setEvents([]);
    setNav(false);
    setMessage('');
  }
  const { save, generate } = createWorkflowActions({
    goal,
    metric,
    schedule,
    selectedWorkflow,
    nodes,
    edges,
    instructions,
    draft,
    history,
    setSaved,
    setSelectedWorkflow,
    setEvents,
    setTab,
    setBusy,
    setMessage,
    setCreating,
    load,
  });
  const active = nodes.find((n) => n.id === selected);
  function connect(c: Connection) {
    const conditional = nodes.find((node) => node.id === c.source)?.data.spec?.type === 'condition';
    setEdges((items) => connectWorkflowSteps(items, c.source, c.target, conditional));
  }
  function empty() {
    history.selectWorkflow('');
    setSelectedWorkflow(undefined);
    setEvents([]);
    setName('Untitled workflow');
    setGoal(draft);
    setSchedule({ type: 'manual' });
    setNodes([]);
    setEdges([]);
    setSelected('');
    setCreating(false);
  }
  function add(step: NewStep) {
    const job = newJob(step, nodes.length);
    const source = nodes.find((node) => node.id === selected);
    setNodes((items) => [...items, job]);
    if (source) {
      const conditional = source.data.spec?.type === 'condition';
      setEdges((items) => insertWorkflowStep(items, source.id, job.id, conditional));
    }
    setSelected(job.id);
    setInspect(true);
    setMessage(
      source ? `Added ${job.data.label} after ${source.data.label}.` : `Added ${job.data.label}.`,
    );
  }
  function removeStep(id: string) {
    setNodes((items) => items.filter((node) => node.id !== id));
    setEdges((items) => items.filter((edge) => edge.source !== id && edge.target !== id));
    setInstructions((items) => {
      const next = { ...items };
      delete next[id];
      return next;
    });
    setSelected('');
    setInspect(false);
    setMessage('Step removed.');
  }
  function removeEdge(id: string) {
    setEdges((items) => items.filter((edge) => edge.id !== id));
  }
  return {
    nodes,
    setNodes,
    onNodesChange,
    edges,
    onEdgesChange,
    selected,
    setSelected,
    instructions,
    setInstructions,
    goal,
    metric,
    setMetric,
    tab,
    setTab,
    inspectorTab,
    setInspectorTab,
    creating,
    setCreating,
    skillsOpen,
    setSkillsOpen,
    draft,
    setDraft,
    name,
    schedule,
    setSchedule,
    query,
    setQuery,
    nav,
    setNav,
    inspect,
    setInspect,
    saved,
    version: selectedWorkflow?.version ?? '',
    selectedWorkflow,
    skills,
    refreshSkills,
    setSaved,
    busy,
    message,
    events,
    load,
    save,
    active,
    connect,
    removeStep,
    removeEdge,
    empty,
    generate,
    add,
    ...history,
  };
}
export type WorkspaceState = ReturnType<typeof useWorkspace>;
