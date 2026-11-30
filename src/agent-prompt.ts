export function composeAgentPrompt(
  instructions: string,
  skill: string,
  learned: string,
  context: string,
  handoff: string,
) {
  return (instructions + skill + learned + context + '\n\nMost recent handoff:\n' + handoff).slice(
    0,
    12000,
  );
}
