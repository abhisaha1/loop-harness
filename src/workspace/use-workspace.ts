import { useState, useEffect } from 'react';
import { useNodesState, useEdgesState, addEdge, type Connection } from '@xyflow/react';
import { workflow } from '../../packages/shared/index';
import { initialNodes, initialEdges } from './initial-graph';
import { generateWorkflow, saveWorkflow, type SavedWorkflow } from './api';
import { useRunHistory } from './use-run-history';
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
  const [saved, setSaved] = useState<SavedWorkflow[]>([]),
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
  function load(item: SavedWorkflow) {
    const g = item.graph;
    if (g.nodes.some((n) => n.type !== 'agent' || n.provider !== 'mock')) {
      setMessage('This editor currently supports mock agent graphs only');
      return;
    }
    history.selectWorkflow(g.id);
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
      const item = await saveWorkflow(graph);
      setSaved((v) => [...v, item]);
      setVersion(item.version);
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
    setEdges((e) => addEdge(c, e));
  }
  function empty() {
    history.selectWorkflow('');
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
    generate,
    add,
    ...history,
  };
}
export type WorkspaceState = ReturnType<typeof useWorkspace>;
