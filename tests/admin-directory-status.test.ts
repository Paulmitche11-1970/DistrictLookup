import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, readdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { inAgency } from '../lib/agency-scope';
import { instances } from '../lib/instances';
import { clientPreviewEdited } from '../lib/store';

void test('Admin directory checks every agency without importing address databases', () => {
  const previous = process.env.DATA_DIR;
  const dir = mkdtempSync(path.join(tmpdir(), 'rp-directory-status-'));
  process.env.DATA_DIR = dir;
  try {
    for (const agency of instances) assert.equal(inAgency(agency.id, clientPreviewEdited), false);
    assert.deepEqual(readdirSync(dir), []);
    const agencyDir = path.join(dir, 'arpeeville'); mkdirSync(agencyDir);
    const db = new DatabaseSync(path.join(agencyDir, 'district-lookup.sqlite'));
    try {
      db.exec('CREATE TABLE client_preview_state(id INTEGER PRIMARY KEY, draft TEXT, baseline TEXT)');
      db.prepare('INSERT INTO client_preview_state VALUES(1,?,?)').run('original', 'original');
      assert.equal(inAgency('arpeeville', clientPreviewEdited), false);
      db.exec("UPDATE client_preview_state SET draft='client changes'");
      assert.equal(inAgency('arpeeville', clientPreviewEdited), true);
      assert.deepEqual(db.prepare("SELECT name FROM sqlite_master WHERE type='table'").all().map(row => row.name), ['client_preview_state']);
    } finally { db.close(); }
  } finally {
    if (previous === undefined) delete process.env.DATA_DIR;
    else process.env.DATA_DIR = previous;
  }
});
