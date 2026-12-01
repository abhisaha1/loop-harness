import { createCipheriv, createDecipheriv, randomBytes } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';

const prefix = 'LOOP_EXECUTOR_SECRET_';
export const scriptCredentialName = /^[A-Z][A-Z0-9_]{0,63}$/;

export function openCredentials(path: string, env: NodeJS.ProcessEnv = process.env) {
  const db = new DatabaseSync(path);
  db.exec(`PRAGMA busy_timeout=5000;
    CREATE TABLE IF NOT EXISTS settings_credentials (
      id TEXT PRIMARY KEY, nonce BLOB NOT NULL, ciphertext BLOB NOT NULL, tag BLOB NOT NULL
    );`);
  const raw = env.LOOP_SETTINGS_KEY_FILE
    ? readFileSync(env.LOOP_SETTINGS_KEY_FILE, 'utf8').trim()
    : env.LOOP_SETTINGS_KEY?.trim();
  if (raw && !/^[0-9a-f]{64}$/i.test(raw))
    throw Error('Settings encryption key must be 64 hex characters.');
  const key = raw ? Buffer.from(raw, 'hex') : undefined;
  const row = db.prepare('SELECT nonce,ciphertext,tag FROM settings_credentials WHERE id=?');
  function get(id: string) {
    const saved = row.get(id);
    if (!saved) return undefined;
    if (!key) throw Error('Settings encryption key is unavailable.');
    try {
      const decipher = createDecipheriv('aes-256-gcm', key, saved.nonce as Uint8Array);
      decipher.setAAD(Buffer.from(id));
      decipher.setAuthTag(saved.tag as Uint8Array);
      return Buffer.concat([
        decipher.update(saved.ciphertext as Uint8Array),
        decipher.final(),
      ]).toString('utf8');
    } catch {
      throw Error('Saved credential could not be decrypted.');
    }
  }
  function save(id: string, value: string) {
    if (!key || path === ':memory:')
      throw Error('Persistent storage and a settings encryption key are required.');
    const nonce = randomBytes(12);
    const cipher = createCipheriv('aes-256-gcm', key, nonce);
    cipher.setAAD(Buffer.from(id));
    const ciphertext = Buffer.concat([cipher.update(value, 'utf8'), cipher.final()]);
    db.prepare(
      `INSERT INTO settings_credentials VALUES(?,?,?,?)
      ON CONFLICT(id) DO UPDATE SET nonce=excluded.nonce, ciphertext=excluded.ciphertext, tag=excluded.tag`,
    ).run(id, nonce, ciphertext, cipher.getAuthTag());
  }
  function remove(id: string) {
    db.prepare('DELETE FROM settings_credentials WHERE id=?').run(id);
  }
  function has(id: string) {
    return Boolean(row.get(id));
  }
  function scripts() {
    const names = new Map<string, 'settings' | 'environment'>();
    for (const { id } of db
      .prepare("SELECT id FROM settings_credentials WHERE id LIKE 'script:%'")
      .all())
      names.set(String(id).slice(7), 'settings');
    for (const name of Object.keys(env)) {
      if (!name.startsWith(prefix) || !env[name]) continue;
      const alias = name.slice(prefix.length);
      if (scriptCredentialName.test(alias)) names.set(alias, 'environment');
    }
    return [...names]
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([name, source]) => ({ name, source }));
  }
  function scriptValues(names: string[]) {
    return Object.fromEntries(
      names.map((name) => {
        const value = env[prefix + name] || get('script:' + name);
        if (!value) throw Error('An authorized script credential is unavailable.');
        return [name, value];
      }),
    );
  }
  return {
    get,
    save,
    remove,
    has,
    scripts,
    scriptValues,
    writable: Boolean(key && path !== ':memory:'),
    close: () => db.close(),
  };
}
