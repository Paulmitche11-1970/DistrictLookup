import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import { serviceOffer } from '../lib/service-offer';
import {
  implementationSchema,
  type ImplementationInput,
} from '../lib/implementation-model';
import {
  createImplementation,
  updateImplementation,
  implementationHistory,
  implementationSnapshot,
  agencyImplementation,
  implementationRequests,
  implementationDatabase,
  implementationRequest,
} from '../lib/implementation-store';
import type { Content } from '../lib/model';
const make = (): ImplementationInput => ({
  requestKey: randomUUID(),
  revision: 1,
  name: 'Agency reviewer',
  title: 'Administrator',
  email: 'reviewer@example.org',
  phone: '',
  layout: 'explorer',
  delivery: 'both',
  notes: 'Adjust the header.',
});
void test('Signup accepts layout and contact details without website or billing fields', () => {
  assert.ok(implementationSchema.safeParse(make()).success);
  for (const override of [
    { authorized: false },
    { authorized: true },
    { pricingAccepted: false },
    { pricingAccepted: true },
    { frequency: 'annual' },
    { billingName: 'Accounts payable' },
    { billingEmail: 'billing@example.org' },
    { billingAddress: 'PO required' },
    { email: 'invalid' },
    { layout: 'random' },
    { website: 'javascript:alert(1)' },
    { amountCents: 1 },
    { offerVersion: 1 },
  ])
    assert.equal(
      implementationSchema.safeParse({ ...make(), ...override }).success,
      false,
    );
});
void test('Signup saves the agency website and preview, without inventing consent or creating an invoice', () => {
  process.env.DATA_DIR = mkdtempSync(
    path.join(tmpdir(), 'rp-implementation-unit-'),
  );
  const snapshot = {
    agency: { name: 'Original agency', website: 'https://agency.example.org' },
    officials: [],
  } as unknown as Content;
  const input = make();
  assert.throws(
    () => createImplementation('galt', { ...input, revision: 2 }, snapshot, 1),
    /preview changed/,
  );
  const created = createImplementation('galt', input, snapshot, 1);
  assert.equal(created.created, true);
  assert.equal(created.request.billingStatus, 'pending');
  assert.equal(created.request.billingStarts, '');
  assert.equal(created.request.amountCents, null);
  assert.equal(created.request.input.website, snapshot.agency.website);
  assert.equal(created.request.input.pricingAccepted, undefined);
  assert.equal(created.request.input.authorized, undefined);
  assert.equal(created.request.input.frequency, undefined);
  snapshot.agency.name = 'Later preview edit';
  assert.match(implementationSnapshot(created.request.id)!, /Original agency/);
  assert.equal(
    createImplementation('galt', input, snapshot, 9).created,
    false,
    'Retry must not duplicate the request or fail after a preview edit',
  );
  assert.throws(
    () => createImplementation('martinez', input, snapshot, 1),
    /new request/,
  );
  assert.throws(
    () => createImplementation('galt', make(), snapshot, 1),
    /already has/,
  );
  assert.equal(implementationRequests().length, 1);
  const update = {
    id: created.request.id,
    version: 1,
    status: 'live' as const,
    billingStatus: 'pending' as const,
    serviceStart: '2026-12-07',
    owner: 'RP team',
    invoiceReference: '',
    note: 'Ready for launch',
  };
  for (const billingStatus of ['draft', 'issued', 'paid'] as const) {
    assert.throws(
      () => updateImplementation({ ...update, billingStatus }, '2027-07-01'),
      /transition/,
    );
  }
  const live = updateImplementation(update, '2026-12-07');
  assert.equal(live.status, 'live');
  assert.equal(live.amountCents, null);
  assert.equal(live.billingStarts, '');
  assert.throws(() => updateImplementation(update), /Reload/);
  updateImplementation(
    { ...update, version: 2, status: 'cancelled' },
    '2026-12-07',
  );
  assert.equal(agencyImplementation('galt'), null);
  assert.ok(createImplementation('galt', make(), snapshot, 1).created);
});

