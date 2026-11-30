import { useState, useEffect } from 'react';
import { useNodesState, useEdgesState, addEdge, type Connection, type Edge } from '@xyflow/react';
import { workflow, type Workflow as Graph } from '../../packages/shared/index';
import type { Job } from './job-card';
const initialNodes: Job[] = ['Research', 'Synthesize', 'Evaluate'].map((label, i) => ({
  id: label.toLowerCase(),
  type: 'job',
  position: { x: 0, y: i * 145 },
  data: { label, kind: label, provider: 'Mock' },
}));
const initialEdges: Edge[] = [
  { id: 'a', source: 'research', target: 'synthesize' },
  { id: 'b', source: 'synthesize', target: 'evaluate' },
  {
    id: 'c',
    source: 'evaluate',
    target: 'research',
    label: 'Next iteration',
    style: { stroke: '#8580c5', strokeDasharray: '5 4' },
  },
];
export function useWorkspace() {
  const [nodes, setNodes, onNodesChange] = useNodesState(initialNodes);
  const [edges, setEdges, onEdgesChange] = useEdgesState(initialEdges);
  const [selected, setSelected] = useState('research');
  const [instructions, setInstructions] = useState<Record<string, string>>({
    research: 'Find relevant developments from trusted sources.',
    synthesize: 'Summarize findings into concise reading items.',
    evaluate: 'Check relevance and evidence quality.',
  });
  const [goal, setGoal] = useState('Discover important AI developments worth reading.');
  const [tab, setTab] = useState('Logs'),
    [inspectorTab, setInspectorTab] = useState('Configuration');
  const [creating, setCreating] = useState(false),
    [draft, setDraft] = useState(''),
    [name, setName] = useState('AI reading inbox'),
    [schedule, setSchedule] = useState('Manual'),
    [query, setQuery] = useState(''),
    [nav, setNav] = useState(false),
    [inspect, setInspect] = useState(false);
  type Saved = { version: string; graph: Graph };
  const [saved, setSaved] = useState<Saved[]>([]),
    [version, setVersion] = useState(''),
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
  function load(item: Saved) {
    const g = item.graph;
    if (g.nodes.some((n) => n.type !== 'agent' || n.provider !== 'mock')) {
      setMessage('This editor currently supports mock agent graphs only');
      return;
    }
    setGoal(g.goal);
    setName(g.goal.slice(0, 45));
    setNodes(
      g.nodes.map((n, i) => ({
        id: n.id,
        type: 'job',
        position: { x: 0, y: i * 145 },
        data: { label: n.id, kind: 'Agent', provider: 'Mock' },
      })),
    );
    setEdges(g.edges.map((e, i) => ({ id: String(i), source: e.from, target: e.to })));
    setInstructions(
      Object.fromEntries(g.nodes.map((n) => [n.id, n.type === 'agent' ? n.instructions : ''])),
    );
    setSelected(g.entry);
    setSchedule(
      g.schedule.type === 'manual'
        ? 'Manual'
        : g.schedule.type === 'continuous'
          ? 'Continuous'
          : g.schedule.type,
    );
    setVersion(item.version);
    setEvents([]);
    setNav(false);
    setMessage('Loaded saved snapshot; save creates a new draft.');
  }
  async function save(preview: boolean) {
    setBusy(true);
    setMessage('');
    try {
      if (schedule !== 'Manual' && schedule !== 'Continuous')
        throw Error('Only manual and continuous drafts are supported currently');
      const graph = workflow.parse({
        id: crypto.randomUUID(),
        goal,
        metric: { name: 'relevance', direction: 'maximize' },
        status: 'draft',
        schedule: { type: schedule.toLowerCase() },
        entry: nodes[0]?.id,
        nodes: nodes.map((n) => ({
          id: n.id,
          type: 'agent',
          provider: 'mock',
          instructions: instructions[n.id] || n.data.label,
        })),
        edges: edges.map((e) => ({ from: e.source, to: e.target })),
      });
      const response = await fetch('/api/workflows', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(graph),
      });
      if (!response.ok) throw Error('Unable to save draft');
      const item: Saved = await response.json();
      setSaved((v) => [...v, item]);
      setVersion(item.version);
      setMessage('Draft snapshot saved');
      if (preview) {
        const run = await fetch('/api/workflows/' + graph.id + '/preview', { method: 'POST' });
        if (!run.ok) throw Error('Preview failed');
        const result = await run.json();
        setEvents(result.events);
        setTab('Logs');
        setMessage('Mock preview: ' + result.state);
      }
    } catch (e) {
      setMessage(e instanceof Error ? e.message : 'Request failed');
    } finally {
      setBusy(false);
    }
  }
  const active = nodes.find((n) => n.id === selected);
  function connect(c: Connection) {
    setEdges((e) => addEdge(c, e));
  }
  function empty() {
    setVersion('');
    setEvents([]);
    setName('Untitled workflow');
    setGoal(draft);
    setNodes([]);
    setEdges([]);
    setSelected('');
    setCreating(false);
  }
  function add() {
    const id = crypto.randomUUID();
    setNodes((n) => [
      ...n,
      {
        id,
        type: 'job',
        position: { x: 0, y: n.length * 145 },
        data: { label: 'New agent', kind: 'Agent', provider: 'Mock' },
      },
    ]);
    setSelected(id);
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
    tab,
    setTab,
    inspectorTab,
    setInspectorTab,
    creating,
    setCreating,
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
    version,
    busy,
    message,
    events,
    load,
    save,
    active,
    connect,
    empty,
    add,
  };
}
export type WorkspaceState = ReturnType<typeof useWorkspace>;
