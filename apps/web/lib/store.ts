import { createHash } from 'node:crypto';
import { mkdir, readdir, readFile, rename, writeFile } from 'node:fs/promises';
import path from 'node:path';

/** The file changed since it was read; re-read and try again. */
export class ConflictError extends Error {}

export interface StoredFile<T = unknown> {
  data: T | null;
  /** Blob sha, or null when the file doesn't exist yet. */
  sha: string | null;
}

/** Files on the `data` branch (or a local folder during development). */
export interface DataStore {
  /** JSON files. */
  read(paths: string[]): Promise<Map<string, StoredFile>>;
  /** Paths of the files in these folders. A folder that doesn't exist has none. */
  list(folders: string[]): Promise<string[]>;
  /** Writes a JSON file if it still has `sha` (null = must not exist yet). Returns the new sha. */
  write(path: string, data: unknown, sha: string | null, message: string): Promise<string>;
  /** Raw bytes of a binary file, or null if there isn't one. */
  readBinary(path: string): Promise<Buffer | null>;
  /** Creates or replaces a binary file. Returns its new sha. */
  writeBinary(path: string, bytes: Buffer, message: string): Promise<string>;
}

const serialize = (data: unknown) => `${JSON.stringify(data, null, 2)}\n`;

// --- GitHub -------------------------------------------------------------------

class GitHubStore implements DataStore {
  constructor(
    private token: string,
    private owner: string,
    private repo: string,
    private branch: string,
  ) {}

  private headers() {
    return {
      authorization: `Bearer ${this.token}`,
      accept: 'application/vnd.github+json',
      'x-github-api-version': '2022-11-28',
      'user-agent': 'reminder-on-phone',
    };
  }

  /** One GraphQL query for every file, so a page load costs a single round trip. */
  async read(paths: string[]): Promise<Map<string, StoredFile>> {
    const out = new Map<string, StoredFile>();
    if (!paths.length) return out;
    const vars: Record<string, string> = { owner: this.owner, name: this.repo };
    const decls = ['$owner: String!', '$name: String!'];
    const fields = paths.map((p, i) => {
      vars[`e${i}`] = `${this.branch}:${p}`;
      decls.push(`$e${i}: String!`);
      return `f${i}: object(expression: $e${i}) { ... on Blob { oid text isTruncated } }`;
    });
    const repository = await this.query<{ oid: string; text: string | null; isTruncated: boolean }>(decls, fields, vars);
    paths.forEach((p, i) => {
      const blob = repository[`f${i}`];
      if (!blob) return out.set(p, { data: null, sha: null });
      if (blob.text === null || blob.isTruncated) throw new Error(`${p} is too large or not text`);
      out.set(p, { data: JSON.parse(blob.text), sha: blob.oid });
    });
    return out;
  }

  async list(folders: string[]): Promise<string[]> {
    const vars: Record<string, string> = { owner: this.owner, name: this.repo };
    folders.forEach((f, i) => (vars[`e${i}`] = `${this.branch}:${f}`));
    const repository = await this.query<{ entries: { name: string }[] }>(
      ['$owner: String!', '$name: String!', ...folders.map((_, i) => `$e${i}: String!`)],
      folders.map((_, i) => `f${i}: object(expression: $e${i}) { ... on Tree { entries { name } } }`),
      vars,
    );
    return folders.flatMap((f, i) => repository[`f${i}`]?.entries.map((e) => `${f}/${e.name}`) ?? []);
  }

  private async query<T>(decls: string[], fields: string[], variables: Record<string, string>): Promise<Record<string, T | null>> {
    const query = `query(${decls.join(', ')}) { repository(owner: $owner, name: $name) { ${fields.join(' ')} } }`;
    const res = await fetch('https://api.github.com/graphql', {
      method: 'POST',
      headers: this.headers(),
      body: JSON.stringify({ query, variables }),
      cache: 'no-store',
    });
    const body = (await res.json().catch(() => null)) as {
      data?: { repository: Record<string, T | null> | null };
      errors?: { message: string }[];
    } | null;
    if (!res.ok || !body?.data?.repository) {
      throw new Error(`GitHub read failed (${res.status}): ${body?.errors?.map((e) => e.message).join('; ') ?? 'no data'}`);
    }
    return body.data.repository;
  }

  private contentsUrl(filePath: string): string {
    return `https://api.github.com/repos/${this.owner}/${this.repo}/contents/${filePath.split('/').map(encodeURIComponent).join('/')}`;
  }

  async write(filePath: string, data: unknown, sha: string | null, message: string): Promise<string> {
    const res = await fetch(this.contentsUrl(filePath), {
      method: 'PUT',
      headers: this.headers(),
      body: JSON.stringify({
        message,
        branch: this.branch,
        content: Buffer.from(serialize(data)).toString('base64'),
        ...(sha ? { sha } : {}),
      }),
      cache: 'no-store',
    });
    // 409: sha is stale. 422: file appeared since we read it.
    if (res.status === 409 || res.status === 422) throw new ConflictError(`${filePath} changed`);
    if (!res.ok) throw new Error(`GitHub write of ${filePath} failed: ${res.status} ${(await res.text()).slice(0, 300)}`);
    const body = (await res.json()) as { content: { sha: string } };
    return body.content.sha;
  }

