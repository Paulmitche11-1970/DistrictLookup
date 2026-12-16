import { DatabaseSync } from 'node:sqlite';
import { mkdirSync } from 'node:fs';
import path from 'node:path';
import {
  defaultOutreachDraft,
  outreachDraftInput,
  outreachDraftIssues,
  parseOutreachRecipient,
  excludedOutreachRecipient,
  type OutreachContact,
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
    CREATE TABLE IF NOT EXISTS agency_contacts (agency TEXT NOT NULL, email TEXT NOT NULL, payload TEXT NOT NULL, PRIMARY KEY(agency,email));
    CREATE TABLE IF NOT EXISTS email_seed_history (id INTEGER PRIMARY KEY, agency TEXT NOT NULL, action TEXT NOT NULL, changedAt TEXT NOT NULL, previousPayload TEXT NOT NULL);
  `);
  function seeds() {
    return (
      db
        .prepare('SELECT payload FROM email_draft_seeds ORDER BY position,id')
        .all() as { payload: string }[]
    ).map((row) => JSON.parse(row.payload) as OutreachDraftSeed);
  }
  function importSeeds(input: OutreachDraftSeed[]) {
    input = input.map((s) => {
      if (excludedOutreachRecipient(s.to))
        throw new OutreachDraftError(
          400,
          'Choose a primary contact outside the excluded email domain.',
        );
      return {
        ...s,
        cc: s.cc.filter((e) => !excludedOutreachRecipient(e)),
        ccCandidates: s.ccCandidates.filter(
          (c) => !excludedOutreachRecipient(c.email),
        ),
      };
    });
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
  // Remove excluded contacts from existing suggestions and original/reset copies.
  db.exec('BEGIN IMMEDIATE');
  try {
    db.prepare(
      "DELETE FROM agency_contacts WHERE lower(email) LIKE '%@demographers.com'",
    ).run();
    for (const seed of seeds()) {
      const cleaned = {
        ...seed,
        cc: seed.cc.filter((e) => !excludedOutreachRecipient(e)),
        ccCandidates: seed.ccCandidates.filter(
          (c) => !excludedOutreachRecipient(c.email),
        ),
      };
      if (excludedOutreachRecipient(cleaned.to)) cleaned.to = '';
      if (excludedOutreachRecipient(cleaned.contact.email))
        cleaned.contact = {
          name: 'Choose a primary contact',
          title: 'Primary recipient needed',
          email: '',
          source: '',
        };
      if (JSON.stringify(seed) !== JSON.stringify(cleaned))
        db.prepare('UPDATE email_draft_seeds SET payload=? WHERE id=?').run(
          JSON.stringify(cleaned),
          seed.id,
        );
      const old = get(seed.id);
      if (!old.sentAt && [old.to, ...old.cc].some(excludedOutreachRecipient)) {
        const changed = {
          ...old,
          to: excludedOutreachRecipient(old.to) ? '' : old.to,
          cc: old.cc.filter((e) => !excludedOutreachRecipient(e)),
          status: 'draft' as const,
          reviewedAt: null,
          version: old.version + 1,
          updatedAt: new Date().toISOString(),
        };
        db.prepare(
          'INSERT INTO email_draft_history(agency,action,changedAt,previousPayload) VALUES(?,?,?,?)',
        ).run(
          seed.id,
          'excluded-domain-removed',
          changed.updatedAt,
          JSON.stringify(old),
        );
        db.prepare(
          'UPDATE email_drafts SET version=?,payload=? WHERE id=?',
        ).run(changed.version, JSON.stringify(changed), seed.id);
      }
    }
    db.exec('COMMIT');
  } catch (e) {
    db.exec('ROLLBACK');
    throw e;
  }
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
  function contacts(id: string) {
    const seed = seeds().find((s) => s.id === id);
    if (!seed) throw new OutreachDraftError(404, 'Agency not found.');
    const found = new Map(
      [seed.contact, ...seed.ccCandidates].map((c) => [
        c.email.toLowerCase(),
        c,
      ]),
    );
    const rows = db
      .prepare(
        'SELECT payload FROM agency_contacts WHERE agency=? ORDER BY email',
      )
      .all(id) as { payload: string }[];
    for (const row of rows) {
      const c = JSON.parse(row.payload) as OutreachContact;
      found.set(c.email.toLowerCase(), c);
    }
    return [...found.values()].filter(
      (c) =>
        !!c.email &&
        !excludedOutreachRecipient(c.email) &&
        c.email.toLowerCase() !== 'info@redistrictingpartners.com',
    );
  }
  function addContacts(id: string, entries: OutreachContact[]) {
    get(id);
    const insert = db.prepare(
      'INSERT INTO agency_contacts(agency,email,payload) VALUES(?,?,?) ON CONFLICT(agency,email) DO UPDATE SET payload=excluded.payload',
    );
    for (const c of entries.filter((c) => !excludedOutreachRecipient(c.email)))
      insert.run(id, c.email.toLowerCase(), JSON.stringify(c));
  }
  function viewSeeds() {
    return seeds().map((seed) => {
      const current = get(seed.id),
        all = contacts(seed.id),
        primary = all.find(
          (c) => c.email.toLowerCase() === current.to.toLowerCase(),
        );
      return {
        ...seed,
        contact: primary || {
          ...seed.contact,
          name: current.to,
          title: 'Selected recipient',
          email: current.to,
          source: '',
        },
        ccCandidates: all.filter(
          (c) => c.email.toLowerCase() !== current.to.toLowerCase(),
        ),
      };
    });
  }
  function save(id: string, version: number, input: unknown, reset = false) {
    db.exec('BEGIN IMMEDIATE');
    try {
      const old = get(id),
        seed = seeds().find((s) => s.id === id)!;
      if (old.sentAt)
        throw new OutreachDraftError(
          409,
          'This email has already been sent. Its sent record is preserved.',
        );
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
        const issues = outreachDraftIssues(
          next,
          { ...seed, ccCandidates: contacts(id) },
          list(),
        );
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
      // Keep manually added recipients as reusable, private agency contacts.
      if (!reset) {
        const raw = input as { to: string; cc: string[] };
        for (const value of [raw.to, ...raw.cc]) {
          if (!value.trim()) continue;
          const parsed = parseOutreachRecipient(value);
          if (parsed.email.toLowerCase() === 'info@redistrictingpartners.com')
            continue;
          const known = contacts(id).find(
            (c) => c.email.toLowerCase() === parsed.email.toLowerCase(),
          );
          if (!known || (parsed.name && parsed.name !== known.name))
            addContacts(id, [
              {
                name: parsed.name || known?.name || parsed.email,
                title: known?.title || 'Added by staff',
                email: parsed.email,
                source: known?.source || '',
                note: known?.note || 'Added in the email editor.',
                ...known,
                ...(parsed.name ? { name: parsed.name } : {}),
              },
            ]);
        }
      }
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
  function markSent(
    id: string,
    version: number,
    receipt: { sentAt: string; outlookMessageId: string; outlookUrl: string },
  ) {
    db.exec('BEGIN IMMEDIATE');
    try {
      const old = get(id);
      if (old.sentAt) {
        if (old.outlookMessageId !== receipt.outlookMessageId)
          throw new OutreachDraftError(
            409,
            'A different send is already recorded for this email.',
          );
        db.exec('COMMIT');
        return old;
      }
      if (old.version !== version || old.status !== 'ready')
        throw new OutreachDraftError(
          409,
          'The reviewed draft changed. Match the sent copy before recording it.',
        );
      const next = { ...old, ...receipt, version: old.version + 1 };
      db.prepare(
        'INSERT INTO email_draft_history(agency,action,changedAt,previousPayload) VALUES(?,?,?,?)',
      ).run(id, 'sent', new Date().toISOString(), JSON.stringify(old));
      db.prepare('UPDATE email_drafts SET version=?,payload=? WHERE id=?').run(
        next.version,
        JSON.stringify(next),
        id,
      );
      db.exec('COMMIT');
      return next;
    } catch (e) {
      db.exec('ROLLBACK');
      throw e;
    }
  }
  function completePreview(
    id: string,
    version: number,
    input: {
      previewLink: string;
      password: string;
      body: string;
      defaultBody: string;
    },
  ) {
    db.exec('BEGIN IMMEDIATE');
    try {
      const old = get(id),
        seed = seeds().find((s) => s.id === id)!;
      if (old.version !== version || old.sentAt || !seed.holdReason)
        throw new OutreachDraftError(
          409,
          'The held draft changed. Reload it before completing its preview.',
        );
      const updatedSeed = {
        ...seed,
        previewLink: input.previewLink,
        password: input.password,
        body: input.defaultBody,
      };
      delete updatedSeed.holdReason;
      const parsed = outreachDraftInput.parse({
        ...old,
        body: input.body,
        status: 'draft',
      });
      const issues = outreachDraftIssues(
        parsed,
        { ...updatedSeed, ccCandidates: contacts(id) },
        [],
      );
      if (issues.length) throw new OutreachDraftError(400, issues.join(' '));
      const now = new Date().toISOString();
      const next = {
        ...old,
        ...parsed,
        version: old.version + 1,
        updatedAt: now,
        reviewedAt: null,
      };
      db.prepare(
        'INSERT INTO email_seed_history(agency,action,changedAt,previousPayload) VALUES(?,?,?,?)',
      ).run(id, 'preview-completed', now, JSON.stringify(seed));
      db.prepare(
        'INSERT INTO email_draft_history(agency,action,changedAt,previousPayload) VALUES(?,?,?,?)',
      ).run(id, 'preview-completed', now, JSON.stringify(old));
      db.prepare('UPDATE email_draft_seeds SET payload=? WHERE id=?').run(
        JSON.stringify(updatedSeed),
        id,
      );
      db.prepare('UPDATE email_drafts SET version=?,payload=? WHERE id=?').run(
        next.version,
        JSON.stringify(next),
        id,
      );
      db.exec('COMMIT');
      return next;
    } catch (e) {
      db.exec('ROLLBACK');
      throw e;
    }
  }
  return {
    get,
    list,
    save,
    seeds,
    viewSeeds,
    contacts,
    addContacts,
    importSeeds,
    markSent,
    completePreview,
    close: () => db.close(),
  };
}