void test('Historical requests retain their billing details and invoice workflow', () => {
  const snapshot = {
    agency: {
      name: 'Historical agency',
      website: 'https://agency.example.org',
    },
    officials: [],
  } as unknown as Content;
  // Simulate payloads saved by the original form, without reintroducing its fields to signup.
  function legacy(agency: string, frequency: 'monthly' | 'annual') {
    const offer = serviceOffer(agency);
    const request = createImplementation(agency, make(), snapshot, 1).request;
    request.input = {
      ...request.input,
      offerVersion: offer.version,
      billingName: 'Accounts payable',
      billingEmail: 'billing@example.org',
      billingAddress: 'PO required',
      frequency,
      authorized: true,
      pricingAccepted: true,
    };
    request.billingStatus = 'draft';
    request.billingStarts = offer.billingStarts;
    request.amountCents =
      frequency === 'annual' ? offer.annualCents : offer.monthlyCents;
    implementationDatabase()
      .prepare('UPDATE requests SET payload=? WHERE id=?')
      .run(JSON.stringify(request), request.id);
    return implementationRequest(request.id)!;
  }
  const original = legacy('martinez', 'annual');
  assert.equal(original.input.billingEmail, 'billing@example.org');
  assert.equal(original.amountCents, 90000);
  const update = {
    id: original.id,
    version: 1,
    status: 'live' as const,
    billingStatus: 'issued' as const,
    serviceStart: '2026-10-07',
    owner: 'RP team',
    invoiceReference: 'INV-100',
    note: 'Reviewed',
  };
  assert.throws(
    () => updateImplementation(update, '2026-10-07'),
    /free offer ends/,
  );
  assert.throws(
    () =>
      updateImplementation(
        { ...update, billingStatus: 'draft', serviceStart: '' },
        '2026-10-07',
      ),
    /actual start date/,
  );
  const live = updateImplementation(
    { ...update, billingStatus: 'draft' },
    '2026-10-07',
  );
  assert.equal(live.version, 2);
  assert.equal(live.billingStarts, '2027-07-01');
  assert.throws(() => updateImplementation(update, '2027-07-01'), /Reload/);
  assert.throws(
    () =>
      updateImplementation(
        { ...update, version: 2, invoiceReference: '' },
        '2027-07-01',
      ),
    /reference/,
  );
  const issued = updateImplementation({ ...update, version: 2 }, '2027-07-01');
  assert.equal(issued.billingStatus, 'issued');
  assert.throws(
    () =>
      updateImplementation(
        { ...update, version: 3, billingStatus: 'draft' },
        '2027-07-01',
      ),
    /transition/,
  );
  const paid = updateImplementation(
    { ...update, version: 3, billingStatus: 'paid' },
    '2027-07-02',
  );
  assert.equal(paid.billingStatus, 'paid');
  assert.equal(implementationHistory(paid.id).length, 4);
  const sje = legacy('san-jose-evergreen', 'monthly');
  assert.equal(sje.amountCents, 7500);
  assert.equal(sje.offer.freeThrough, '2031-12-31');
  assert.equal(sje.billingStarts, '2032-01-01');
  assert.throws(
    () =>
      updateImplementation({ ...update, id: sje.id, version: 1 }, '2031-12-31'),
    /free offer ends/,
  );
  const late = updateImplementation(
    {
      ...update,
      id: sje.id,
      version: 1,
      serviceStart: '2032-02-15',
      billingStatus: 'draft',
    },
    '2032-02-15',
  );
  assert.equal(late.billingStarts, '2032-02-15');
  assert.throws(
    () =>
      updateImplementation(
        {
          ...update,
          id: sje.id,
          version: 2,
          serviceStart: late.serviceStart,
          status: 'cancelled',
          billingStatus: 'draft',
        },
        '2032-02-15',
      ),
    /Void/,
  );
  updateImplementation(
    {
      ...update,
      id: sje.id,
      version: 2,
      serviceStart: late.serviceStart,
      status: 'cancelled',
      billingStatus: 'void',
    },
    '2032-02-15',
  );
  assert.equal(agencyImplementation('san-jose-evergreen'), null);
  assert.equal(
    createImplementation('san-jose-evergreen', make(), snapshot, 1).created,
    true,
  );
});
