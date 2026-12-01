import { expect, test } from 'vitest';
import { jsonArtifactBytes } from './json-artifact';

test('stores plain or markdown-fenced JSON as normalized JSON', () => {
  const expected = JSON.stringify({ slogan: 'hello' }, null, 2);
  expect(jsonArtifactBytes('{"slogan":"hello"}').toString()).toBe(expected);
  expect(jsonArtifactBytes('```json\n{"slogan":"hello"}\n```').toString()).toBe(expected);
  expect(
    jsonArtifactBytes('Here is the result:\n```json\n{"slogan":"hello"}\n```').toString(),
  ).toBe(expected);
  expect(jsonArtifactBytes('Result: {"slogan":"hello"}').toString()).toBe(expected);
});

test('rejects a response with no JSON value', () => {
  expect(() => jsonArtifactBytes('I found a slogan, and it says hello.')).toThrow();
});

test('does not save a nested object from an incomplete outer value', () => {
  expect(() => jsonArtifactBytes('{"items":[{"url":"https://example.test/one"}]')).toThrow();
});
