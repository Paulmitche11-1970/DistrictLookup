import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { database, normalizeSearch } from '../lib/store';
import { inAgency } from '../lib/agency-scope';

void test('Fresh address imports include locality text and preserve later custom records', () => {
  process.env.DATA_DIR = mkdtempSync(path.join(tmpdir(), 'rp-address-new-'));
  inAgency('arpeeville', () => {
    const db = database();
    assert.ok(db.prepare('SELECT id FROM app_migrations WHERE id=?').get('address-search-locality-v1'));
    const rows = db.prepare('SELECT label,search FROM addresses').all() as {label:string;search:string}[];
    assert.ok(rows.length > 30);
    assert.ok(rows.every(a => a.search.includes(normalizeSearch('Arpeeville California CA'))));
    assert.ok(db.prepare("SELECT name FROM sqlite_master WHERE name='addresses_search'").get());
    db.prepare('INSERT INTO addresses(id,label,search,lon,lat) VALUES(?,?,?,?,?)').run('staff-custom','7 Test Way','7 test way',-122.3,37.5);
    assert.ok(database().prepare('SELECT id FROM addresses WHERE id=?').get('staff-custom'));
    db.close();
  });
});

void test('Legacy locality migration streams all records without dropping postal and city searches', () => {
  const dir = mkdtempSync(path.join(tmpdir(), 'rp-address-old-'));
  process.env.DATA_DIR = dir;
  const db = new DatabaseSync(path.join(dir, 'district-lookup.sqlite'));
  const content = readFileSync('data/seed.json', 'utf8');
  db.exec('CREATE TABLE app_state(id INTEGER PRIMARY KEY,draft TEXT,published TEXT,revision INTEGER DEFAULT 1,published_revision INTEGER DEFAULT 1,published_at TEXT);CREATE TABLE addresses(id TEXT PRIMARY KEY,label TEXT,search TEXT,lon REAL,lat REAL,city TEXT,zip TEXT)');
  db.prepare('INSERT INTO app_state(id,draft,published,published_at) VALUES(1,?,?,?)').run(content,content,'original');
  const add=db.prepare('INSERT INTO addresses VALUES(?,?,?,?,?,?,?)');
  for(let i=1;i<=25;i++) add.run('legacy-'+i,i+' Test Avenue',i+' test ave',-122.1,38,'Martinez','94553');
  db.close();
  inAgency('martinez', () => {
    const migrated=database();
    const rows=migrated.prepare('SELECT search FROM addresses').all() as {search:string}[];
    assert.equal(rows.length,25);
    assert.ok(rows.every(a=>a.search.includes('martinez')&&a.search.includes('94553')&&a.search.includes('california')));
    assert.ok(migrated.prepare('SELECT id FROM app_migrations WHERE id=?').get('address-search-locality-v1'));
    migrated.close();
  });
});
