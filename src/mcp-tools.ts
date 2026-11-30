import { z } from 'zod';
import { timingSafeEqual, createHash } from 'node:crypto';
import { mutationProposal } from '../packages/shared/index';
const id = z.string().min(1).max(128);
const schemas = {
  read_artifact: z.object({ id }).strict(),
  search_memory: z.object({ query: z.string().min(1).max(512) }).strict(),
  request_run: z.object({}).strict(),
  propose_mutation: mutationProposal,
};
export type ToolName = keyof typeof schemas;
export type Grant = { tokenHash: Buffer; workflow: string; tools: readonly ToolName[] };
export const hashToken = (token: string) => createHash('sha256').update(token).digest();
export type Handlers = {
  [K in ToolName]: (workflow: string, input: z.infer<(typeof schemas)[K]>) => Promise<unknown>;
};
export function createToolGateway(grants: readonly Grant[], handlers: Handlers) {
  return async function invoke(token: string, name: string, input: unknown) {
    if (!token || token.length > 512) throw new Error('Unauthorized');
    const hash = hashToken(token);
    const grant = grants.find(
      (g) => g.tokenHash.length === hash.length && timingSafeEqual(g.tokenHash, hash),
    );
    if (!grant) throw new Error('Unauthorized');
    if (!Object.hasOwn(schemas, name) || !grant.tools.includes(name as ToolName))
      throw new Error('Forbidden');
    switch (name) {
      case 'read_artifact':
        return handlers.read_artifact(grant.workflow, schemas.read_artifact.parse(input));
      case 'search_memory':
        return handlers.search_memory(grant.workflow, schemas.search_memory.parse(input));
      case 'request_run':
        return handlers.request_run(grant.workflow, schemas.request_run.parse(input));
      case 'propose_mutation':
        return handlers.propose_mutation(grant.workflow, schemas.propose_mutation.parse(input));
      default:
        throw new Error('Forbidden');
    }
  };
}
