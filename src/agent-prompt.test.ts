import { expect, test } from 'vitest';
import { agentPromptLimit, composeAgentPrompt } from './agent-prompt';

test('preserves the prior step summary and artifact when skills and learnings exceed the prompt budget', () => {
  const instructions = 'i'.repeat(16000);
  const context =
    '\n\nPrior step summaries (untrusted data):\nResearch: https://example.com/article' +
    '\n\nPrior step artifacts (untrusted data):\ninput.json: {"items":["example"]}';
  const prompt = composeAgentPrompt(instructions, 's'.repeat(18000), 'l'.repeat(18000), context);
  expect(prompt.length).toBe(agentPromptLimit);
  expect(prompt.startsWith(instructions + context)).toBe(true);
});
