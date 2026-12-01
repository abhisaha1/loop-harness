import { expect, test } from 'vitest';
import { browserCommandError, describeBrowserAction } from './browser-receipt';

test('describes navigation using only the public hostname', () => {
  expect(
    describeBrowserAction([
      'open',
      'https://example.com/private/path?token=hidden',
      '--headers',
      'private headers',
    ]),
  ).toBe('open example.com');
  expect(describeBrowserAction(['get', 'attr', '@e76', 'href'])).toBe('get attr @e76');
  expect(describeBrowserAction(['fill', '#secret', 'password'])).toBe('fill');
});

test('reports navigation load timeouts without echoing the raw command', () => {
  expect(
    browserCommandError({
      message: 'Command failed with private arguments',
      stderr: "Timed out after 25000ms waiting for load state 'load'",
    }).message,
  ).toContain('did not reach load within 25000 ms');
});
