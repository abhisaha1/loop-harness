import { createHash } from 'node:crypto';
import { mkdir, readFile, readdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { declaredSkillTools } from './skill-tools';

export type SkillSummary = {
  id: string;
  name: string;
  description: string;
  tools: string[];
  source: string;
  path: string;
  revision: string;
  installedAt: string;
};
export type SkillListing = Omit<SkillSummary, 'id' | 'installedAt' | 'revision'> & {
  ref: string;
  revision: string;
};
type StoredSkill = Omit<SkillSummary, 'tools'> & { content: string; ref: string };
type GithubResponse = {
  private?: boolean;
  default_branch?: string;
  truncated?: boolean;
  tree?: { type: string; path: string; sha: string }[];
  encoding?: string;
  content?: string;
  sha?: string;
};

function repository(value: string) {
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    throw Error('Enter a public GitHub repository URL');
  }
  const parts = url.pathname.split('/').filter(Boolean);
  if (url.protocol !== 'https:' || url.hostname !== 'github.com' || parts.length !== 2 || url.hash)
    throw Error('Use a public GitHub repository URL such as https://github.com/owner/repo');
  const owner = parts[0];
  const repo = parts[1].replace(/\.git$/, '');
  if (!/^[A-Za-z0-9_.-]{1,100}$/.test(owner) || !/^[A-Za-z0-9_.-]{1,100}$/.test(repo))
    throw Error('Invalid GitHub repository URL');
  const query = [...url.searchParams.keys()];
  const ref = url.searchParams.get('ref')?.trim();
  if (query.some((key) => key !== 'ref') || url.searchParams.getAll('ref').length > 1)
    throw Error('Only the optional ref query parameter is supported');
  if (ref && (ref.length > 200 || /[\u0000-\u0020]/.test(ref)))
    throw Error('Invalid Git reference');
  return { owner, repo, ref: ref || undefined };
}

async function githubJson(url: string): Promise<GithubResponse> {
  const response = await fetch(url, {
    headers: { Accept: 'application/vnd.github+json', 'X-GitHub-Api-Version': '2022-11-28' },
    redirect: 'error',
    signal: AbortSignal.timeout(20000),
  });
  if (!response.ok) throw Error(`GitHub returned HTTP ${response.status}`);
  return (await response.json()) as GithubResponse;
}

