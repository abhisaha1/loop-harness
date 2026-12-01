import { openReviewSummaryCache } from '../improvements/review-summary-cache';
import { createReviewSummarizer } from '../improvements/review-summarizer';
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { openProviderSettings } from '../provider-settings';
import { openConnectionStore } from './connection-store';
import { openCredentials } from './credentials';
import { openMcpStore } from './mcp-store';
import { openPromptStore } from './prompt-store';
import { providerConnections } from './provider-connections';

export function openInstanceSettings(path: string, env: NodeJS.ProcessEnv = process.env) {
  const prompts = openPromptStore(path);
  const credentials = openCredentials(path, env);
  const legacy = openProviderSettings(path);
  const connections = openConnectionStore(path, env.LOOP_PROVIDER_ALLOWED_ORIGINS ?? '');
  const mcp = openMcpStore(path, env.LOOP_MCP_ALLOWED_ORIGINS ?? '');
  const providers = providerConnections(connections, credentials, legacy, env);
  const summaries = openReviewSummaryCache(path);
  const summarizeReview = createReviewSummarizer(() => {
    const id = connections.assigned('summarizer');
    const config = id && providers.configured(id);
    if (
      !config ||
      !config.model ||
      (config.requiresKey && providers.source(config.id) === 'missing')
    )
      return;
    return {
      identity: JSON.stringify([config.id, config.model, config.baseUrl]),
      provider: providers.open(config.id),
    };
  }, summaries);

  function status() {
    const google = ['search-console', 'adsense'].map((id) => ({
      name: id === 'search-console' ? 'Google Search Console' : 'Google AdSense',
      configured: Boolean(
        env.LOOP_GOOGLE_CREDENTIALS &&
          ['token.json', 'client.json'].every((file) =>
            existsSync(join(env.LOOP_GOOGLE_CREDENTIALS!, id, file)),
          ) &&
          (id === 'search-console' || env.LOOP_ADSENSE_ACCOUNT),
      ),
      source: 'mounted file',
    }));
    return [
      {
        name: 'Instance login',
        configured: Boolean(env.LOOP_AUTH_TOKEN_FILE || env.LOOP_AUTH_TOKEN),
        source: env.LOOP_AUTH_TOKEN_FILE ? 'mounted file' : 'environment',
      },
      {
        name: 'Script executor transport',
        configured: Boolean(env.LOOP_EXECUTOR_TOKEN_FILE && env.LOOP_EXECUTOR_URL),
        source: 'mounted file',
      },
      {
        name: 'Hermes read access',
        configured: Boolean(env.LOOP_HERMES_READ_TOKEN_FILE && env.LOOP_HERMES_WORKFLOW_ID),
        source: 'mounted file',
      },
      ...google,
      {
        name: 'Letterpad Newsroom',
        configured: ['DIR', 'ENV_FILE', 'DB', 'MODE'].every(
          (field) => env['LOOP_LETTERPAD_NEWSROOM_' + field],
        ),
        source: 'external worker environment',
      },
    ];
  }
  function close() {
    prompts.close();
    credentials.close();
    connections.close();
    legacy.close();
    mcp.close();
    summaries.close();
  }
  return {
    prompts,
    credentials,
    legacy,
    connections,
    providers,
    mcp,
    status,
    summarizeReview,
    close,
  };
}
