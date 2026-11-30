import {start,step} from './engine';
import {planDraft} from './planner';
import {cliProvider,type Provider} from './providers';
import {Hono} from 'hono';
import {workflow} from '../packages/shared/index';
import {openVersions} from './versions';
export function createApp(store:ReturnType<typeof openVersions>,planner?:Provider){
 const app=new Hono();
 let running=false;
 app.get('/api/health',c=>c.json({status:'ok'}));
 app.post('/api/plan',async c=>{if(!planner)return c.json({error:'Planning provider not configured'},503);const body=await c.req.json().catch(()=>null);if(typeof body?.goal!=='string')return c.json({error:'Goal required'},400);if(running)return c.json({error:'Execution slot busy'},409);running=true;try{return c.json(await planDraft(body.goal,planner,AbortSignal.timeout(60000)));}catch{return c.json({error:'Planning failed or invalid output'},422);}finally{running=false;}});
 app.get('/api/workflows',c=>c.json(store.list()));
 app.post('/api/workflows',async c=>{const parsed=workflow.safeParse(await c.req.json().catch(()=>null));if(!parsed.success||parsed.data.status!=='draft')return c.json({error:'Valid draft required'},400);if(store.head(parsed.data.id))return c.json({error:'Workflow exists'},409);try{return c.json({version:store.activate(parsed.data,undefined,true),graph:parsed.data},201);}catch{return c.json({error:'Unable to save draft'},409);}});
 app.get('/api/workflows/:id',c=>{const id=c.req.param('id'),version=store.head(id);return version?c.json({version,graph:store.get(id,version)}):c.json({error:'Not found'},404);});
 app.post('/api/workflows/:id/preview',async c=>{
 if(running)return c.json({error:'Execution slot busy'},409);
 const id=c.req.param('id'),version=store.head(id),graph=version?store.get(id,version):undefined;
 if(!version||!graph)return c.json({error:'Not found'},404);
 if(graph.nodes.some(n=>n.type!=='agent'||n.provider!=='mock'))return c.json({error:'Preview supports mock agents only'},400);
 running=true;
 try{const active=workflow.parse({...graph,status:'active'});let cursor=start(active,version);const events=[];const signal=AbortSignal.timeout(15000);
 for(let i=0;i<64;i++){const nodeId=cursor.nodeId;const result=await step(active,version,cursor,{now:Date.now(),signal});cursor=result.cursor;events.push({nodeId,state:result.state,summary:cursor.summary});if(result.state!=='ready')return c.json({version,state:result.state,events});}
 return c.json({version,state:'blocked',events});
 }finally{running=false;}
 });
 return app;
}
export const app=createApp(openVersions(process.env.LOOP_DB_PATH??':memory:'),process.env.LOOP_PLANNER==='codex'?cliProvider('codex',true):undefined);
