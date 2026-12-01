import { Hono, type MiddlewareHandler } from 'hono';
import { getCookie } from 'hono/cookie';
import { openVersions } from './versions';
import { registerWorkflowRoutes } from './routes/workflows';
import { registerPreviewRoutes } from './routes/preview';
import { registerRunRoutes } from './routes/runs';
import { openRunHistory } from './run-history';
import { registerNewsroomRoutes } from './routes/newsroom';
import { authMiddleware, loadAuthToken, loadHermesReadAccess, verifySession } from './auth';
import { registerSessionRoutes } from './session';
import { registerPlanRoutes } from './routes/plan';
import { cliProvider, resolveAgentProvider, type Provider } from './providers';
import type { OpenCodeProvider } from './opencode-provider';
import type { openProviderSettings } from './provider-settings';
import { registerProviderSettingsRoutes } from './routes/provider-settings';
import { openArtifacts } from './artifacts';
import { openScheduler } from './scheduler';
import { registerRuntimeRoutes } from './routes/runtime';
import { createRuntime } from './runtime/runtime';
import { createGoogleCollector } from './connectors/google';
import { configureNewsroom } from './connectors/newsroom';
import { dirname, join } from 'node:path';
import { openSkillLibrary, type SkillLibrary } from './skills';
import { registerSkillRoutes } from './routes/skills';
import { openHandoffs } from './handoffs';
import { openMemory } from './memory';
import { configureEvolution } from './evolution-config';
import { registerObservabilityRoutes } from './routes/observability';
import { registerExecutorRoutes } from './routes/executor';
import { createWorkerClient } from './executor/worker-client';
import type { AgentProvider } from './planner';
import { openInstanceSettings } from './settings/instance';
import { configureExecutor } from './settings/executor';
import { registerSettingsRoutes } from './routes/settings';

export function createApp(
  store: ReturnType<typeof openVersions>,
  history = openRunHistory(process.env.LOOP_DB_PATH ?? ':memory:'),
  token?: string,
  planner?: Provider,
  execution?: {
    runtime: ReturnType<typeof createRuntime>;
    artifacts: ReturnType<typeof openArtifacts>;
    handoffs?: ReturnType<typeof openHandoffs>;
    memory?: ReturnType<typeof openMemory>;
  },
  hermes?: { token: string; workflowId: string },
  skills?: SkillLibrary,
  openCode?: OpenCodeProvider,
  providerSettings?: ReturnType<typeof openProviderSettings>,
  executorCapabilities = capabilities,
  agentProvider: AgentProvider | (() => AgentProvider) = 'mock',
  executorWorker?: ReturnType<typeof createWorkerClient>,
  settings?: ReturnType<typeof openInstanceSettings>,
) {
  const app = new Hono();
  app.get('/api/health', (c) => c.json({ status: 'ok' }));
  registerSessionRoutes(app, token);
  const requireSession: MiddlewareHandler = async (c, next) => {
    if (token && !verifySession(token, getCookie(c, 'loop_session') ?? '')) {
      return c.redirect('/login');
    }
    await next();
  };
  app.get('/', requireSession);
  app.get('/settings', requireSession);
  if (hermes && (!token || token === hermes.token))
    throw Error('Hermes requires a separate read-only token');
  app.use('/api/*', authMiddleware(token, hermes));
  registerPlanRoutes(
    app,
    planner,
    executorCapabilities,
    skills,
    agentProvider,
    settings?.prompts.snapshot,
  );
  if (settings) registerSettingsRoutes(app, settings, Boolean(token));
  if (openCode && providerSettings) registerProviderSettingsRoutes(app, openCode, providerSettings);
  registerWorkflowRoutes(app, store, execution?.runtime);
  registerPreviewRoutes(app, store, history);
  registerRunRoutes(app, history);
  registerSkillRoutes(app, skills);
  registerExecutorRoutes(
    app,
    executorCapabilities,
    token ? executorWorker : undefined,
    settings && (() => settings.credentials.scripts().map(({ name }) => name)),
  );
  registerObservabilityRoutes(app, execution, history, store.isArchived);
  registerNewsroomRoutes(app);
  if (execution) registerRuntimeRoutes(app, store, execution.runtime, execution.artifacts);
  return app;
}

