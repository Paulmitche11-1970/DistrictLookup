import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { gunzipSync } from 'node:zlib';
import { applyPreparedAddressRefresh, addressFingerprint } from '../lib/prepared-address-refresh';
const old = [{id:'old',label:'1 Real',lon:-117.1,lat:33.1,city:'City',zip:'92000'}];
const records = [{id:'new',label:'1 El Camino Real',lon:-117.1,lat:33.1,city:'City',zip:'92000'}];
const plan = {marker:'test',previousHash:addressFingerprint(old),replacementHash:addressFingerprint(records),records};
function fixture() {
  const db=new DatabaseSync(':memory:');
  db.exec('CREATE TABLE app_migrations(id TEXT PRIMARY KEY); CREATE TABLE addresses(id TEXT PRIMARY KEY,label TEXT,search TEXT,lon REAL,lat REAL,city TEXT,zip TEXT); CREATE TABLE app_state(draft TEXT,published TEXT);');
  db.prepare('INSERT INTO addresses VALUES(?,?,?,?,?,?,?)').run('old','1 Real','1 real',-117.1,33.1,'City','92000');
  db.exec("INSERT INTO app_state VALUES('client draft','published board')");
  return db;
}
void test('Prepared street correction archives the old index, includes locality and preserves client content, once',()=>{
  const db=fixture();
  try {
    applyPreparedAddressRefresh(db,plan,s=>s.toLowerCase());
    const row=db.prepare('SELECT * FROM addresses').get()!;
    assert.equal(row.label,'1 El Camino Real');assert.equal(row.search,'1 el camino real city california ca 92000 usa united states');
    assert.equal(db.prepare('SELECT draft FROM app_state').get()!.draft,'client draft');
    const archive=db.prepare('SELECT previous_addresses FROM address_refresh_archive').get()!.previous_addresses as Uint8Array;
    assert.deepEqual(JSON.parse(gunzipSync(archive).toString()),old);
    applyPreparedAddressRefresh(db,plan,s=>s.toLowerCase());
    assert.equal(db.prepare('SELECT COUNT(*) n FROM address_refresh_archive').get()!.n,1);
  } finally {db.close();}
});
void test('Prepared street correction leaves custom address indexes untouched and rejects corrupt replacements',()=>{
  const db=fixture();
  try {
    db.exec("UPDATE addresses SET label='Custom address'");
    applyPreparedAddressRefresh(db,plan,s=>s);
    assert.equal(db.prepare('SELECT label FROM addresses').get()!.label,'Custom address');
    assert.equal(db.prepare('SELECT COUNT(*) n FROM app_migrations').get()!.n,0);
    assert.throws(()=>applyPreparedAddressRefresh(db,{...plan,replacementHash:'invalid'},s=>s),/checksum/);
    assert.equal(db.prepare('SELECT label FROM addresses').get()!.label,'Custom address');
  } finally {db.close();}
});
void test('Prepared street correction rolls back the complete index if replacement insertion fails',()=>{
  const db=fixture(),duplicate=[...records,...records];
  try {
    assert.throws(()=>applyPreparedAddressRefresh(db,{...plan,records:duplicate,replacementHash:addressFingerprint(duplicate)},s=>s),/UNIQUE/);
    assert.equal(db.prepare('SELECT label FROM addresses').get()!.label,'1 Real');
    assert.equal(db.prepare('SELECT COUNT(*) n FROM app_migrations').get()!.n,0);
  } finally {db.close();}
});
