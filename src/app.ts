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
import { openCodeProvider } from './opencode-provider';
import type { OpenCodeProvider } from './opencode-provider';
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
import { createEvolutionEvaluator } from './evolution-evaluator';
import { createEvolutionProposer } from './evolution-proposer';
import { openEvolutionHistory } from './evolution-history';
import { registerObservabilityRoutes } from './routes/observability';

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
  registerPlanRoutes(app, planner);
  if (openCode && providerSettings) registerProviderSettingsRoutes(app, openCode, providerSettings);
  registerWorkflowRoutes(app, store, execution?.runtime);
  registerPreviewRoutes(app, store, history);
  registerRunRoutes(app, history);
  registerSkillRoutes(app, skills);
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
const providerSettings = openProviderSettings(databasePath);
const opencode = openCodeProvider({
  apiKey: process.env.OPENCODE_API_KEY ?? '',
  model: providerSettings.getModel(),
  baseUrl: process.env.LOOP_OPENCODE_BASE_URL,
});
const codex = (enabled: boolean) => cliProvider(enabled);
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
  const evolutionId = process.env.LOOP_EVOLUTION_WORKFLOW;
  const fixture = process.env.LOOP_EVOLUTION_FIXTURE;
  const rubric = process.env.LOOP_EVOLUTION_RUBRIC;
  const judgeModel = process.env.LOOP_EVOLUTION_JUDGE_MODEL;
  if (evolutionId && (!fixture || !rubric || !judgeModel || !process.env.OPENCODE_API_KEY))
    throw Error('Evolution requires fixture, rubric, judge model and OpenCode credentials');
  const evolution = evolutionId && fixture && rubric && judgeModel
    ? {
        workflowId: evolutionId,
        fixture,
        minimumImprovement: 5,
        history: openEvolutionHistory(databasePath),
        propose: createEvolutionProposer(opencode),
        evaluate: createEvolutionEvaluator(opencode, openCodeProvider({
          apiKey: process.env.OPENCODE_API_KEY ?? '',
          model: judgeModel,
          baseUrl: process.env.LOOP_OPENCODE_BASE_URL,
        }), rubric),
      }
    : undefined;
  const runtime = createRuntime(store, history, openScheduler(databasePath), artifacts, {
    evolution,
    collect,
    newsroom,
    skills,
    handoffs,
    memory,
    providers:
      (process.env.LOOP_EXEC_PROVIDER ?? aiProvider) === 'opencode'
        ? { opencode }
        : (process.env.LOOP_EXEC_PROVIDER ?? aiProvider) === 'codex'
          ? { codex: codex(true) }
          : {},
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
      ? codex(true)
      : undefined,
  execution,
  hermes,
  skills,
  opencode,
  providerSettings,
);
