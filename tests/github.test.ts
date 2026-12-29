import { describe, expect, it } from 'vitest';
import { NEW_KEY, SendError, isLimitedKey, readRepo, sendWatchlist } from '../src/app/data/github.ts';

const to = { repo: 'invented/my-alerts', token: 'pretend-key' };
type Answer = [number, object?];
/** A pretend GitHub that gives these answers in order. */
function github(...answers: Answer[]) {
  const asked: { url: string; method: string; body: Record<string, string> | null; headers: Record<string, string> }[] = [];
  const request = (async (url: string, o: RequestInit) => {
    asked.push({ url, method: o.method ?? 'GET', body: o.body ? JSON.parse(o.body as string) : null, headers: o.headers as Record<string, string> });
    const [status, body] = answers[asked.length - 1] ?? [500];
    return new Response(JSON.stringify(body ?? {}), { status });
  }) as typeof fetch;
  return { asked, request };
}
const problem = async (...answers: Answer[]) => { const g = github(...answers); const e = await sendWatchlist(to, 'x', g.request).then(() => null, (x: unknown) => x); return [e instanceof SendError ? e.problem : e, g.asked.filter((a) => a.method === 'PUT').length]; };
const PRIVATE: Answer = [200, { private: true }];
const OLD: Answer = [200, { sha: 'old' }];

describe('sending the watchlist to the private repo', () => {
  it('replaces the one file, with every character intact', async () => {
    const g = github(PRIVATE, OLD, [200]);
    await sendWatchlist(to, '{"note":"Été à 15 € ✓"}', g.request);
    expect(g.asked.map((a) => `${a.method} ${a.url}`)).toEqual(['GET https://api.github.com/repos/invented/my-alerts', 'GET https://api.github.com/repos/invented/my-alerts/contents/watchlist.json', 'PUT https://api.github.com/repos/invented/my-alerts/contents/watchlist.json']);
    expect(g.asked[2]!.body!.sha).toBe('old');
    expect(Buffer.from(g.asked[2]!.body!.content!, 'base64').toString('utf8')).toBe('{"note":"Été à 15 € ✓"}');
    expect(g.asked.every((a) => !a.url.includes(to.token) && a.headers.Authorization === `Bearer ${to.token}`)).toBe(true);
  });
  it('never writes in a public repo, or in one that is not an alerts repo', async () => {
    expect(await problem([200, { private: false }])).toEqual(['public', 0]);
    expect(await problem([200, {}])).toEqual(['public', 0]);
    expect(await problem(PRIVATE, [404])).toEqual(['not-alerts', 0]);
  });
  it('says what is wrong', async () => {
    expect([await problem([401]), await problem([404]), await problem([500]), await problem(PRIVATE, [403])]).toEqual([['key', 0], ['repo', 0], ['other', 0], ['rights', 0]]);
    expect(await problem(PRIVATE, OLD, [403])).toEqual(['rights', 1]);
    await expect(sendWatchlist(to, 'x', (async () => { throw new TypeError('Failed to fetch'); }) as typeof fetch)).rejects.toMatchObject({ problem: 'offline' });
  });
  it('tries again when the job saved something at the same moment', async () => {
    const g = github(PRIVATE, OLD, [409], [200, { sha: 'new' }], [200]);
    await sendWatchlist(to, 'x', g.request);
    expect(g.asked.at(-1)!.body!.sha).toBe('new');
    expect(await problem(PRIVATE, OLD, [409], OLD, [409], OLD, [409])).toEqual(['busy', 3]);
  });
  it('reads a repo name or address', () => {
    for (const x of ['invented/my-alerts', ' https://github.com/invented/my-alerts ', 'github.com/invented/my-alerts.git', 'https://github.com/invented/my-alerts/settings']) expect(readRepo(x), x).toBe('invented/my-alerts');
    for (const x of ['', 'my-alerts', 'a/..', 'a/b?x=1', 'https://example.com/a/b', '../x']) expect(readRepo(x), x).toBeNull();
  });
  it('refuses the kind of key that opens the whole account', () => { expect(isLimitedKey('github_pat_invented_1')).toBe(true); expect(isLimitedKey('ghp_invented12345')).toBe(false); });
  it('asks GitHub for one right only', () => expect([...new URL(NEW_KEY).searchParams.keys()]).toEqual(['name', 'description', 'contents', 'expires_in']));
});
