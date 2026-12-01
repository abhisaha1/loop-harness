export const agentPromptLimit = 25000;

export function composeAgentPrompt(
  instructions: string,
  skill: string,
  learned: string,
  context: string,
) {
  return (instructions + context + skill + learned).slice(0, agentPromptLimit);
}
