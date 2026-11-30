import { start, step } from '../engine';
import { workflow, type Workflow } from '../../packages/shared/index';

export async function executePreview(graph: Workflow, version: string) {
      const active = workflow.parse({ ...graph, status: 'active' });
      let cursor = start(active, version);
      const events = [];
      const signal = AbortSignal.timeout(15000);
      for (let i = 0; i < 64; i++) {
        const nodeId = cursor.nodeId;
        const result = await step(active, version, cursor, { now: Date.now(), signal });
        cursor = result.cursor;
        events.push({ nodeId, state: result.state, summary: cursor.summary });
        if (result.state !== 'ready') return { version, state: result.state, events };
      }
      return { version, state: 'blocked', events };
}
