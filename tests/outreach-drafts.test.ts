import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync } from 'node:fs';
import path from 'node:path';
import { createOutreachDraftStore } from '../lib/outreach-draft-store';
import { DatabaseSync } from 'node:sqlite';
import {
  defaultOutreachDraft,
  outreachDraftInput,
  outreachDraftIssues,
  outreachEml,
  outreachSeedInput,
  splitOutreachRecipients,
  promoteOutreachContact,
  REQUIRED_OUTREACH_CC,
  outreachGreetingIssue,
  updateOutreachGreeting,
  type OutreachDraftSeed,
} from '../lib/outreach-draft-model';
function seed(id = 'sample'): OutreachDraftSeed {
  return {
    id,
    agency: id,
    category: 'Cities',
    contact: {
      name: 'City Clerk',
      title: 'Clerk',
      email: id + '@city.example',
      source: 'https://city.example/staff',
    },
    contactRecheckNote: '',
    previewLink: 'https://wheresmydistrict.com/preview/' + id,
    password: id + 'Preview',
    reviewNotes: [],
    priorClient: true,
    preparedAt: '2026-12-16',
    ccCandidates: [],
    to: id + '@city.example',
    cc: [],
    subject: 'A district lookup for Río Hondo',
    body: `Hello,\nPlease review https://wheresmydistrict.com/preview/${id}\nPassword: ${id}Preview\nThank you,\nPaul`,
  };
}
void test('Greeting checks follow the current primary and preserve personal copy', () => {
  const text =
    'Hi Allena,\n\nA personal opening Paul edited.\nThank you,\nPaul';
  assert.match(
    outreachGreetingIssue(text, 'Neetu Balram'),
    /primary contact is Neetu Balram/,
  );
  assert.equal(outreachGreetingIssue(text, 'Allena Baker'), '');
  assert.equal(outreachGreetingIssue('Hi Don,\nA note.', 'Donald Rocha'), '');
  assert.equal(outreachGreetingIssue('Hi Renee,\nA note.', 'Renée Baker'), '');
  assert.equal(outreachGreetingIssue('Hello,\nA note.', 'Neetu Balram'), '');
  assert.equal(
    updateOutreachGreeting(text, 'Neetu Balram'),
    text.replace('Hi Allena,', 'Hi Neetu,'),
  );
  const s = seed();
  s.contact.name = 'Allena Baker';
  s.body = text + '\n' + s.previewLink + '\n' + s.password;
  const dir = mkdtempSync(path.join(process.cwd(), '.test-build/drafts-'));
  const store = createOutreachDraftStore(dir, [s]);
  store.addContacts(s.id, [
    {
      name: 'Neetu Balram',
      email: 'neetu@city.example',
      title: 'Communications',
      source: '',
    },
  ]);
  let d = store.get(s.id);
  d = store.save(d.id, d.version, { ...d, to: 'neetu@city.example' });
  assert.throws(
    () => store.save(d.id, d.version, { ...d, status: 'ready' }),
    /greeting/,
  );
  d = store.save(d.id, d.version, {
    ...d,
    body: updateOutreachGreeting(d.body, 'Neetu Balram'),
  });
  assert.equal(
    store.save(d.id, d.version, { ...d, status: 'ready' }).status,
    'ready',
  );
  store.close();
});
void test('Excluded domains are removed from existing suggestions and reset copies and cannot return', () => {
  const dir = mkdtempSync(path.join(process.cwd(), '.test-build/drafts-'));
  let store = createOutreachDraftStore(dir, [seed()]);
  store.close();
  const db = new DatabaseSync(path.join(dir, 'outreach-drafts.sqlite'));
  const old = seed();
  const excluded = {
    name: 'Former competitor',
    email: 'old@DEMOGRAPHERS.COM',
    title: 'Consultant',
    source: 'https://city.example',
  };
  old.cc = [excluded.email];
  old.ccCandidates = [excluded];
  db.prepare('UPDATE email_draft_seeds SET payload=?').run(JSON.stringify(old));
  const d = defaultOutreachDraft(seed());
  d.cc.push(excluded.email);
  db.prepare('UPDATE email_drafts SET payload=?').run(JSON.stringify(d));
  db.prepare('INSERT INTO agency_contacts VALUES(?,?,?)').run(
    old.id,
    excluded.email.toLowerCase(),
    JSON.stringify(excluded),
  );
  db.close();
  store = createOutreachDraftStore(dir);
  assert.equal(store.contacts(old.id).length, 1);
  assert.ok(
    !store
      .get(old.id)
      .cc.some((x) => x.toLowerCase().endsWith('@demographers.com')),
  );
  assert.equal(store.get(old.id).version, 2);
  const reset = store.save(old.id, 2, {}, true);
  assert.equal(reset.cc.length, 1);
  assert.throws(
    () => store.save(old.id, reset.version, { ...reset, cc: [excluded.email] }),
    /excluded/,
  );
  store.addContacts(old.id, [excluded]);
  assert.equal(store.contacts(old.id).length, 1);
  store.close();
});
void test('Confirmed sent records are idempotent, immutable and survive reload', () => {
  const dir = mkdtempSync(path.join(process.cwd(), '.test-build/drafts-'));
  let store = createOutreachDraftStore(dir, [seed()]);
  let d = store.get('sample');
  assert.throws(
    () =>
      store.markSent(d.id, d.version, {
        sentAt: '2026-12-16T21:00:00Z',
        outlookMessageId: 'test-id',
        outlookUrl: 'https://outlook.office.com/mail/id/test-id',
      }),
    /reviewed draft changed/,
  );
  d = store.save(d.id, d.version, { ...d, status: 'ready' });
  const receipt = {
    sentAt: '2026-12-16T21:00:00Z',
    outlookMessageId: 'test-id',
    outlookUrl: 'https://outlook.office.com/mail/id/test-id',
  };
  const sent = store.markSent(d.id, d.version, receipt);
  assert.deepEqual(store.markSent(d.id, d.version, receipt), sent);
  assert.throws(
    () => store.save(sent.id, sent.version, { ...sent, status: 'draft' }),
    /already been sent/,
  );
  assert.throws(
    () => store.save(sent.id, sent.version, {}, true),
    /already been sent/,
  );
  store.close();
  store = createOutreachDraftStore(dir);
  assert.deepEqual(store.get(sent.id), sent);
  store.close();
});
void test('Completing a held preview preserves edited recipients and requires fresh review', () => {
  const s = seed();
  s.holdReason = 'Awaiting lookup';
  s.previewLink = '';
  s.password = '';
  const dir = mkdtempSync(path.join(process.cwd(), '.test-build/drafts-'));
  const store = createOutreachDraftStore(dir, [s]);
  let d = store.get(s.id);
  d = store.save(d.id, d.version, {
    ...d,
    to: 'new@city.example',
    cc: ['colleague@city.example'],
    subject: 'Paul’s subject',
  });
  const body = seed().body + '\nPaul’s personal opening.';
  assert.throws(
    () =>
      store.completePreview(d.id, 1, {
        previewLink: seed().previewLink,
        password: seed().password,
        body,
        defaultBody: seed().body,
      }),
    /changed/,
  );
  const completed = store.completePreview(d.id, d.version, {
    previewLink: seed().previewLink,
    password: seed().password,
    body,
    defaultBody: seed().body,
  });
  assert.equal(completed.to, d.to);
  assert.deepEqual(completed.cc, d.cc);
  assert.equal(completed.subject, d.subject);
  assert.equal(completed.status, 'draft');
  assert.equal(store.seeds()[0].holdReason, undefined);
  assert.equal(completed.body, body);
  store.close();
});
void test('Promoting a CC preserves the edited message, swaps recipients, and persists the selected contact', () => {
  const dir = mkdtempSync(path.join(process.cwd(), '.test-build/drafts-'));
  let store = createOutreachDraftStore(dir, [seed()]);
  store.addContacts('sample', [
    {
      name: 'Prior Contact',
      title: 'Coordinator',
      email: 'prior@city.example',
      source: '',
    },
  ]);
  let d = store.get('sample');
  const body = d.body + '\nA personal note Paul wrote.';
  const next = promoteOutreachContact(
    {
      ...d,
      body,
      subject: 'Paul’s edited subject',
      status: 'ready',
      cc: [
        REQUIRED_OUTREACH_CC,
        'Prior Contact <PRIOR@city.example>',
        'other@city.example',
        d.to.toUpperCase(),
      ],
    },
    'prior@city.example',
    store.list(),
  );
  assert.equal(next.to, 'prior@city.example');
  assert.deepEqual(next.cc, [
    REQUIRED_OUTREACH_CC,
    'other@city.example',
    d.to.toUpperCase(),
  ]);
  assert.equal(next.body, body);
  assert.equal(next.subject, 'Paul’s edited subject');
  assert.equal(next.status, 'draft');
  d = store.save(d.id, d.version, next);
  assert.equal(store.viewSeeds()[0].contact.name, 'Prior Contact');
  assert.ok(
    store.viewSeeds()[0].ccCandidates.some((c) => c.email === seed().to),
  );
  store.close();
  store = createOutreachDraftStore(dir);
  assert.deepEqual(store.get('sample'), d);
  assert.equal(store.seeds()[0].to, seed().to, 'Restore original stays intact');
  assert.throws(() => store.save(d.id, 1, next), /another window/);
  store.close();
});
void test('Primary promotion supports suggestions, blocks cross-agency duplicates and never promotes the RP CC', () => {
  const d = defaultOutreachDraft(seed());
  const other = defaultOutreachDraft(seed('second'));
  assert.throws(
    () => promoteOutreachContact(d, other.to.toUpperCase(), [d, other]),
    /another agency/,
  );
  assert.throws(
    () => promoteOutreachContact(d, REQUIRED_OUTREACH_CC, []),
    /RP info/,
  );
  assert.throws(() => promoteOutreachContact(d, 'not an email', []));
  assert.deepEqual(promoteOutreachContact(d, d.to, []).cc, d.cc);
  const next = promoteOutreachContact(d, 'suggestion@city.example', []);
  assert.deepEqual(next.cc, [REQUIRED_OUTREACH_CC, d.to]);
  assert.equal(next.to, 'suggestion@city.example');
});
void test('Draft exports always include RP info CC and reject mail header injection', () => {
  const d = defaultOutreachDraft(seed());
  assert.deepEqual(d.cc, [REQUIRED_OUTREACH_CC]);
  assert.throws(() =>
    outreachDraftInput.parse({
      ...d,
      to: 'a@city.example\r\nBcc: b@city.example',
    }),
  );
  assert.throws(() =>
    outreachDraftInput.parse({ ...d, subject: 'Hi\r\nBcc: b@city.example' }),
  );
  assert.throws(() => outreachDraftInput.parse({ ...d, cc: ['bad address'] }));
  const eml = outreachEml(d);
  assert.match(eml, /X-Unsent: 1/);
  assert.match(eml, /Cc: info@redistrictingpartners.com/);
  assert.equal(
    Buffer.from(
      eml.split('\r\n\r\n')[1].replace(/\s/g, ''),
      'base64',
    ).toString(),
    d.body.replace(/\n/g, '\r\n'),
  );
  const encoded = eml.match(/Subject: =\?UTF-8\?B\?([^?]+)\?=/)![1];
  assert.equal(Buffer.from(encoded, 'base64').toString(), d.subject);
});
void test('Readiness requires correct preview, password, and unique recipients except shared RP CC', () => {
  const a = defaultOutreachDraft(seed()),
    b = defaultOutreachDraft(seed('second'));
  assert.deepEqual(outreachDraftIssues(a, seed(), [a, b]), []);
  assert.match(
    outreachDraftIssues(
      { ...a, body: a.body.replace('/preview/sample', '/preview/second') },
      seed(),
      [a, b],
    ).join(),
    /preview link/,
  );
  assert.match(
    outreachDraftIssues(
      { ...a, body: a.body.replace('samplePreview', 'wrong') },
      seed(),
      [a, b],
    ).join(),
    /password/,
  );
  assert.match(
    outreachDraftIssues({ ...a, cc: [b.to, REQUIRED_OUTREACH_CC] }, seed(), [
      a,
      b,
    ]).join(),
    /already selected/,
  );
});
void test('Saved edits survive restart; ready messages require review again; conflicts preserve both versions', () => {
  const dir = mkdtempSync(path.join(process.cwd(), '.test-build/drafts-'));
  let store = createOutreachDraftStore(dir, [seed(), seed('second')]);
  let d = store.get('sample');
  assert.equal(d.status, 'draft');
  d = store.save(d.id, d.version, { ...d, status: 'ready' });
  assert.ok(d.reviewedAt);
  assert.throws(
    () =>
      store.save(d.id, 1, { ...d, subject: 'Stale update', status: 'draft' }),
    /another window/,
  );
  assert.throws(
    () =>
      store.save(d.id, d.version, {
        ...d,
        subject: 'Changed message',
        status: 'ready',
      }),
    /Save your changes/,
  );
  const b = store.get('second');
  assert.throws(
    () => store.save(b.id, b.version, { ...b, cc: [d.to] }),
    /already in another ready email/,
  );
  d = store.save(d.id, d.version, {
    ...d,
    subject: 'Changed message',
    cc: [],
    status: 'draft',
  });
  assert.equal(d.reviewedAt, null);
  assert.deepEqual(d.cc, [REQUIRED_OUTREACH_CC]);
  store.close();
  store = createOutreachDraftStore(dir, [seed(), seed('second')]);
  assert.equal(store.get('sample').subject, 'Changed message');
  d = store.save(d.id, d.version, undefined, true);
  assert.equal(d.subject, seed().subject);
  assert.equal(d.status, 'draft');
  store.close();
});
void test('Private imports persist across restarts and never replace drafts or their originals', () => {
  const dir = mkdtempSync(path.join(process.cwd(), '.test-build/drafts-'));
  let store = createOutreachDraftStore(dir);
  assert.equal(store.importSeeds([seed()]), 1);
  assert.equal(store.importSeeds([seed()]), 0);
  let d = store.get('sample');
  d = store.save(d.id, d.version, { ...d, subject: 'Private edited subject' });
  assert.throws(
    () =>
      store.importSeeds([
        seed('second'),
        { ...seed(), subject: 'Replacement' },
      ]),
    /already has an original/,
  );
  assert.equal(store.seeds().length, 1);
  store.close();
  store = createOutreachDraftStore(dir);
  assert.equal(store.get('sample').subject, 'Private edited subject');
  assert.equal(store.seeds()[0].subject, seed().subject);
  store.close();
});
void test('Incomplete previews can be kept privately but never marked ready', () => {
  const held = {
    ...seed('held'),
    previewLink: '',
    password: '',
    holdReason: 'Boundary and roster checks pending.',
  };
  assert.ok(outreachSeedInput.safeParse(held).success);
  assert.equal(
    outreachSeedInput.safeParse({ ...held, holdReason: undefined }).success,
    false,
  );
  const dir = mkdtempSync(path.join(process.cwd(), '.test-build/drafts-'));
  const store = createOutreachDraftStore(dir, [held]);
  let d = store.get('held');
  d = store.save(d.id, d.version, { ...d, subject: 'Priority follow-up' });
  assert.throws(
    () => store.save(d.id, d.version, { ...d, status: 'ready' }),
    /Preview not ready/,
  );
  assert.equal(store.get('held').status, 'draft');
  store.close();
});
void test('Named recipients persist as agency contacts without changing other drafts or preselecting imports', () => {
  const dir = mkdtempSync(path.join(process.cwd(), '.test-build/drafts-'));
  let store = createOutreachDraftStore(dir, [seed(), seed('second')]);
  const before = store.get('sample');
  store.addContacts('sample', [
    {
      name: 'Historical Staff',
      email: 'history@city.example',
      title: 'Historical contact',
      source: '',
      note: 'Past correspondence',
    },
  ]);
  assert.deepEqual(store.get('sample'), before);
  const cc = splitOutreachRecipients(
    '"Assistant, Jane" <jane@city.example>; Sam Smith <sam@city.example>',
  );
  assert.equal(cc.length, 2);
  let d = store.save(before.id, before.version, {
    ...before,
    to: 'Pat Primary <pat@city.example>',
    cc,
  });
  assert.deepEqual(d.cc, [
    REQUIRED_OUTREACH_CC,
    'jane@city.example',
    'sam@city.example',
  ]);
  assert.equal(store.viewSeeds()[0].contact.name, 'Pat Primary');
  assert.equal(
    store.contacts('sample').find((c) => c.email === 'jane@city.example')?.name,
    'Assistant, Jane',
  );
  assert.ok(
    !store.contacts('second').some((c) => c.email === 'jane@city.example'),
  );
  const names = store.contacts('sample');
  assert.throws(
    () => store.save(d.id, 1, { ...d, cc: ['Wrong <wrong@city.example>'] }),
    /another window/,
  );
  assert.deepEqual(store.contacts('sample'), names);
  d = store.save(d.id, d.version, { ...d, cc: [] });
  store.close();
  store = createOutreachDraftStore(dir);
  assert.ok(
    store.contacts('sample').some((c) => c.email === 'sam@city.example'),
  );
  assert.ok(!store.get('sample').cc.includes('sam@city.example'));
  store.close();
});
