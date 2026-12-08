import type { DatabaseSync } from 'node:sqlite';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { gzipSync, gunzipSync } from 'node:zlib';
import path from 'node:path';
import type { Address } from './model';

export function addressFingerprint(rows: Address[]) {
  const values = rows.map(a => [a.id, a.label, a.lon, a.lat, a.city || null, a.zip || null])
    .sort((a, b) => String(a[0]) < String(b[0]) ? -1 : String(a[0]) > String(b[0]) ? 1 : 0);
  return createHash('sha256').update(JSON.stringify(values)).digest('hex');
}

// Replace only a checksum-matched RP address import. This never changes the
// agency's map, officials, saved drafts, preview edits or authentication.
export function applyPreparedAddressRefresh(
  db: DatabaseSync,
  plan: { marker: string; previousHash: string; replacementHash: string; records: Address[] },
  normalize: (value: string) => string,
) {
  if (db.prepare('SELECT id FROM app_migrations WHERE id=?').get(plan.marker)) return;
  if (addressFingerprint(plan.records) !== plan.replacementHash) throw Error('Address refresh checksum mismatch.');
  db.exec('BEGIN IMMEDIATE');
  try {
    if (db.prepare('SELECT id FROM app_migrations WHERE id=?').get(plan.marker)) { db.exec('COMMIT'); return; }
    const previous = db.prepare('SELECT id,label,lon,lat,city,zip FROM addresses ORDER BY id').all() as Address[];
    const hash = addressFingerprint(previous);
    if (hash === plan.previousHash) {
      db.exec('CREATE TABLE IF NOT EXISTS address_refresh_archive (migration TEXT PRIMARY KEY, previous_addresses BLOB NOT NULL, created_at TEXT NOT NULL)');
      db.prepare('INSERT INTO address_refresh_archive VALUES(?,?,?)').run(plan.marker, gzipSync(JSON.stringify(previous)), new Date().toISOString());
      db.exec('DELETE FROM addresses');
      const insert = db.prepare('INSERT INTO addresses(id,label,search,lon,lat,city,zip) VALUES(?,?,?,?,?,?,?)');
      for (const a of plan.records) insert.run(a.id, a.label,
        normalize([a.label, a.city || '', 'California CA', a.zip || '', 'USA United States'].join(' ')),
        a.lon, a.lat, a.city || null, a.zip || null);
    } else if (hash !== plan.replacementHash) {
      // An independently changed address database needs a separate review.
      db.exec('COMMIT');
      return;
    }
    db.prepare('INSERT INTO app_migrations(id) VALUES(?)').run(plan.marker);
    db.exec('COMMIT');
  } catch (error) { db.exec('ROLLBACK'); throw error; }
}

let manifest: Record<string, { previousHash: string; replacementHash: string; replacementCount: number }> | undefined;
export function refreshPreparedAddresses(db: DatabaseSync, agencyId: string, seedDir: string, normalize: (value: string) => string) {
  manifest ||= JSON.parse(readFileSync(path.join(process.cwd(), 'data/address-refresh-20261208.json'), 'utf8'));
  const plan = manifest?.[agencyId];
  if (!plan) return;
  const marker = 'sd-ng911-full-street-components-20261208:' + agencyId;
  if (db.prepare('SELECT id FROM app_migrations WHERE id=?').get(marker)) return;
  const records = JSON.parse(gunzipSync(readFileSync(path.join(seedDir, 'addresses.json.gz'))).toString('utf8')) as Address[];
  if (records.length !== plan.replacementCount) throw Error('Address refresh record count mismatch.');
  applyPreparedAddressRefresh(db, { ...plan, marker, records }, normalize);
}
