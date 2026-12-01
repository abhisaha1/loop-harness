import type { PromptSnapshot } from '../settings/prompts';
import type { Hono } from 'hono';
import type { Provider } from '../providers';
import { planDraft } from '../planner';
import type { CapabilityRegistry } from '../executor/registry';
import type { SkillLibrary } from '../skills';
import type { AgentProvider } from '../planner';

export function registerPlanRoutes(
  app: Hono,
  planner?: Provider,
  capabilities?: CapabilityRegistry,
  skills?: SkillLibrary,
  agentProvider: AgentProvider | (() => AgentProvider) = 'mock',
  snapshot?: () => PromptSnapshot,
) {
  let running = false;
  app.post('/api/plan', async (c) => {
    if (!planner) return c.json({ error: 'Planning provider not configured' }, 503);
    const body = await c.req.json().catch(() => null);
    if (typeof body?.goal !== 'string') return c.json({ error: 'Goal required' }, 400);
    if (running) return c.json({ error: 'Planning slot busy' }, 409);
    running = true;
    try {
      const prompts = snapshot?.();
      return c.json(
        await planDraft(
          body.goal,
          planner,
          AbortSignal.timeout(60000),
          {
            agentProvider: typeof agentProvider === 'function' ? agentProvider() : agentProvider,
            capabilities: capabilities?.list() ?? [],
            skills: (await skills?.list()) ?? [],
          },
          prompts,
        ),
      );
    } catch (error) {
      const reason = error instanceof Error ? error.message : '';
      const status =
        reason === 'Planning provider not configured'
          ? 503
          : reason.includes('credit limit')
            ? 429
            : reason.includes('authentication or model access failed')
              ? 401
              : reason.includes('model is deprecated')
                ? 410
                : reason.includes('model or endpoint not found')
                  ? 400
                  : reason.includes('inference service returned') ||
                      reason.includes('inference request failed')
                    ? 502
                    : 422;
      return c.json(
        { error: reason || 'Planning failed or returned invalid workflow data' },
        status,
      );
    } finally {
      running = false;
    }
  });
}
