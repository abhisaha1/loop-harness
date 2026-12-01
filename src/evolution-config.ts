import { openCodeProvider } from './opencode-provider';
import { createEvolutionEvaluator } from './evolution-evaluator';
import { createEvolutionProposer } from './evolution-proposer';
import { openEvolutionHistory } from './evolution-history';
import type { Provider } from './providers';
import type { RuntimeEvolution } from './runtime/evolution';

export function configureEvolution(
  env: NodeJS.ProcessEnv,
  databasePath: string,
  executor: Provider,
): RuntimeEvolution | undefined {
  const {
    LOOP_EVOLUTION_WORKFLOW: workflowId,
    LOOP_EVOLUTION_FIXTURE: fixture,
    LOOP_EVOLUTION_RUBRIC: rubric,
    LOOP_EVOLUTION_JUDGE_MODEL: model,
    LOOP_OPENCODE_BASE_URL: baseUrl,
    OPENCODE_API_KEY: apiKey,
  } = env;
  if (!workflowId) return;
  if (
    !fixture?.trim() ||
    fixture.length > 3800 ||
    !rubric?.trim() ||
    rubric.length > 4000 ||
    !model?.trim() ||
    !apiKey
  )
    throw Error(
      'Evolution requires a fixture (up to 3800 characters), rubric (up to 4000), judge model and OpenCode credentials',
    );
  return {
    workflowId,
    fixture,
    minimumImprovement: 5,
    history: openEvolutionHistory(databasePath),
    propose: createEvolutionProposer(executor),
    evaluate: createEvolutionEvaluator(
      executor,
      openCodeProvider({ apiKey, model, baseUrl }),
      rubric,
    ),
  };
}
