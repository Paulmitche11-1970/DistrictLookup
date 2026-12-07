import type { DatabaseSync } from 'node:sqlite';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import path from 'node:path';
import type { Content, DistrictMap } from './model';

const fingerprint = (map: DistrictMap) =>
  createHash('sha256').update(JSON.stringify(map)).digest('hex');
const originalHash = 'c3e4459022d9d17e0d44b8d5b891b686a301ca4fe31a8a0713d579972de3260d';
let correction: DistrictMap | undefined;

// Correct only the exact RP-prepared source. Preserve custom maps and every
// other field; keep draft, published and preview-reset versions independent.
export function correctPreparedBoundary(
  db: DatabaseSync,
  agencyId: string,
  table: 'app_state' | 'client_preview_state' = 'app_state',
) {
  if (agencyId !== 'laguna-niguel') return;
  const marker = `laguna-niguel-county-geometry-20261206:${table}`;
  if (db.prepare('SELECT id FROM app_migrations WHERE id=?').get(marker)) return;
  if (!db.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name=?").get(table)) return;
  correction ||= JSON.parse(gunzipSync(readFileSync(path.join(process.cwd(), 'data/laguna-niguel-boundary-correction-20261206.json.gz'))).toString('utf8')) as DistrictMap;
  if (fingerprint(correction) !== 'e7877578613c5f929c4a495e6be7bbf72a58743aafaa39b9a9373499253c1ca8') throw Error('Boundary correction checksum mismatch.');
  db.exec('BEGIN IMMEDIATE');
  try {
    if (db.prepare('SELECT id FROM app_migrations WHERE id=?').get(marker)) { db.exec('COMMIT'); return; }
    const row = db.prepare(`SELECT * FROM ${table} WHERE id=1`).get() as {
      draft: string; published: string; baseline?: string; revision: number; published_revision: number; published_at: string;
    } | undefined;
    if (!row) { db.exec('COMMIT'); return; }
    const apply = (raw: string) => {
      const content = JSON.parse(raw) as Content;
      if (fingerprint(content.map) !== originalHash) return raw;
      content.map = correction!;
      content.mapName = 'Current OC Registrar council districts — city GIS cross-check';
      return JSON.stringify(content);
    };
    const draft = apply(row.draft), published = apply(row.published);
    const baseline = row.baseline === undefined ? undefined : apply(row.baseline);
    if (draft !== row.draft || published !== row.published || baseline !== row.baseline) {
      db.exec('CREATE TABLE IF NOT EXISTS boundary_correction_archive (migration TEXT PRIMARY KEY, previous_state TEXT NOT NULL, created_at TEXT NOT NULL)');
      const now = new Date().toISOString();
      db.prepare('INSERT INTO boundary_correction_archive VALUES(?,?,?)').run(marker, JSON.stringify(row), now);
      const publishedRevision = published !== row.published ? Math.max(row.revision, row.published_revision) + 1 : row.published_revision;
      const revision = draft === published ? Math.max(row.revision + 1, publishedRevision) : Math.max(row.revision, publishedRevision) + 1;
      const values = [draft, published, revision, publishedRevision, published !== row.published ? now : row.published_at];
      if (baseline !== undefined) values.push(baseline);
      db.prepare(`UPDATE ${table} SET draft=?,published=?,revision=?,published_revision=?,published_at=?${baseline === undefined ? '' : ',baseline=?'} WHERE id=1`).run(...values);
      db.prepare(`INSERT INTO ${table === 'app_state' ? 'audit' : 'client_preview_audit'}(actor,action,detail,created_at) VALUES(?,?,?,?)`).run('system', 'Prepared boundary corrected', 'Applied validated county geometry to matching original map only; archived previous state.', now);
    }
    db.prepare('INSERT INTO app_migrations(id) VALUES(?)').run(marker);
    db.exec('COMMIT');
  } catch (error) { db.exec('ROLLBACK'); throw error; }
}
