import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync } from 'node:fs';
import path from 'node:path';
import { createOutreachDraftStore } from '../lib/outreach-draft-store';
import {
  defaultOutreachDraft,
  outreachDraftInput,
  outreachDraftIssues,
  outreachEml,
  outreachSeedInput,
  splitOutreachRecipients,
  promoteOutreachContact,
  REQUIRED_OUTREACH_CC,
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