  async readBinary(filePath: string): Promise<Buffer | null> {
    // The raw media type works for files up to 100 MB (the JSON form stops at 1 MB).
    const res = await fetch(`${this.contentsUrl(filePath)}?ref=${encodeURIComponent(this.branch)}`, {
      headers: { ...this.headers(), accept: 'application/vnd.github.raw+json' },
      cache: 'no-store',
    });
    if (res.status === 404) return null;
    if (!res.ok) throw new Error(`GitHub read of ${filePath} failed: ${res.status}`);
    return Buffer.from(await res.arrayBuffer());
  }

  async writeBinary(filePath: string, bytes: Buffer, message: string): Promise<string> {
    for (let attempt = 0; ; attempt++) {
      // Replacing a file needs its current sha; the object media type returns it for files over 1 MB too.
      const head = await fetch(`${this.contentsUrl(filePath)}?ref=${encodeURIComponent(this.branch)}`, {
        headers: { ...this.headers(), accept: 'application/vnd.github.object+json' },
        cache: 'no-store',
      });
      if (!head.ok && head.status !== 404) throw new Error(`GitHub read of ${filePath} failed: ${head.status}`);
      const sha = head.ok ? ((await head.json()) as { sha: string }).sha : null;
      const res = await fetch(this.contentsUrl(filePath), {
        method: 'PUT',
        headers: this.headers(),
        body: JSON.stringify({ message, branch: this.branch, content: bytes.toString('base64'), ...(sha ? { sha } : {}) }),
        cache: 'no-store',
      });
      if ((res.status === 409 || res.status === 422) && attempt < 2) continue;
      if (!res.ok) throw new Error(`GitHub write of ${filePath} failed: ${res.status} ${(await res.text()).slice(0, 300)}`);
      return ((await res.json()) as { content: { sha: string } }).content.sha;
    }
  }
}

// --- Local folder (development) -----------------------------------------------

class FsStore implements DataStore {
  constructor(private root: string) {}

  private async load(p: string): Promise<{ text: string | null; sha: string | null }> {
    try {
      const text = await readFile(path.join(this.root, p), 'utf8');
      return { text, sha: createHash('sha1').update(text).digest('hex') };
    } catch (err) {
      if ((err as NodeJS.ErrnoException).code === 'ENOENT') return { text: null, sha: null };
      throw err;
    }
  }

  async read(paths: string[]): Promise<Map<string, StoredFile>> {
    const out = new Map<string, StoredFile>();
    for (const p of paths) {
      const { text, sha } = await this.load(p);
      out.set(p, { data: text === null ? null : JSON.parse(text), sha });
    }
    return out;
  }

  async list(folders: string[]): Promise<string[]> {
    const names = await Promise.all(
      folders.map(async (f) => {
        try {
          return (await readdir(path.join(this.root, f))).map((name) => `${f}/${name}`);
        } catch (err) {
          if ((err as NodeJS.ErrnoException).code === 'ENOENT') return [];
          throw err;
        }
      }),
    );
    return names.flat();
  }

  async write(p: string, data: unknown, sha: string | null): Promise<string> {
    const current = await this.load(p);
    if (current.sha !== sha) throw new ConflictError(`${p} changed`);
    const file = path.join(this.root, p);
    const text = serialize(data);
    await mkdir(path.dirname(file), { recursive: true });
    await writeFile(`${file}.tmp`, text);
    await rename(`${file}.tmp`, file);
    return createHash('sha1').update(text).digest('hex');
  }

  async readBinary(p: string): Promise<Buffer | null> {
    try {
      return await readFile(path.join(this.root, p));
    } catch (err) {
      if ((err as NodeJS.ErrnoException).code === 'ENOENT') return null;
      throw err;
    }
  }

  async writeBinary(p: string, bytes: Buffer): Promise<string> {
    const file = path.join(this.root, p);
    await mkdir(path.dirname(file), { recursive: true });
    await writeFile(`${file}.tmp`, bytes);
    await rename(`${file}.tmp`, file);
    return createHash('sha1').update(bytes).digest('hex');
  }
}

// -------------------------------------------------------------------------------

let store: DataStore | undefined;

export function getStore(): DataStore {
  if (store) return store;
  const { DATA_DIR, GH_TOKEN, GH_REPO, DATA_BRANCH } = process.env;
  if (DATA_DIR) {
    // Development only; keep the bundler from tracing the whole project.
    store = new FsStore(path.resolve(/*turbopackIgnore: true*/ process.cwd(), DATA_DIR));
  } else if (GH_TOKEN && GH_REPO?.includes('/')) {
    const [owner, repo] = GH_REPO.split('/') as [string, string];
    store = new GitHubStore(GH_TOKEN, owner, repo, DATA_BRANCH || 'data');
  } else {
    throw new Error('Set GH_TOKEN and GH_REPO (or DATA_DIR for local development).');
  }
  return store;
}

/** Read-modify-write with retries when someone else wrote the file in between. */
export async function updateJson<T>(
  filePath: string,
  mutate: (current: T | null) => T,
  message: string,
  attempts = 4,
): Promise<T> {
  const s = getStore();
  for (let i = 0; ; i++) {
    const current = (await s.read([filePath])).get(filePath)!;
    const next = mutate(current.data === null ? null : structuredClone(current.data as T));
    try {
      await s.write(filePath, next, current.sha, message);
      return next;
    } catch (err) {
      if (!(err instanceof ConflictError) || i >= attempts - 1) throw err;
    }
  }
}
