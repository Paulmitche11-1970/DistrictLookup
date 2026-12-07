import type { DatabaseSync } from 'node:sqlite';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import type { Content, Official } from './model';

type Refresh = { before: Partial<Content>; after: Partial<Content>; identityReplacements?: Record<string, string>; followups?: Refresh[] };
type Manifest = Record<string, Refresh>;
let manifest: Manifest | undefined;
const version = 'prepared-rosters-20261207-v1';
const canonical = (value: unknown): string => {
  if (Array.isArray(value)) return '[' + value.map(canonical).join(',') + ']';
  if (value && typeof value === 'object')
    return '{' + Object.entries(value).sort(([a], [b]) => a.localeCompare(b)).map(([k, v]) => JSON.stringify(k) + ':' + canonical(v)).join(',') + '}';
  return JSON.stringify(value) ?? 'undefined';
};
const equal = (a: unknown, b: unknown) => canonical(a) === canonical(b);
const sameSeat = (a: Official, b: Official) => a.id === b.id && a.district === b.district && a.name === b.name && a.vacant === b.vacant;

// A three-way refresh: update RP's unchanged defaults, preserve client changes,
// and never copy a draft into the published version. Frozen before/after values
// make the same deployment safe for both old databases and fresh installations.
export function mergePreparedRoster(content: Content, refresh: Refresh) {
  const result = structuredClone(content);
  const conflicts: string[] = [];
  let changed = false;
  const mergeFields = (target: Record<string, unknown>, before: Record<string, unknown>, after: Record<string, unknown>, label: string) => {
    for (const key of new Set([...Object.keys(before), ...Object.keys(after)])) {
      if (equal(before[key], after[key]) || equal(target[key], after[key])) continue;
      if (!equal(target[key], before[key])) { conflicts.push(`${label}.${key}`); continue; }
      if (after[key] === undefined) delete target[key];
      else target[key] = structuredClone(after[key]);
      changed = true;
    }
  };
  for (const before of refresh.before.officials || []) {
    const afterId = refresh.identityReplacements?.[before.id] || before.id;
    const after = refresh.after.officials?.find(o => o.id === afterId);
    if (!after) throw Error('Roster refresh cannot silently remove a seat.');
    if (afterId !== before.id && result.officials.some(o => o.id === afterId)) {
      if (result.officials.some(o => o.id === before.id)) conflicts.push(`official.${before.id}.duplicate-successor`);
      continue;
    }
    const index = result.officials.findIndex(o => o.id === before.id);
    if (index < 0) { conflicts.push(`official.${before.id}.missing`); continue; }
    const current = result.officials[index];
    if (equal(current, after)) continue;
    if (!sameSeat(current, before)) { conflicts.push(`official.${before.id}.identity`); continue; }
    if (before.id !== after.id || before.name !== after.name || before.vacant !== after.vacant) {
      // Do not combine the outgoing person's custom contact details with a new
      // occupant. A changed person is an atomic replacement of known defaults.
      if (!equal(current, before)) { conflicts.push(`official.${before.id}.customized-occupant`); continue; }
      result.officials[index] = structuredClone(after);
      changed = true;
    } else mergeFields(current as unknown as Record<string, unknown>, before as unknown as Record<string, unknown>, after as unknown as Record<string, unknown>, `official.${before.id}`);
  }
  const originalOrder = refresh.before.officials?.map(o => refresh.identityReplacements?.[o.id] || o.id);
  const newOrder = refresh.after.officials?.map(o => o.id);
  if (originalOrder && newOrder && !equal(originalOrder, newOrder) && equal(result.officials.map(o => o.id), originalOrder)) {
    result.officials.sort((a, b) => newOrder.indexOf(a.id) - newOrder.indexOf(b.id));
    changed = true;
  }
  const before = { ...refresh.before } as Record<string, unknown>;
  const after = { ...refresh.after } as Record<string, unknown>;
  delete before.officials; delete after.officials;
  delete before.agency; delete after.agency;
  delete before.dataReviewedAt; delete after.dataReviewedAt;
  mergeFields(result as unknown as Record<string, unknown>, before, after, 'content');
  if (refresh.before.agency && refresh.after.agency)
    mergeFields(result.agency as unknown as Record<string, unknown>, refresh.before.agency as unknown as Record<string, unknown>, refresh.after.agency as unknown as Record<string, unknown>, 'agency');
  // District transitions and their occupants must move together. A customized
  // outgoing member can block a replacement; retaining that member while
  // switching the seat to district elections would leave an invalid board.
  const seats = (officials: Official[] | undefined) => officials?.map(o => ({ id: o.id, district: o.district, vacant: !!o.vacant })).sort((a, b) => a.id.localeCompare(b.id));
  const changesRepresentation = !equal(refresh.before.districtElections, refresh.after.districtElections)
    || !equal(seats(refresh.before.officials), seats(refresh.after.officials));
  if (changesRepresentation && conflicts.length && (
    !equal(seats(result.officials), seats(refresh.after.officials))
    || !equal(result.districtElections, refresh.after.districtElections)
  )) {
    result.officials = structuredClone(content.officials);
    result.districtElections = structuredClone(content.districtElections);
    conflicts.push('content.representation-preserved');
  }
  // A preserved client conflict must not acquire a newer verification date.
  if (!conflicts.length)
    mergeFields(result as unknown as Record<string, unknown>, { dataReviewedAt: refresh.before.dataReviewedAt }, { dataReviewedAt: refresh.after.dataReviewedAt }, 'content');
  changed = !equal(content, result);
  return { content: result, changed, conflicts };
}

