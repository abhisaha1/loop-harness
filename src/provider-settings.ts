import { DatabaseSync } from 'node:sqlite';
import { validateModel } from './opencode-provider';

export function openProviderSettings(path: string, initialModel = '') {
  const db = new DatabaseSync(path);
  db.exec(`PRAGMA journal_mode=WAL; PRAGMA busy_timeout=5000;
    CREATE TABLE IF NOT EXISTS provider_settings(key TEXT PRIMARY KEY,value TEXT NOT NULL)`);
  if (initialModel.trim()) {
    db.prepare('INSERT OR IGNORE INTO provider_settings VALUES(?,?)').run(
      'opencode_model',
      validateModel(initialModel),
    );
  }
  function getModel() {
    const row = db.prepare('SELECT value FROM provider_settings WHERE key=?').get('opencode_model');
    return row ? String(row.value) : '';
  }
  function setModel(value: string) {
    const model = validateModel(value);
    db.prepare(
      'INSERT INTO provider_settings VALUES(?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value',
    ).run('opencode_model', model);
    return model;
  }
  return { getModel, setModel, close: () => db.close() };
}