function metadata(content: string, path: string) {
  const frontmatter = content.match(/^---\s*\n([\s\S]*?)\n---(?:\s*\n|$)/)?.[1] ?? '';
  const field = (key: string) => {
    const raw = frontmatter.match(new RegExp(`^${key}:\\s*(.+)$`, 'm'))?.[1]?.trim() ?? '';
    return raw.replace(/^['"]|['"]$/g, '').slice(0, key === 'description' ? 500 : 80);
  };
  const name = field('name') || path.split('/').at(-2) || 'Installed skill';
  const description = field('description') || 'No description provided.';
  return { name, description, tools: declaredSkillTools(content) };
}

export function openSkillLibrary(directory: string) {
  async function browse(source: string): Promise<SkillListing[]> {
    const { owner, repo, ref: requestedRef } = repository(source);
    const root = await githubJson(`https://api.github.com/repos/${owner}/${repo}`);
    if (root.private) throw Error('Only public GitHub repositories are supported');
    const ref = requestedRef ?? String(root.default_branch ?? 'main');
    const tree = await githubJson(
      `https://api.github.com/repos/${owner}/${repo}/git/trees/${encodeURIComponent(ref)}?recursive=1`,
    );
    if (tree.truncated) throw Error('Repository is too large to browse as a single skill catalog');
    const entries = (tree.tree ?? [])
      .filter((entry) => entry.type === 'blob' && entry.path.endsWith('/SKILL.md'))
      .slice(0, 40);
    return Promise.all(
      entries.map(async (entry) => {
        let content = '';
        try {
          const doc = await githubJson(
            `https://api.github.com/repos/${owner}/${repo}/contents/${entry.path.split('/').map(encodeURIComponent).join('/')}?ref=${encodeURIComponent(ref)}`,
          );
          if (doc.encoding === 'base64' && typeof doc.content === 'string')
            content = Buffer.from(doc.content.replace(/\s/g, ''), 'base64').toString('utf8');
        } catch {
          content = '';
        }
        return {
          ...metadata(content, entry.path),
          source: `https://github.com/${owner}/${repo}`,
          path: entry.path,
          ref,
          revision: entry.sha,
        };
      }),
    );
  }

  async function install(source: string, path: string, ref: string, revision: string) {
    const { owner, repo } = repository(source);
    if (
      !path ||
      path.length > 500 ||
      path.split('/').some((part) => !part || part === '.' || part === '..')
    )
      throw Error('Invalid skill path');
    if (!path.endsWith('/SKILL.md')) throw Error('Choose a skill folder containing SKILL.md');
    if (!ref || ref.length > 200) throw Error('Invalid Git reference');
    if (!/^[a-f0-9]{40,64}$/i.test(revision)) throw Error('Invalid skill revision');
    const result = await githubJson(
      `https://api.github.com/repos/${owner}/${repo}/contents/${path.split('/').map(encodeURIComponent).join('/')}?ref=${encodeURIComponent(ref)}`,
    );
    if (result.encoding !== 'base64' || typeof result.content !== 'string')
      throw Error('GitHub did not return a skill document');
    if (result.sha !== revision)
      throw Error('Skill changed while browsing; browse the repository again');
    const content = Buffer.from(result.content.replace(/\s/g, ''), 'base64').toString('utf8');
    if (!content.trim() || Buffer.byteLength(content) > 128 * 1024)
      throw Error('Skill document must be between 1 byte and 128 KB');
    const { name, description } = metadata(content, path);
    const id = createHash('sha256')
      .update(`${owner}/${repo}:${path}:${revision}`)
      .digest('hex')
      .slice(0, 24);
    const stored: StoredSkill = {
      id,
      name,
      description,
      source: `https://github.com/${owner}/${repo}`,
      path,
      revision,
      ref,
      installedAt: new Date().toISOString(),
      content,
    };
    await mkdir(directory, { recursive: true, mode: 0o700 });
    await writeFile(join(directory, id + '.json'), JSON.stringify(stored), { mode: 0o600 });
    return summary(stored);
  }

  async function list(): Promise<SkillSummary[]> {
    await mkdir(directory, { recursive: true, mode: 0o700 });
    const files = (await readdir(directory)).filter((name) => /^[a-f0-9]{24}\.json$/.test(name));
    const skills = await Promise.all(
      files.map(
        async (file) => JSON.parse(await readFile(join(directory, file), 'utf8')) as StoredSkill,
      ),
    );
    return skills.map(summary).sort((a, b) => a.name.localeCompare(b.name));
  }

  async function get(id: string) {
    if (!/^[a-f0-9]{24}$/.test(id)) return;
    try {
      return JSON.parse(await readFile(join(directory, id + '.json'), 'utf8')) as StoredSkill;
    } catch {
      return;
    }
  }

  async function remove(id: string) {
    if (!/^[a-f0-9]{24}$/.test(id)) return false;
    const { unlink } = await import('node:fs/promises');
    try {
      await unlink(join(directory, id + '.json'));
      return true;
    } catch {
      return false;
    }
  }

  return { browse, install, list, get, remove };
}

function summary(skill: StoredSkill): SkillSummary {
  return {
    id: skill.id,
    name: skill.name,
    description: skill.description,
    tools: declaredSkillTools(skill.content),
    source: skill.source,
    path: skill.path,
    revision: skill.revision,
    installedAt: skill.installedAt,
  };
}

export type SkillLibrary = ReturnType<typeof openSkillLibrary>;
