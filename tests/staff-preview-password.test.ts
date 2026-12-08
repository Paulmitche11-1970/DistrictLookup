import test from 'node:test';
import assert from 'node:assert/strict';
import { instances } from '../lib/instances';
import { createReviewToken, validReviewToken } from '../lib/review-token';
import {
  clientPreviewPassword,
  matchesClientPreviewPassword,
  createClientPreviewToken,
  validClientPreviewToken,
  previewSessionSeconds,
} from '../lib/client-preview-token';

void test('Configured staff password opens every registered preview; agency passwords remain valid', () => {
  const previous = process.env.STAFF_PREVIEW_PASSWORD;
  process.env.STAFF_PREVIEW_PASSWORD = 'StaffPreviewTest';
  try {
    for (const agency of instances) {
      assert.equal(
        matchesClientPreviewPassword(agency.id, 'StaffPreviewTest'),
        true,
        agency.id,
      );
      assert.equal(
        matchesClientPreviewPassword(
          agency.id,
          clientPreviewPassword(agency.id),
        ),
        true,
        agency.id,
      );
      assert.equal(
        matchesClientPreviewPassword(agency.id, 'staffpreviewtest'),
        false,
      );
    }
    assert.equal(
      matchesClientPreviewPassword('unknown-agency', 'StaffPreviewTest'),
      false,
    );
    assert.equal(matchesClientPreviewPassword('martinez', ''), false);
    assert.equal(
      matchesClientPreviewPassword('martinez', 'x'.repeat(10000)),
      false,
    );
    delete process.env.STAFF_PREVIEW_PASSWORD;
    assert.equal(
      matchesClientPreviewPassword('martinez', 'StaffPreviewTest'),
      false,
    );
  } finally {
    if (previous === undefined) delete process.env.STAFF_PREVIEW_PASSWORD;
    else process.env.STAFF_PREVIEW_PASSWORD = previous;
  }
});
void test('Staff sessions remain agency-scoped and revoke on rotation without revoking individual agency sessions', () => {
  const previous = process.env.STAFF_PREVIEW_PASSWORD;
  const secret = process.env.APP_SECRET;
  process.env.STAFF_PREVIEW_PASSWORD = 'StaffPreviewTest';
  process.env.APP_SECRET = 'staff-preview-token-unit-secret'.repeat(3);
  try {
    const now = Date.now();
    const staff = createClientPreviewToken('galt', now, true);
    const agency = createClientPreviewToken('galt', now);
    const rp = createReviewToken('rp', now, true);
    const martinez = createReviewToken('martinez', now, true);
    assert.ok(validReviewToken(rp, 'rp', now));
    assert.ok(validReviewToken(martinez, 'martinez', now));
    assert.equal(validReviewToken(martinez, 'rp', now), false);
    assert.equal(validReviewToken(rp.slice(6), 'rp', now), false);
    assert.equal(validReviewToken(rp, 'rp', now + 86400001), false);
    assert.equal(validClientPreviewToken('galt', rp, now), false);
    assert.ok(validClientPreviewToken('galt', staff, now));
    assert.equal(validClientPreviewToken('martinez', staff, now), false);
    assert.equal(
      validClientPreviewToken(
        'galt',
        staff,
        now + previewSessionSeconds * 1000,
      ),
      false,
    );
    assert.equal(validClientPreviewToken('galt', staff.slice(6), now), false);
    assert.equal(
      validClientPreviewToken('galt', 'staff:' + agency, now),
      false,
    );
    assert.equal(validClientPreviewToken('galt', staff + ':extra', now), false);
    process.env.STAFF_PREVIEW_PASSWORD = 'RotatedStaffPreviewTest';
    assert.equal(validReviewToken(rp, 'rp', now), false);
    assert.equal(validClientPreviewToken('galt', staff, now), false);
    assert.ok(validClientPreviewToken('galt', agency, now));
    delete process.env.STAFF_PREVIEW_PASSWORD;
    assert.equal(validClientPreviewToken('galt', staff, now), false);
    assert.throws(() => createClientPreviewToken('galt', now, true));
  } finally {
    if (previous === undefined) delete process.env.STAFF_PREVIEW_PASSWORD;
    else process.env.STAFF_PREVIEW_PASSWORD = previous;
    if (secret === undefined) delete process.env.APP_SECRET;
    else process.env.APP_SECRET = secret;
  }
});
