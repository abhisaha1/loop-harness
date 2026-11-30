import { useState, useEffect } from 'react';
import { useNodesState, useEdgesState, addEdge, type Connection } from '@xyflow/react';
import { workflow, type Workflow } from '../../packages/shared/index';
import { initialNodes, initialEdges } from './initial-graph';
import { generateWorkflow, listSkills, saveWorkflow, type SavedWorkflow, type SkillSummary } from './api';
import { newJob, savedGraphToNodes, serializeJob, type NewStep } from './saved-graph';
import { useRunHistory } from './use-run-history';
import { createId } from './create-id';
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
  async function save(preview: boolean) {
    setBusy(true);
    setMessage('');
    try {
      const graph = workflow.parse({
        id: createId(),
        goal,
        metric,
        status: 'draft',
        schedule,
        entry: nodes.find((node) => node.id === selectedWorkflow?.graph.entry)?.id ?? nodes[0]?.id,
        nodes: nodes.map((node) => serializeJob(node, instructions[node.id])),
        edges: edges.map((edge) => ({
          from: edge.source,
          to: edge.target,
          when: edge.label === 'true' || edge.label === 'false' ? edge.label : 'always',
        })),
      });
      const item = await saveWorkflow(graph);
      setSaved((v) => [...v, item]);
      setSelectedWorkflow(item);
      history.selectWorkflow(graph.id);
      setMessage('Draft snapshot saved');
      if (preview) {
        const run = await fetch('/api/workflows/' + graph.id + '/preview', { method: 'POST' });
        if (!run.ok) throw Error('Preview failed');
        const result = await run.json();
        setEvents(result.events);
        await history.refresh(graph.id, result.runId);
        setTab('Logs');
        setMessage('Mock preview: ' + result.state);
      }
    } catch (e) {
      setMessage(e instanceof Error ? e.message : 'Request failed');
    } finally {
      setBusy(false);
    }
  }
  async function generate() {
    setBusy(true);
    setMessage('');
    try {
      load({ version: '', graph: await generateWorkflow(draft) });
      setCreating(false);
      setMessage('AI draft generated; review and save it.');
    } catch (e) {
      setMessage(e instanceof Error ? e.message : 'Planning failed');
    } finally {
      setBusy(false);
    }
  }
  const active = nodes.find((n) => n.id === selected);
  function connect(c: Connection) {
    const conditional = nodes.find((node) => node.id === c.source)?.data.spec?.type === 'condition';
    setEdges((items) => {
      if (!conditional) return addEdge(c, items);
      const existing = items.filter((edge) => edge.source === c.source).map((edge) => edge.label);
      const label = !existing.includes('true')
        ? 'true'
        : !existing.includes('false')
          ? 'false'
          : undefined;
      return label ? addEdge({ ...c, id: createId(), label }, items) : items;
    });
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
    setNodes((items) => [...items, job]);
    setSelected(job.id);
    setInspect(true);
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
    empty,
    generate,
    add,
    ...history,
  };
}
export type WorkspaceState = ReturnType<typeof useWorkspace>;
