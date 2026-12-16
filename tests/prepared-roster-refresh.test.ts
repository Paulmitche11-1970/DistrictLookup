import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { readFileSync } from 'node:fs';
import { mergePreparedRoster, refreshPreparedRoster } from '../lib/prepared-roster-refresh';
import type { Content } from '../lib/model';

const manifest = JSON.parse(readFileSync('data/prepared-roster-refresh-20261207.json', 'utf8'));
const refresh = manifest['barstow-college'];
const original = refresh.before as Content;
function fixture() {
  const db = new DatabaseSync(':memory:');
  db.exec(`CREATE TABLE app_migrations (id TEXT PRIMARY KEY);
    CREATE TABLE app_state (id INTEGER PRIMARY KEY, draft TEXT, published TEXT, revision INTEGER, published_revision INTEGER, published_at TEXT);
    CREATE TABLE audit (actor TEXT, action TEXT, detail TEXT, created_at TEXT);
    CREATE TABLE client_preview_state (id INTEGER PRIMARY KEY, draft TEXT, published TEXT, baseline TEXT, revision INTEGER, published_revision INTEGER, published_at TEXT);
    CREATE TABLE client_preview_audit (actor TEXT, action TEXT, detail TEXT, created_at TEXT);`);
  const raw = JSON.stringify(original);
  db.prepare('INSERT INTO app_state VALUES(1,?,?,7,7,?)').run(raw, raw, 'original-date');
  db.prepare('INSERT INTO client_preview_state VALUES(1,?,?,?,7,7,?)').run(raw, raw, raw, 'original-date');
  return db;
}
const row = (db: DatabaseSync, table: string) => db.prepare(`SELECT * FROM ${table}`).get() as {
  draft: string; published: string; baseline?: string; revision: number; published_revision: number; published_at: string;
};

void test('Calleguas portrait refresh fills four missing photos across live and preview while retaining custom edits', () => {
  const change = manifest['calleguas-water'];
  const content = JSON.parse(readFileSync('data/agencies/calleguas-water/seed.json', 'utf8')) as Content;
  content.officials = structuredClone(change.before.officials);
  const custom = structuredClone(content);
  custom.officials.find(o => o.id === 'raul-avila')!.photo = '/client-portrait.webp';
  custom.officials.find(o => o.id === 'reddy-pakala')!.bio = '<p>Client biography</p>';
  custom.agency.heading = 'Unpublished client heading';
  const db = fixture();
  try {
    const raw = JSON.stringify(content), edited = JSON.stringify(custom);
    db.prepare('UPDATE app_state SET draft=?,published=?').run(edited, raw);
    db.prepare('UPDATE client_preview_state SET draft=?,published=?,baseline=?').run(edited, edited, raw);
    for (const table of ['app_state', 'client_preview_state'] as const) {
      refreshPreparedRoster(db, 'calleguas-water', table);
      const saved = row(db, table);
      const draft = JSON.parse(saved.draft) as Content;
      assert.equal(draft.officials.find(o => o.id === 'raul-avila')!.photo, '/client-portrait.webp');
      assert.equal(draft.officials.find(o => o.id === 'reddy-pakala')!.bio, '<p>Client biography</p>');
      assert.equal(draft.agency.heading, 'Unpublished client heading');
      assert.equal(draft.officials.filter(o => o.photo).length, 5);
      const defaults = JSON.parse(saved.baseline || saved.published) as Content;
      assert.deepEqual(defaults.officials, change.after.officials);
      assert.equal(defaults.agency.heading, content.agency.heading);
      refreshPreparedRoster(db, 'calleguas-water', table);
      assert.deepEqual(row(db, table), saved);
    }
  } finally { db.close(); }
});

