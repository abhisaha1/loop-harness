import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { z } from 'zod';

const day = 86400000;
const date = (value: number) => new Date(value).toISOString().slice(0, 10);
const scope = {
  search: 'https://www.googleapis.com/auth/webmasters.readonly',
  ads: 'https://www.googleapis.com/auth/adsense.readonly',
};
const row = z.object({
  keys: z.array(z.string()).min(1).max(2),
  clicks: z.number().nonnegative(),
  impressions: z.number().nonnegative(),
  ctr: z.number().min(0).max(1),
  position: z.number().nonnegative(),
});
const searchReport = z.object({ rows: z.array(row).max(50).default([]) });
const adsReport = z.object({
  headers: z.array(z.object({ name: z.string(), currencyCode: z.string().optional() })),
  rows: z
    .array(z.object({ cells: z.array(z.object({ value: z.string().optional() })) }))
    .max(1)
    .default([]),
});
const credential = z.object({
  scope: z.string(),
  refresh_token: z.string().min(1),
});
const client = z.object({
  installed: z.object({ client_id: z.string(), client_secret: z.string() }),
});

export function createGoogleCollector(
  credentialsDirectory: string,
  account: string,
  request: typeof fetch = fetch,
) {
  if (!/^accounts\/pub-[0-9]+$/.test(account)) throw Error('Invalid AdSense publisher account');
  async function google(service: string, endpoint: string | URL, init: RequestInit) {
    const response = await request(endpoint, {
      ...init,
      redirect: 'error',
      signal: AbortSignal.timeout(30000),
    });
    if (!response.ok) throw Error(service + ' returned HTTP ' + response.status);
    return response.json() as Promise<unknown>;
  }
  async function token(service: keyof typeof scope) {
    const root = join(credentialsDirectory, service === 'search' ? 'search-console' : 'adsense');
    const saved = credential.parse(JSON.parse(await readFile(join(root, 'token.json'), 'utf8')));
    const oauth = client.parse(
      JSON.parse(await readFile(join(root, 'client.json'), 'utf8')),
    ).installed;
    if (saved.scope.trim() !== scope[service]) throw Error('Expected read-only Google credentials');
    const fresh = z
      .object({
        access_token: z.string().min(1),
        scope: z.string().optional(),
      })
      .parse(
        await google(service + ' OAuth', 'https://oauth2.googleapis.com/token', {
          method: 'POST',
          body: new URLSearchParams({
            ...oauth,
            refresh_token: saved.refresh_token,
            grant_type: 'refresh_token',
          }),
        }),
      );
    if (fresh.scope && fresh.scope.trim() !== scope[service])
      throw Error('Unexpected Google OAuth scope');
    return fresh.access_token;
  }
  async function search(domain: string, startDate: string, endDate: string) {
    const authorization = 'Bearer ' + (await token('search'));
    async function report(dimensions: string[], rowLimit: number) {
      return searchReport.parse(
        await google(
          'Search Console',
          'https://www.googleapis.com/webmasters/v3/sites/' +
            encodeURIComponent('sc-domain:' + domain) +
            '/searchAnalytics/query',
          {
            method: 'POST',
            headers: { authorization, 'content-type': 'application/json' },
            body: JSON.stringify({
              startDate,
              endDate,
              dimensions,
              rowLimit,
              dataState: 'final',
              type: 'web',
            }),
          },
        ),
      ).rows;
    }
    const [days, opportunities] = await Promise.all([
      report(['date'], 7),
      report(['page', 'query'], 50),
    ]);
    return { days, opportunities };
  }
  async function ads(domain: string, startDate: string, endDate: string) {
    const url = new URL('https://adsense.googleapis.com/v2/' + account + '/reports:generate');
    url.searchParams.set('dateRange', 'CUSTOM');
    url.searchParams.set('reportingTimeZone', 'GOOGLE_TIME_ZONE');
    url.searchParams.set('filters', 'DOMAIN_NAME==' + domain);
    url.searchParams.set('dimensions', 'DOMAIN_NAME');
    for (const metric of ['ESTIMATED_EARNINGS', 'PAGE_VIEWS', 'PAGE_VIEWS_RPM', 'IMPRESSIONS'])
      url.searchParams.append('metrics', metric);
    for (const [prefix, value] of [
      ['startDate', startDate],
      ['endDate', endDate],
    ]) {
      const [year, month, day] = value.split('-');
      for (const [field, part] of Object.entries({ year, month, day }))
        url.searchParams.set(prefix + '.' + field, String(Number(part)));
    }
    const authorization = 'Bearer ' + (await token('ads'));
    return adsReport.parse(await google('AdSense', url, { headers: { authorization } }));
  }
  return async (now: number, domain: string, lagDays = 3) => {
    if (!/^(?=.{1,253}$)(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$/.test(domain))
      throw Error('Invalid report domain');
    // Both reports use Pacific calendar dates. Leave three days for finalization.
    const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Los_Angeles' });
    const anchor = Date.parse(today.format(now) + 'T00:00:00Z');
    const start = date(anchor - (lagDays + 6) * day);
    const end = date(anchor - lagDays * day);
    const [searchData, adSense] = await Promise.all([
      search(domain, start, end),
      ads(domain, start, end),
    ]);
    return { domain, start, end, search: searchData, adSense };
  };
}
export type GoogleSnapshot = Awaited<ReturnType<ReturnType<typeof createGoogleCollector>>>;

export const googleReplaySnapshot = z.object({
  domain: z.string(),
  start: z.string(),
  end: z.string(),
  search: z.object({ days: searchReport.shape.rows, opportunities: searchReport.shape.rows }),
  adSense: adsReport,
});