export function refreshPreparedRoster(db: DatabaseSync, agencyId: string, table: 'app_state' | 'client_preview_state' = 'app_state') {
  manifest ||= JSON.parse(readFileSync(path.join(process.cwd(), 'data/prepared-roster-refresh-20261207.json'), 'utf8')) as Manifest;
  const refresh = manifest[agencyId];
  if (!refresh) return;
  // Keep deployed refreshes immutable. Later portrait/contact improvements run
  // after the original refresh for both existing and never-upgraded databases.
  for (const [index, step] of [refresh, ...(refresh.followups || [])].entries())
    applyPreparedRoster(db, step, `${version}:${agencyId}:${table}${index ? ':followup-' + index : ''}`, table);
}

function applyPreparedRoster(db: DatabaseSync, refresh: Refresh, marker: string, table: 'app_state' | 'client_preview_state') {
  if (db.prepare('SELECT id FROM app_migrations WHERE id=?').get(marker)) return;
  if (!db.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name=?").get(table)) return;
  db.exec('BEGIN IMMEDIATE');
  try {
    if (db.prepare('SELECT id FROM app_migrations WHERE id=?').get(marker)) { db.exec('COMMIT'); return; }
    const row = db.prepare(`SELECT * FROM ${table} WHERE id=1`).get() as { draft: string; published: string; baseline?: string; revision: number; published_revision: number; published_at: string } | undefined;
    if (!row) { db.exec('COMMIT'); return; }
    const apply = (raw: string) => { const m = mergePreparedRoster(JSON.parse(raw) as Content, refresh); return { ...m, raw: m.changed ? JSON.stringify(m.content) : raw }; };
    const draft = apply(row.draft), published = apply(row.published), baseline = row.baseline === undefined ? undefined : apply(row.baseline);
    const now = new Date().toISOString();
    if (draft.changed || published.changed || baseline?.changed) {
      db.exec('CREATE TABLE IF NOT EXISTS prepared_roster_archive (migration TEXT PRIMARY KEY, previous_state TEXT NOT NULL, created_at TEXT NOT NULL)');
      db.prepare('INSERT INTO prepared_roster_archive VALUES(?,?,?)').run(marker, JSON.stringify(row), now);
      const pubRevision = published.changed ? Math.max(row.revision, row.published_revision) + 1 : row.published_revision;
      const revision = draft.raw === published.raw ? Math.max(row.revision + 1, pubRevision) : Math.max(row.revision, pubRevision) + 1;
      const values = [draft.raw, published.raw, revision, pubRevision, published.changed ? now : row.published_at];
      if (baseline) values.push(baseline.raw);
      db.prepare(`UPDATE ${table} SET draft=?,published=?,revision=?,published_revision=?,published_at=?${baseline ? ',baseline=?' : ''} WHERE id=1`).run(...values);
    }
    const conflicts = { draft: draft.conflicts, published: published.conflicts, baseline: baseline?.conflicts || [] };
    db.prepare(`INSERT INTO ${table === 'app_state' ? 'audit' : 'client_preview_audit'}(actor,action,detail,created_at) VALUES(?,?,?,?)`).run('system', 'Prepared roster refreshed', JSON.stringify({ migration: marker, changed: { draft: draft.changed, published: published.changed, baseline: baseline?.changed || false }, preservedClientChanges: conflicts }), now);
    db.prepare('INSERT INTO app_migrations(id) VALUES(?)').run(marker);
    db.exec('COMMIT');
  } catch (error) { db.exec('ROLLBACK'); throw error; }
}