void test('Refreshes live and preview defaults, archives the previous state and rejects stale editor saves', () => {
  const db = fixture();
  try {
    for (const table of ['app_state', 'client_preview_state'] as const) {
      const before = row(db, table);
      refreshPreparedRoster(db, 'barstow-college', table);
      const after = row(db, table);
      assert.deepEqual(JSON.parse(after.published), refresh.after);
      assert.equal(after.draft, after.published);
      if (after.baseline) assert.equal(after.baseline, after.published);
      assert.ok(after.revision > before.revision);
      assert.equal(after.revision, after.published_revision);
      assert.equal(db.prepare(`UPDATE ${table} SET draft=? WHERE revision=?`).run('stale', before.revision).changes, 0);
      const archive = db.prepare('SELECT previous_state FROM prepared_roster_archive WHERE migration LIKE ?').get('%:' + table) as { previous_state: string };
      assert.deepEqual(JSON.parse(archive.previous_state), { ...before });
      refreshPreparedRoster(db, 'barstow-college', table);
      assert.deepEqual(row(db, table), after);
    }
    assert.equal((db.prepare('SELECT count(*) n FROM prepared_roster_archive').get() as { n: number }).n, 2);
  } finally { db.close(); }
});

void test('Updates unchanged terms while preserving client biography, crop, unpublished settings and the independent reset baseline', () => {
  const db = fixture();
  try {
    const draft = structuredClone(original);
    draft.officials.find(o => o.id === 'A')!.bio = '<p>Client biography</p>';
    draft.officials.find(o => o.id === 'A')!.photo = '/client-portrait.webp';
    draft.agency.heading = 'Unpublished heading';
    db.prepare('UPDATE client_preview_state SET draft=?,revision=9').run(JSON.stringify(draft));
    refreshPreparedRoster(db, 'barstow-college', 'client_preview_state');
    const after = row(db, 'client_preview_state');
    const edited = JSON.parse(after.draft) as Content;
    assert.equal(edited.officials.find(o => o.id === 'A')!.bio, '<p>Client biography</p>');
    assert.equal(edited.officials.find(o => o.id === 'A')!.photo, '/client-portrait.webp');
    assert.equal(edited.officials.find(o => o.id === 'A')!.termEnd, '2030-12');
    assert.equal(edited.agency.heading, 'Unpublished heading');
    assert.equal(edited.dataReviewedAt, original.dataReviewedAt);
    assert.notEqual(JSON.parse(after.published).agency.heading, 'Unpublished heading');
    assert.deepEqual(JSON.parse(after.baseline!), refresh.after);
    assert.ok(after.revision > after.published_revision);
  } finally { db.close(); }
});

void test('Does not attach an outgoing custom biography to a replacement or vacancy and does not touch other tenants', () => {
  const db = fixture();
  try {
    const before = row(db, 'app_state');
    refreshPreparedRoster(db, 'arpeeville');
    assert.deepEqual(row(db, 'app_state'), before);
    const customized = structuredClone(original);
    const official = customized.officials.find(o => o.id === 'B')!;
    official.bio = 'Agency-authored information about the outgoing person';
    const result = mergePreparedRoster(customized, refresh);
    assert.deepEqual(result.content.officials.find(o => o.id === 'B'), official);
    assert.ok(result.conflicts.includes('official.B.customized-occupant'));
    official.name = 'Agency supplied successor';
    assert.ok(mergePreparedRoster(customized, refresh).conflicts.includes('official.B.identity'));
  } finally { db.close(); }
});

void test('Rolls back both content and archive if an audit write fails', () => {
  const db = fixture();
  try {
    const before = row(db, 'app_state');
    db.exec("CREATE TRIGGER reject_audit BEFORE INSERT ON audit BEGIN SELECT RAISE(ABORT, 'test rejection'); END;");
    assert.throws(() => refreshPreparedRoster(db, 'barstow-college'), /test rejection/);
    assert.deepEqual(row(db, 'app_state'), before);
    assert.equal((db.prepare('SELECT count(*) n FROM app_migrations').get() as { n: number }).n, 0);
    assert.equal(db.prepare("SELECT name FROM sqlite_master WHERE name='prepared_roster_archive'").get(), undefined);
  } finally { db.close(); }
});

