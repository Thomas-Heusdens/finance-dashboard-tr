// Puts watchlist.json in the user's own private alerts repo. The only place where the app talks to another site,
// and only after a tap. Nothing else is ever sent.

const API = 'https://api.github.com';
const FILE = 'watchlist.json';

/** The repo as "owner/name", and a key that can only change files in that repo. */
export interface Connection { repo: string; token: string }
export type SendProblem = 'offline' | 'key' | 'repo' | 'public' | 'not-alerts' | 'rights' | 'busy' | 'other';
export class SendError extends Error {
  problem: SendProblem;
  constructor(problem: SendProblem) { super(problem); this.problem = problem; }
}

/** Accepts "name/my-alerts" and the address of the repo page. */
export function readRepo(text: string): string | null {
  const found = /^(?:https?:\/\/)?(?:www\.)?(?:github\.com\/)?([A-Za-z0-9](?:[A-Za-z0-9-]{0,38}))\/([A-Za-z0-9._-]{1,100}?)(?:\.git)?(?:\/.*)?$/.exec(text.trim());
  return found && !/^\.+$/.test(found[2] as string) ? `${found[1]}/${found[2]}` : null;
}
/** Only the kind of key that can be limited to one repo. The older kind opens the whole account. */
export const isLimitedKey = (text: string) => /^github_pat_[A-Za-z0-9_]{10,300}$/.test(text.trim());

/** GitHub's page for a new key, with the name, the one right it needs and the longest end date filled in. */
export const NEW_KEY = `https://github.com/settings/personal-access-tokens/new?${new URLSearchParams({
  name: 'Finance dashboard alerts', description: 'Lets the app replace watchlist.json in my private alerts repo.', contents: 'write', expires_in: '366',
})}`;

const base64 = (text: string) => btoa(Array.from(new TextEncoder().encode(text), (b) => String.fromCharCode(b)).join(''));

export async function sendWatchlist({ repo, token }: Connection, text: string, request: typeof fetch = (...a) => fetch(...a)): Promise<void> {
  const call = async (path: string, body?: object) => {
    try {
      return await request(`${API}/repos/${repo}${path}`, {
        method: body ? 'PUT' : 'GET', cache: 'no-store', credentials: 'omit', referrerPolicy: 'no-referrer', signal: AbortSignal.timeout(20_000),
        headers: { Accept: 'application/vnd.github+json', Authorization: `Bearer ${token}`, 'X-GitHub-Api-Version': '2022-11-28', ...(body ? { 'Content-Type': 'application/json' } : {}) },
        ...(body ? { body: JSON.stringify(body) } : {}),
      });
    } catch { throw new SendError('offline'); }
  };
  const about = await call('');
  if (about.status === 401) throw new SendError('key');
  if (about.status === 404) throw new SendError('repo');
  if (!about.ok) throw new SendError('other');
  // The file holds notes and rules: never in a repo that others can read.
  if ((await about.json() as { private?: unknown }).private !== true) throw new SendError('public');

  for (let attempt = 1; ; attempt += 1) {
    const old = await call(`/contents/${FILE}`);
    if (old.status === 403) throw new SendError('rights');
    // The guide starts every alerts repo with this file. Without it, this is probably another repo.
    if (old.status === 404) throw new SendError('not-alerts');
    if (!old.ok) throw new SendError('other');
    const { sha } = await old.json() as { sha: string };
    const saved = await call(`/contents/${FILE}`, { message: 'New watchlist from the app', content: base64(text), sha });
    if (saved.ok) return;
    if (saved.status === 403 || saved.status === 404) throw new SendError('rights');
    // The alerts job can save something at the same moment: look again and retry.
    if (saved.status !== 409) throw new SendError('other');
    if (attempt === 3) throw new SendError('busy');
  }
}
