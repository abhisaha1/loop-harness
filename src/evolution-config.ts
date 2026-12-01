import { DatabaseSync } from 'node:sqlite';
import { z } from 'zod';
import type { Workflow } from '../packages/shared/index';
import { openCodeProvider, validateModel, type OpenCodeProvider } from './opencode-provider';
import { createEvolutionEvaluator, isTextOnlyExperiment } from './evolution-evaluator';
import { createLearningValidator } from './evolution-learning';
import { createEvolutionProposer } from './evolution-proposer';
import { openEvolutionHistory } from './evolution-history';
import type { RuntimeEvolution } from './runtime/evolution';

export const evolutionSettings = z
  .object({
    enabled: z.boolean(),
    fixture: z.string().trim().min(1).max(3800),
    rubric: z.string().trim().min(1).max(4000),
    judgeModel: z.string().trim().max(120),
  })
  .strict();

type Settings = z.infer<typeof evolutionSettings>;

function supported(graph: Workflow) {
  return (
    graph.status === 'active' && graph.schedule.type !== 'continuous' && isTextOnlyExperiment(graph)
  );
}

function defaults(graph: Workflow): Settings {
  const scoreDirection =
    graph.metric.direction === 'minimize'
      ? 'Lower scores are better.'
      : 'Higher scores are better.';
  return {
    enabled: false,
    fixture: ('Complete a representative example of this objective.\n\n' + graph.goal).slice(
      0,
      3800,
    ),
    rubric: (
      'Score from 0 to 100 based on the objective and metric below. ' +
      scoreDirection +
      ' Fail outputs that invent facts, contradict the provided input, or fail to complete the requested task.\n\nObjective: ' +
      graph.goal +
      '\nMetric: ' +
      graph.metric.name
    ).slice(0, 4000),
    judgeModel: '',
  };
}

export function configureEvolution(
  env: NodeJS.ProcessEnv,
  databasePath: string,
  executor: Pick<OpenCodeProvider, 'getModel'>,
  provider = (model: string) =>
    openCodeProvider({
      apiKey: env.OPENCODE_API_KEY ?? '',
      model,
      baseUrl: env.LOOP_OPENCODE_BASE_URL,
    }),
) {
  const db = new DatabaseSync(databasePath);
  const history = openEvolutionHistory(databasePath);
  db.exec(`PRAGMA busy_timeout=5000;
    CREATE TABLE IF NOT EXISTS workflow_evolution_settings (
      workflow TEXT PRIMARY KEY, payload TEXT NOT NULL CHECK(json_valid(payload))
    )`);
  const legacy = evolutionSettings.safeParse({
    enabled: true,
    fixture: env.LOOP_EVOLUTION_FIXTURE,
    rubric: env.LOOP_EVOLUTION_RUBRIC,
    judgeModel: env.LOOP_EVOLUTION_JUDGE_MODEL,
  });
  const apiKey = env.OPENCODE_API_KEY ?? '';

  function read(graph: Workflow): Settings {
    const row = db
      .prepare('SELECT payload FROM workflow_evolution_settings WHERE workflow=?')
      .get(graph.id);
    if (row) return evolutionSettings.parse(JSON.parse(String(row.payload)));
    if (graph.id === env.LOOP_EVOLUTION_WORKFLOW && legacy.success) return legacy.data;
    return defaults(graph);
  }

  return {
    history,
    status(graph: Workflow) {
      return {
        settings: read(graph),
        supported: supported(graph),
        available: Boolean(apiKey && executor.getModel()),
        currentModel: executor.getModel(),
      };
    },
    save(graph: Workflow, input: unknown) {
      const parsed = evolutionSettings.safeParse(input);
      if (!parsed.success) throw Error('Provide a fixture, rubric and valid judge model.');
      const settings = parsed.data;
      if (settings.judgeModel) validateModel(settings.judgeModel);
      if (settings.enabled && !supported(graph))
        throw Error('Activate a text-only OpenCode workflow before enabling evolution.');
      if (settings.enabled && (!apiKey || !executor.getModel()))
        throw Error('Configure an OpenCode key and select a model in AI Settings.');
      db.prepare(
        `INSERT INTO workflow_evolution_settings VALUES(?,?)
        ON CONFLICT(workflow) DO UPDATE SET payload=excluded.payload`,
      ).run(graph.id, JSON.stringify(settings));
      return settings;
    },
    forRun(graph: Workflow): RuntimeEvolution | undefined {
      const settings = read(graph);
      const model = executor.getModel();
      if (!settings.enabled || !supported(graph) || !apiKey || !model) return;
      const writer = provider(model);
      const judge = provider(settings.judgeModel || model);
      const evaluate = createEvolutionEvaluator(writer, judge, settings.rubric);
      const snapshot = JSON.stringify(settings);
      return {
        workflowId: graph.id,
        fixture: settings.fixture,
        minimumImprovement: 5,
        history,
        propose: createEvolutionProposer(writer),
        validateLearning: createLearningValidator(judge),
        evaluate,
        replay: evaluate.replay,
        isCurrent: () => JSON.stringify(read(graph)) === snapshot,
      };
    },
    close() {
      history.close();
      db.close();
    },
  };
}

export type EvolutionControls = ReturnType<typeof configureEvolution>;