const databasePath = process.env.LOOP_DB_PATH ?? ':memory:';
const skills = openSkillLibrary(
  process.env.LOOP_SKILLS_DIR ??
    (databasePath === ':memory:'
      ? join(process.cwd(), '.loop-harness-skills')
      : join(dirname(databasePath), 'skills')),
);
export const store = openVersions(databasePath);
export const history = openRunHistory(databasePath);
const token = loadAuthToken();
const hermes = loadHermesReadAccess();
const aiProvider = process.env.LOOP_AI_PROVIDER ?? '';
export const instanceSettings = openInstanceSettings(databasePath);
const { prompts, providers, connections, credentials, legacy: providerSettings } = instanceSettings;
const opencode = providers.live('execution');
const planningProvider = providers.live('planner');
const legacyOpenCode = providers.live();
const codex = cliProvider(true);
const execDefault = process.env.LOOP_EXEC_PROVIDER ?? aiProvider;
const plannerDefault = process.env.LOOP_PLANNER ?? aiProvider;
function executionProvider() {
  if (connections.assigned('execution')) return 'opencode';
  return resolveAgentProvider(execDefault || (providers.available('execution') ? 'opencode' : ''));
}
const planner: Provider = {
  async run(...args) {
    if (
      connections.assigned('planner') ||
      plannerDefault === 'opencode' ||
      (!plannerDefault && providers.available('planner'))
    )
      return planningProvider.run(...args);
    if (plannerDefault === 'codex') return codex.run(...args);
    return { status: 'blocked', summary: 'Planning provider not configured' };
  },
};
const { worker, registry: executorCapabilities } = configureExecutor(
  credentials,
  instanceSettings.mcp,
);
export const capabilities = executorCapabilities;
function configureRuntime() {
  const root = process.env.LOOP_ARTIFACT_DIR;
  const googleDirectory = process.env.LOOP_GOOGLE_CREDENTIALS;
  const account = process.env.LOOP_ADSENSE_ACCOUNT;
  const newsroom = configureNewsroom(process.env);
  if (!root || databasePath === ':memory:') {
    if (googleDirectory || account || newsroom)
      throw Error('Connectors require persistent storage');
    return;
  }
  if (!token || Boolean(googleDirectory) !== Boolean(account))
    throw Error('Execution requires authentication and complete connector configuration');
  const collect =
    googleDirectory && account ? createGoogleCollector(googleDirectory, account) : undefined;
  const artifacts = openArtifacts(databasePath, root);
  const handoffs = openHandoffs(databasePath);
  const memory = openMemory(databasePath);
  const runtime = createRuntime(store, history, openScheduler(databasePath), artifacts, {
    evolution: configureEvolution(
      process.env,
      databasePath,
      opencode,
      (model) => providers.forRole('execution', model),
      prompts.revision,
      () => providers.available('execution') && providers.available('judge'),
      (model) => providers.forRole('judge', model),
    ),
    collect,
    newsroom,
    skills,
    handoffs,
    memory,
    providers: { opencode, ...(execDefault === 'codex' && { codex }) },
    canUseProvider: (id) =>
      id === 'codex' ? execDefault === 'codex' : executionProvider() === 'opencode',
    prompts,
    reviewProvider: providers.live('judge'),
    summarizeReview: instanceSettings.summarizeReview,
    handoffMapper: () => providers.optional('handoffMapper'),
    capabilities,
    secretNames: () => credentials.scripts().map(({ name }) => name),
  });
  return { artifacts, handoffs, memory, runtime };
}
export const execution = configureRuntime();
export const app = createApp(
  store,
  history,
  token,
  planner,
  execution,
  hermes,
  skills,
  legacyOpenCode,
  providerSettings,
  capabilities,
  executionProvider,
  worker,
  instanceSettings,
);
