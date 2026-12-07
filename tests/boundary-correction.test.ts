import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { correctPreparedBoundary } from '../lib/boundary-correction';
const originalMap = JSON.parse(gunzipSync(readFileSync('tests/fixtures/laguna-niguel-original-map.json.gz')).toString('utf8'));
const expected = JSON.parse(readFileSync('data/agencies/laguna-niguel/seed.json', 'utf8')).map;
function fixture() {
  const db = new DatabaseSync(':memory:');
  db.exec(`CREATE TABLE app_migrations(id TEXT PRIMARY KEY);
    CREATE TABLE app_state(id INTEGER PRIMARY KEY,draft TEXT,published TEXT,revision INTEGER,published_revision INTEGER,published_at TEXT);
    CREATE TABLE client_preview_state(id INTEGER PRIMARY KEY,draft TEXT,published TEXT,baseline TEXT,revision INTEGER,published_revision INTEGER,published_at TEXT);
    CREATE TABLE audit(actor TEXT,action TEXT,detail TEXT,created_at TEXT);
    CREATE TABLE client_preview_audit(actor TEXT,action TEXT,detail TEXT,created_at TEXT);`);
  const raw = JSON.stringify({map: originalMap, agency: {name:'Prepared'}, officials:[{name:'Client-maintained person', photo:'/custom.png'}]});
  db.prepare('INSERT INTO app_state VALUES(1,?,?,4,4,?)').run(raw,raw,'old');
  db.prepare('INSERT INTO client_preview_state VALUES(1,?,?,?,4,4,?)').run(raw,raw,raw,'old');
  return db;
}
void test('Boundary correction updates old live and preview maps, preserves edits and archives prior versions once', () => {
  const db=fixture();
  try {
    const old = db.prepare('SELECT draft FROM app_state').get()!.draft as string;
    const edited = JSON.parse(old); edited.agency.name='Unpublished change';
    db.prepare('UPDATE app_state SET draft=?').run(JSON.stringify(edited));
    for(const table of ['app_state','client_preview_state'] as const) {
      correctPreparedBoundary(db,'laguna-niguel',table);
      const row=db.prepare(`SELECT * FROM ${table}`).get()!;
      for(const field of ['draft','published',...(table==='client_preview_state'?['baseline']:[])]) {
        const content=JSON.parse(row[field] as string);
        assert.deepEqual(content.map,expected);assert.equal(content.officials[0].photo,'/custom.png');
      }
      assert.ok(Number(row.revision)>4);
      correctPreparedBoundary(db,'laguna-niguel',table);
      assert.deepEqual(db.prepare(`SELECT * FROM ${table}`).get(),row);
    }
    const live=db.prepare('SELECT * FROM app_state').get()!;
    assert.equal(JSON.parse(live.draft as string).agency.name,'Unpublished change');
    assert.equal(JSON.parse(live.published as string).agency.name,'Prepared');
    assert.ok(Number(live.revision)>Number(live.published_revision));
    assert.equal(db.prepare('SELECT COUNT(*) n FROM boundary_correction_archive').get()!.n,2);
    assert.equal(JSON.parse(JSON.parse(db.prepare('SELECT previous_state FROM boundary_correction_archive LIMIT 1').get()!.previous_state as string).published).map.features.length,5);
  } finally {db.close();}
});
void test('Boundary correction leaves other agencies and custom district geometry untouched',()=>{
  const db=fixture();
  try {
    const before=db.prepare('SELECT * FROM app_state').get()!;
    correctPreparedBoundary(db,'martinez');assert.deepEqual(db.prepare('SELECT * FROM app_state').get(),before);
    const custom=JSON.parse(before.draft as string);custom.map.features[0].properties.district='Custom';
    const raw=JSON.stringify(custom);db.prepare('UPDATE app_state SET draft=?').run(raw);
    correctPreparedBoundary(db,'laguna-niguel');
    assert.equal(db.prepare('SELECT draft FROM app_state').get()!.draft,raw);
    assert.deepEqual(JSON.parse(db.prepare('SELECT published FROM app_state').get()!.published as string).map,expected);
  } finally {db.close();}
});
