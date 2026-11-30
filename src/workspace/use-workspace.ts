import { useState, useEffect } from 'react';
import { useNodesState, useEdgesState } from '@xyflow/react';
import type { Workflow } from '../../packages/shared/index';
import { initialNodes, initialEdges } from './initial-graph';
import { listSkills, type SavedWorkflow, type SkillSummary } from './api';
import { savedGraphToNodes } from './saved-graph';
import { useRunHistory } from './use-run-history';
import { createWorkflowActions } from './use-workflow-actions';
import { useWorkflowNavigation } from './use-workflow-navigation';
import { useWorkflowGraph } from './use-workflow-graph';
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
    [providerSettingsOpen, setProviderSettingsOpen] = useState(false),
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
  async function refreshSkills() {
    setSkills(await listSkills());
  }
  useEffect(() => {
    void refreshSkills().catch(() => setMessage('Skill library unavailable'));
  }, []);
  function load(item: SavedWorkflow, navigate = true) {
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
        sourceHandle: 'source-right',
        target: edge.to,
        targetHandle: 'target-left',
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
    if (navigate) navigateTo(item.version ? g.id : undefined);
  }
  function reset() {
    history.selectWorkflow('');
    setSelectedWorkflow(undefined);
    setGoal('Discover important AI developments worth reading.');
    setMetric({ name: 'relevance', direction: 'maximize' });
    setName('AI reading inbox');
    setNodes(initialNodes);
    setEdges(initialEdges);
    setInstructions({
      research: 'Find relevant developments from trusted sources.',
      synthesize: 'Summarize findings into concise reading items.',
      evaluate: 'Check relevance and evidence quality.',
    });
    setSelected('research');
    setSchedule({ type: 'manual' });
    setEvents([]);
    setMessage('');
  }
  useWorkflowNavigation({ saved, setSaved, load, empty, reset, setMessage });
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
  function empty(navigate = true) {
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
    if (navigate) navigateTo(undefined);
  }
  const graphActions = useWorkflowGraph({
    nodes,
    edges,
    selected,
    setNodes,
    setInstructions,
    setEdges,
    setSelected,
    setInspect,
    setMessage,
  });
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
    providerSettingsOpen,
    setProviderSettingsOpen,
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
    ...graphActions,
    empty,
    generate,
    ...history,
  };
}

function navigateTo(workflowId?: string) {
  const path = workflowId ? '/workflows/' + encodeURIComponent(workflowId) : '/workflows/new';
  if (window.location.pathname !== path) window.history.pushState({}, '', path);
}
export type WorkspaceState = ReturnType<typeof useWorkspace>;
