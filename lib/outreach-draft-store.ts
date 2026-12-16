import { DatabaseSync } from 'node:sqlite';
import { mkdirSync } from 'node:fs';
import path from 'node:path';
import {
  defaultOutreachDraft,
  outreachDraftInput,
  outreachDraftIssues,
  type OutreachDraft,
  type OutreachDraftSeed,
} from './outreach-draft-model';
export class OutreachDraftError extends Error {
  constructor(
    public status: number,
    message: string,
  ) {
    super(message);
  }
}
export function createOutreachDraftStore(
  dir: string,
  initialSeeds: OutreachDraftSeed[] = [],
) {
  mkdirSync(dir, { recursive: true });
  const db = new DatabaseSync(path.join(dir, 'outreach-drafts.sqlite'));
  db.exec(`PRAGMA journal_mode=WAL; PRAGMA busy_timeout=5000;
    CREATE TABLE IF NOT EXISTS email_drafts (id TEXT PRIMARY KEY, version INTEGER NOT NULL, payload TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS email_draft_history (id INTEGER PRIMARY KEY, agency TEXT NOT NULL, action TEXT NOT NULL, changedAt TEXT NOT NULL, previousPayload TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS email_draft_seeds (id TEXT PRIMARY KEY, position INTEGER NOT NULL, payload TEXT NOT NULL);
  `);
  function seeds() {
    return (
      db
        .prepare('SELECT payload FROM email_draft_seeds ORDER BY position,id')
        .all() as { payload: string }[]
    ).map((row) => JSON.parse(row.payload) as OutreachDraftSeed);
  }
  function importSeeds(input: OutreachDraftSeed[]) {
    if (new Set(input.map((s) => s.id)).size !== input.length)
      throw new OutreachDraftError(400, 'Import contains duplicate agencies.');
    db.exec('BEGIN IMMEDIATE');
    try {
      let inserted = 0,
        position = Number(
          (
            db
              .prepare(
                'SELECT COALESCE(MAX(position),0) AS position FROM email_draft_seeds',
              )
              .get() as { position: number }
          ).position,
        );
      for (const seed of input) {
        const existing = db
          .prepare('SELECT payload FROM email_draft_seeds WHERE id=?')
          .get(seed.id) as { payload: string } | undefined;
        if (existing) {
          if (existing.payload !== JSON.stringify(seed))
            throw new OutreachDraftError(
              409,
              `${seed.id} already has an original draft. Use the editor to change it; imports never replace existing drafts.`,
            );
          continue;
        }
        const draft = defaultOutreachDraft(seed);
        db.prepare(
          'INSERT INTO email_draft_seeds(id,position,payload) VALUES(?,?,?)',
        ).run(seed.id, ++position, JSON.stringify(seed));
        db.prepare(
          'INSERT OR IGNORE INTO email_drafts(id,version,payload) VALUES(?,1,?)',
        ).run(seed.id, JSON.stringify(draft));
        inserted++;
      }
      db.exec('COMMIT');
      return inserted;
    } catch (error) {
      db.exec('ROLLBACK');
      throw error;
    }
  }
  if (initialSeeds.length) importSeeds(initialSeeds);
  function get(id: string) {
    const row = db
      .prepare('SELECT payload FROM email_drafts WHERE id=?')
      .get(id) as { payload: string } | undefined;
    if (!row || !seeds().some((s) => s.id === id))
      throw new OutreachDraftError(404, 'Draft not found.');
    return JSON.parse(row.payload) as OutreachDraft;
  }
  function list() {
    return seeds().map((s) => get(s.id));
  }
  function save(id: string, version: number, input: unknown, reset = false) {
    db.exec('BEGIN IMMEDIATE');
    try {
      const old = get(id),
        seed = seeds().find((s) => s.id === id)!;
      if (old.version !== version)
        throw new OutreachDraftError(
          409,
          'This draft changed in another window. Reload it before saving. Your text is still here to copy.',
        );
      const next = outreachDraftInput.parse(
        reset ? defaultOutreachDraft(seed) : input,
      );
      const changed =
        old.to !== next.to ||
        old.subject !== next.subject ||
        old.body !== next.body ||
        JSON.stringify(old.cc) !== JSON.stringify(next.cc);
      // A changed email must be saved as a draft, then explicitly reviewed again.
      if (!reset && changed && next.status === 'ready')
        throw new OutreachDraftError(
          400,
          'Save your changes, then mark the updated message ready.',
        );
      if (next.status === 'ready') {
        const issues = outreachDraftIssues(next, seed, list());
        if (issues.length) throw new OutreachDraftError(400, issues.join(' '));
      }
      // Do not let a later draft edit silently introduce a duplicate into a ready email.
      const recipients = new Set(
        [next.to, ...next.cc]
          .filter((e) => e.toLowerCase() !== 'info@redistrictingpartners.com')
          .map((e) => e.toLowerCase()),
      );
      if (
        list().some(
          (o) =>
            o.id !== id &&
            o.status === 'ready' &&
            [o.to, ...o.cc].some((e) => recipients.has(e.toLowerCase())),
        )
      )
        throw new OutreachDraftError(
          400,
          'This recipient is already in another ready email. Remove the duplicate recipient or return that email to draft first.',
        );
      const now = new Date().toISOString();
      const result: OutreachDraft = {
        id,
        ...next,
        version: old.version + 1,
        updatedAt: now,
        reviewedAt: next.status === 'ready' ? old.reviewedAt || now : null,
      };
      db.prepare(
        'INSERT INTO email_draft_history(agency,action,changedAt,previousPayload) VALUES(?,?,?,?)',
      ).run(
        id,
        reset ? 'reset' : next.status === 'ready' ? 'reviewed' : 'saved',
        now,
        JSON.stringify(old),
      );
      db.prepare('UPDATE email_drafts SET version=?,payload=? WHERE id=?').run(
        result.version,
        JSON.stringify(result),
        id,
      );
      db.exec('COMMIT');
      return result;
    } catch (error) {
      db.exec('ROLLBACK');
      throw error;
    }
  }
  return { get, list, save, seeds, importSeeds, close: () => db.close() };
}
