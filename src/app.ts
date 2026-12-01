import { Hono } from 'hono';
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
import { cliProvider, type Provider } from './providers';
import { openCodeProvider, type OpenCodeProvider } from './opencode-provider';
import { openProviderSettings } from './provider-settings';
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
import { registerObservabilityRoutes } from './routes/observability';
import { createCapabilityRegistry } from './executor/registry';
import { browserTool } from './executor/browser';
import { registerExecutorRoutes } from './routes/executor';
import { createWorkerClient } from './executor/worker-client';
import { scriptTools } from './executor/scripts';
import { readFileSync } from 'node:fs';
import type { AgentProvider } from './planner';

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
  agentProvider: AgentProvider = 'mock',
  executorWorker?: ReturnType<typeof createWorkerClient>,
) {
  const app = new Hono();
  app.get('/api/health', (c) => c.json({ status: 'ok' }));
  registerSessionRoutes(app, token);
  app.get('/', async (c, next) => {
    if (token && !verifySession(token, getCookie(c, 'loop_session') ?? '')) {
      return c.redirect('/login');
    }
    await next();
  });
  if (hermes && (!token || token === hermes.token))
    throw Error('Hermes requires a separate read-only token');
  app.use('/api/*', authMiddleware(token, hermes));
  registerPlanRoutes(app, planner, executorCapabilities, skills, agentProvider);
  if (openCode && providerSettings) registerProviderSettingsRoutes(app, openCode, providerSettings);
  registerWorkflowRoutes(app, store, execution?.runtime);
  registerPreviewRoutes(app, store, history);
  registerRunRoutes(app, history);
  registerSkillRoutes(app, skills);
  registerExecutorRoutes(app, executorCapabilities, token ? executorWorker : undefined);
  registerObservabilityRoutes(app, { handoffs: execution?.handoffs, memory: execution?.memory });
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
const configuredAgentProvider = process.env.LOOP_EXEC_PROVIDER ?? aiProvider;
const agentProvider: AgentProvider =
  configuredAgentProvider === 'codex' || configuredAgentProvider === 'opencode'
    ? configuredAgentProvider
    : 'mock';
const providerSettings = openProviderSettings(databasePath);
const opencode = openCodeProvider({
  apiKey: process.env.OPENCODE_API_KEY ?? '',
  model: providerSettings.getModel(),
  baseUrl: process.env.LOOP_OPENCODE_BASE_URL,
});
const browserCdp = process.env.LOOP_AGENT_BROWSER_CDP ?? '';
const browserConfigured =
  /^[0-9]{1,5}$/.test(browserCdp) && Number(browserCdp) > 0 && Number(browserCdp) <= 65535;
const secretPrefix = 'LOOP_EXECUTOR_SECRET_';
const secretValues = Object.fromEntries(
  Object.entries(process.env)
    .filter(([name, value]) => name.startsWith(secretPrefix) && Boolean(value))
    .map(([name, value]) => [name.slice(secretPrefix.length), value ?? ''])
    .filter(([name]) => /^[A-Z][A-Z0-9_]{0,63}$/.test(name)),
);
const executorToken = process.env.LOOP_EXECUTOR_TOKEN_FILE
  ? readFileSync(process.env.LOOP_EXECUTOR_TOKEN_FILE, 'utf8').trim()
  : '';
const executorUrl = process.env.LOOP_EXECUTOR_URL ?? '';
const worker =
  executorUrl && executorToken ? createWorkerClient(executorUrl, executorToken) : undefined;
export const capabilities = createCapabilityRegistry([
  {
    id: 'browser',
    name: 'Interactive browser',
    description: 'Control a separate pinned tab in the shared CDP browser.',
    tools: ['Bash'],
    available: browserConfigured,
    createTools: (context) => [
      browserTool({
        cdpPort: browserCdp,
        workflowId: context.workflowId,
        runId: context.runId,
        onEvent: context.onEvent,
      }),
    ],
  },
  {
    id: 'scripts',
    name: 'Scripts and workspace',
    description:
      'Read and write workflow files, install project packages, and run commands in a locked-down worker.',
    tools: ['workspace_list', 'workspace_read', 'workspace_write', 'run_command'],
    available: Boolean(worker),
    createTools: (context) => {
      if (!worker) throw Error('Script worker is not configured.');
      return scriptTools({ worker, context, secretValues });
    },
  },
]);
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
    collect,
    newsroom,
    skills,
    handoffs,
    memory,
    providers:
      (process.env.LOOP_EXEC_PROVIDER ?? aiProvider) === 'opencode'
        ? { opencode }
        : (process.env.LOOP_EXEC_PROVIDER ?? aiProvider) === 'codex'
          ? { codex: cliProvider(true) }
          : {},
    capabilities,
    secretNames: Object.keys(secretValues),
  });
  return { artifacts, handoffs, memory, runtime };
}
export const execution = configureRuntime();
export const app = createApp(
  store,
  history,
  token,
  (process.env.LOOP_PLANNER ?? aiProvider) === 'opencode'
    ? opencode
    : (process.env.LOOP_PLANNER ?? aiProvider) === 'codex'
      ? cliProvider(true)
      : undefined,
  execution,
  hermes,
  skills,
  opencode,
  providerSettings,
  capabilities,
  agentProvider,
  worker,
);