void test('Incoming fully districted boards migrate identities and order without leaving outgoing at-large members', () => {
  for (const id of ['montara-water-and-sanitary-district', 'belmont-redwood-shores-school-district']) {
    const change = manifest[id];
    const migrated = mergePreparedRoster(change.before as Content, change);
    assert.deepEqual(migrated.conflicts, []);
    assert.deepEqual(migrated.content, change.after);
    assert.deepEqual(migrated.content.officials.map(o => o.district), ['1', '2', '3', '4', '5']);
    const again = mergePreparedRoster(migrated.content, change);
    assert.equal(again.changed, false);
    assert.deepEqual(again.conflicts, []);
    const renamed = Object.entries(change.identityReplacements)[0] as [string, string];
    const customized = structuredClone(change.before) as Content;
    customized.officials.find(o => o.id === renamed[0])!.bio = 'Custom outgoing biography';
    const preserved = mergePreparedRoster(customized, change);
    assert.ok(preserved.conflicts.includes('official.' + renamed[0] + '.customized-occupant'));
    assert.ok(!preserved.content.officials.some(o => o.id === renamed[1]));
    assert.deepEqual(preserved.content.officials, customized.officials);
    assert.deepEqual(preserved.content.districtElections, customized.districtElections);
    assert.ok(preserved.conflicts.includes('content.representation-preserved'));
    assert.equal(preserved.content.dataReviewedAt, customized.dataReviewedAt);
  }
});

void test('Later portraits reach both older and already-refreshed databases without overwriting client uploads', () => {
  const change = manifest.millbrae;
  const update = change.followups[0];
  for (const alreadyRefreshed of [false, true]) {
    const db = fixture();
    try {
      const raw = JSON.stringify(alreadyRefreshed ? change.after : change.before);
      db.prepare('UPDATE app_state SET draft=?,published=?').run(raw, raw);
      if (alreadyRefreshed) db.prepare('INSERT INTO app_migrations VALUES(?)').run('prepared-rosters-20261207-v1:millbrae:app_state');
      refreshPreparedRoster(db, 'millbrae');
      const expected = Object.assign({}, change.after, ...change.followups.map((step: { after: Partial<Content> }) => step.after));
      assert.deepEqual(JSON.parse(row(db, 'app_state').published), expected);
      const saved = row(db, 'app_state');
      refreshPreparedRoster(db, 'millbrae');
      assert.deepEqual(row(db, 'app_state'), saved);
    } finally { db.close(); }
  }
  const custom = structuredClone(update.before) as Content;
  const incoming = custom.officials.find(o => o.name === 'Albert Yam')!;
  incoming.photo = '/agency-upload.webp';
  const preserved = mergePreparedRoster(custom, update);
  assert.equal(preserved.content.officials.find(o => o.id === incoming.id)!.photo, '/agency-upload.webp');
  assert.ok(preserved.conflicts.includes('official.' + incoming.id + '.photo'));
});

void test('Enabling avatar defaults preserves client content and updates the reset baseline once', () => {
  for (const slug of ['coastside-county-water-district', 'montara-water-and-sanitary-district']) {
    const db = fixture();
    try {
      const seed = JSON.parse(readFileSync(`data/agencies/${slug}/seed.json`, 'utf8')) as Content;
      const before = structuredClone(seed);
      before.agency.showPhotos = false;
      const draft = structuredClone(before);
      draft.officials[0].bio = 'Agency supplied biography';
      draft.officials[0].photo = '/agency-supplied-photo.webp';
      db.prepare('UPDATE client_preview_state SET draft=?,published=?,baseline=?').run(JSON.stringify(draft), JSON.stringify(before), JSON.stringify(before));
      refreshPreparedRoster(db, slug, 'client_preview_state');
      const after = row(db, 'client_preview_state');
      assert.equal(JSON.parse(after.draft).agency.showPhotos, true);
      assert.equal(JSON.parse(after.published).agency.showPhotos, true);
      assert.equal(JSON.parse(after.baseline!).agency.showPhotos, true);
      assert.equal(JSON.parse(after.draft).officials[0].photo, '/agency-supplied-photo.webp');
      assert.equal(JSON.parse(after.draft).officials[0].bio, 'Agency supplied biography');
      assert.notEqual(after.draft, after.published);
      refreshPreparedRoster(db, slug, 'client_preview_state');
      assert.deepEqual(row(db, 'client_preview_state'), after);
    } finally { db.close(); }
  }
});
