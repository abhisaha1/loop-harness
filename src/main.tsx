import {Button} from './components/ui/button';
import {Input} from './components/ui/input';
import {Textarea} from './components/ui/textarea';
import {createRoot} from 'react-dom/client';
import {useState} from 'react';
import {ReactFlow,Background,Controls,MiniMap,useNodesState,useEdgesState,addEdge,type Connection} from '@xyflow/react';
import '@xyflow/react/dist/style.css';
import './workspace.css';
const initialNodes=[{id:'research',position:{x:60,y:40},data:{label:'01 · Research'},type:'default'},{id:'synthesize',position:{x:60,y:180},data:{label:'02 · Synthesize'}},{id:'evaluate',position:{x:60,y:320},data:{label:'03 · Evaluate'}}];
const initialEdges=[{id:'a',source:'research',target:'synthesize'},{id:'b',source:'synthesize',target:'evaluate'},{id:'c',source:'evaluate',target:'research',animated:true,label:'Next iteration'}];
function App(){
 const [nodes,setNodes,onNodesChange]=useNodesState(initialNodes);
 const [edges,setEdges,onEdgesChange]=useEdgesState(initialEdges);
 const [selected,setSelected]=useState('research');
 const [instructions,setInstructions]=useState<Record<string,string>>({research:'Find relevant developments from trusted sources.',synthesize:'Summarize findings into concise reading items.',evaluate:'Check relevance and evidence quality.'});
 const [goal,setGoal]=useState('Discover important AI developments worth reading.');
 const [tab,setTab]=useState('Logs');
 const [creating,setCreating]=useState(false);
 const [draft,setDraft]=useState('');
 const [name,setName]=useState('AI reading inbox');
 const [schedule,setSchedule]=useState('Manual');
 const active=nodes.find(n=>n.id===selected);
 function connect(c:Connection){setEdges(e=>addEdge(c,e));}
 function empty(){setName('Untitled workflow');setGoal(draft);setNodes([]);setEdges([]);setSelected('');setCreating(false);}
 function add(){const id=crypto.randomUUID();setNodes(n=>[...n,{id,position:{x:60,y:n.length*140},data:{label:'New agent'}}]);setSelected(id);}
 return <div className="grid min-h-screen grid-cols-1 lg:grid-cols-[230px_minmax(0,1fr)]"><aside className="sidebar"><div className="brand"><span className="logo">↻</span> Loop Harness</div><small>WORKSPACE</small><Button variant="outline" className="new" onClick={()=>setCreating(true)}>＋ New workflow</Button><Button variant="outline" className="workflow active">{name}<span>Draft</span></Button><div className="local">● Local workspace<br/><small>UI prototype · not connected</small></div></aside><main><header><div><div className="eyebrow">WORKFLOWS / DRAFT</div><h1>{name}</h1><p>{goal}</p></div><div className="flex gap-2"><Button variant="outline" disabled>Run</Button><Button variant="outline" disabled>Pause</Button><Button variant="outline" disabled>Stop</Button></div></header><div className="meta"><span>Version —</span><span>Iteration —</span><span>Metric: relevance</span><label>Schedule <select value={schedule} onChange={e=>setSchedule(e.target.value)}>{['Manual','Continuous','Interval','Daily','Cron'].map(s=><option key={s}>{s}</option>)}</select></label></div><div className="grid flex-1 min-h-[520px] grid-cols-1 lg:grid-cols-[minmax(0,1fr)_290px]"><section className="canvas"><div className="toolbar"><span>Workflow canvas</span><Button variant="outline" onClick={add}>＋ Add agent</Button></div><ReactFlow nodes={nodes} edges={edges} onNodesChange={onNodesChange} onEdgesChange={onEdgesChange} onConnect={connect} onNodeClick={(_,n)=>setSelected(n.id)} fitView colorMode="dark"><Background/><Controls/><MiniMap/></ReactFlow></section><aside className="inspector"><div className="eyebrow">JOB INSPECTOR</div>{active?<><h2>{active.data.label}</h2><label>Job name<Input value={active.data.label} onChange={e=>setNodes(ns=>ns.map(n=>n.id===selected?{...n,data:{label:e.target.value}}:n))}/></label><label>Instructions<Textarea rows={6} value={instructions[selected]??''} onChange={e=>setInstructions(v=>({...v,[selected]:e.target.value}))}/></label><div className="detail">Provider <strong>Mock</strong></div><div className="detail">Context target <strong>4K tokens</strong></div><Button variant="outline" disabled>Run standalone</Button></>:<p>Select a job to inspect it.</p>}</aside></div><section className="logs"><nav>{['Logs','Handoffs','Learnings','Artifacts'].map(t=><Button variant="outline" key={t} className={tab===t?'chosen':''} onClick={()=>setTab(t)}>{t}</Button>)}</nav><p>No {tab.toLowerCase()} yet. Execution is not connected.</p></section></main>{creating&&<div className="overlay"><section className="dialog"><h2>New workflow</h2><p>Describe what you want to achieve.</p><Textarea rows={5} value={draft} onChange={e=>setDraft(e.target.value)} placeholder="Research, evaluate, and improve…"/><p>AI generation is not connected yet.</p><div className="actions"><Button variant="outline" onClick={()=>setCreating(false)}>Cancel</Button><Button variant="outline" onClick={empty}>Create empty draft</Button></div></section></div>}</div>;
}
createRoot(document.getElementById('root')!).render(<App/>);
