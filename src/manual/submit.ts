import type { DatabaseSync } from 'node:sqlite';
import { randomUUID } from 'node:crypto';
export function submitManualRun(
    db: DatabaseSync,
    workflowId: string,
    jobId: string,
    input: { text: string } | { priorRunId: string },
  ) {
    let prompt: string;
    if ('text' in input) prompt = input.text;
    else {
      const prior = db
        .prepare("SELECT summary FROM manual_runs WHERE id=? AND workflow_id=? AND state='success'")
        .get(input.priorRunId, workflowId);
      if (!prior) throw Error('Prior handoff unavailable');
      prompt = String(prior.summary);
    }
    if (prompt.length > 4000) throw Error('Input exceeds context limit');
    const id = randomUUID();
    db.prepare("INSERT INTO manual_runs VALUES(?,?,?,?,NULL,'queued')").run(
      id,
      workflowId,
      jobId,
      prompt,
    );
    return id;
  }
