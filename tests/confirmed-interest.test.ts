import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import { recordActivity, type ActivityEvent } from '../lib/activity-store';
import {
  activityFilters,
  isAutomatedActivityAgent,
} from '../lib/activity-model';
import { sharedLogsFilters, sharedLogsReport } from '../lib/shared-logs';
import { outreachReport } from '../lib/outreach-report';
import {
  clientPreviewActivity,
  createClientPreviewToken,
  previewSessionSeconds,
} from '../lib/client-preview-token';

process.env.DATA_DIR = mkdtempSync(path.join(tmpdir(), 'confirmed-interest-'));
void test('Interest requires password evidence and later substantive browsing for the same agency; scans remain diagnostic', () => {
  const now = Date.now();
  const event = (
    visitId: string,
    overrides: Partial<ActivityEvent> = {},
    at = now - 1000,
  ) => {
    const e: ActivityEvent = {
      id: randomUUID(),
      visitId,
      agency: 'galt',
      path: '/galt/classic',
      layout: 'classic',
      type: 'page_view',
      source: 'Campaign: rp_outreach',
      referrerHost: '',
      medium: 'email',
      campaign: 'galt',
      target: '',
      address: '',
      district: '',
      device: 'Desktop',
      audience: 'agency_preview',
      ...overrides,
    };
    recordActivity(e, new Date(at));
    return e;
  };
  const login = (
    visit: string,
    overrides: Partial<ActivityEvent> = {},
    at = now - 2000,
  ) =>
    event(
      visit,
      { type: 'preview_login', path: '/galt', layout: '', ...overrides },
      at,
    );
  for (let i = 0; i < 20; i++)
    event('scan-' + i, {
      path: '/preview/galt',
      layout: '',
      audience: 'preview_entry',
    });
  event('public', { audience: 'public' });
  event('unclassified', { audience: 'unknown' });
  event('password-missing');
  login('login-only');
  login('gallery-only');
  event('gallery-only', { path: '/galt', layout: '' });
  event('reverse', {}, now - 3000);
  login('reverse');
  login('wrong-agency', { agency: 'martinez', path: '/martinez' });
  event('wrong-agency');
  login('staff', { audience: 'rp_staff' });
  event('staff', { audience: 'rp_staff' });
  login('different-cookie', { previewAuthId: 'one' });
  event('different-cookie', { previewAuthId: 'two' });
  // Authenticated visits to the entrance still do not count as page exploration.
  login('entrance-only');
  event('entrance-only', { path: '/preview/galt', layout: '' });
  // A legacy real login and subsequent layout qualify, including login evidence
  // outside a narrow incremental reporting window.
  login('legacy');
  event('legacy');
  // New verified credentials support returning visits across browser session IDs.
  login('original-tab', { previewAuthId: 'return-cookie' });
  event('return-tab', { previewAuthId: 'return-cookie' });
  // A signed cookie from before the upgrade remains valid password evidence.
  event('signed-cookie', {
    previewAuthId: 'issued-before-upgrade',
    previewPasswordAt: now - 86400000,
  });
  // Editors/biographies qualify, but future browsing cannot retroactively alter
  // a report's fixed pagination window.
  login('bio');
  event('bio', { path: '/galt/officials/alex', layout: '' });
  login('future');
  event('future', {}, now + 1000);
  const f = sharedLogsFilters(
    new URLSearchParams({ since: new Date(now - 1500).toISOString() }),
    now,
  );
  const report = sharedLogsReport(f);
  assert.equal(report.interestRule, 'password_then_browsing');
  assert.equal(report.schemaVersion, 2);
  assert.deepEqual(
    new Set(report.events.map((e) => e.visitId)),
    new Set(['legacy', 'return-tab', 'signed-cookie', 'bio']),
  );
  assert.equal(report.agencies[0].visits, 4);
  assert.equal(report.agencies[0].views, 4);
  assert.equal(report.unconfirmed.previewEntranceViews, 21);
  assert.equal(report.unconfirmed.notAnInterestSignal, true);
  assert.ok(
    report.events.every(
      (e) =>
        e.passwordAcceptedAt <= e.createdAt &&
        e.browsingConfirmedAt <= e.createdAt,
    ),
  );
  const all = sharedLogsReport(sharedLogsFilters(new URLSearchParams(), now));
  assert.ok(all.unconfirmed.passwordOnlyLogins >= 5);
  assert.equal(all.agencies[0].visits, 4);
  const admin = outreachReport(activityFilters({ agency: 'galt' }));
  assert.equal(admin.agencies[0].visits, 4);
  assert.equal(
    admin.pages.reduce((n, p) => n + p.views, 0),
    4,
  );
  assert.ok(admin.sessions.every((s) => s.audiences === 'agency_preview'));
});
void test('Only validated preview credentials supply password evidence; universal staff access is explicitly marked', () => {
  process.env.APP_SECRET = 'confirmed-interest-secret-'.repeat(3);
  process.env.STAFF_PREVIEW_PASSWORD = 'unit-test-staff-password';
  const now = Date.now();
  const normal = createClientPreviewToken('galt', now);
  const staff = createClientPreviewToken('galt', now, true);
  const evidence = clientPreviewActivity('galt', normal, now + 100);
  assert.equal(evidence.valid, true);
  assert.equal(evidence.staff, false);
  assert.equal(evidence.passwordAt, now);
  assert.equal(evidence.authId.length, 64);
  assert.notEqual(evidence.authId, normal);
  assert.equal(clientPreviewActivity('galt', staff, now).staff, true);
  for (const invalid of [
    undefined,
    'RPdata',
    'staff:' + normal,
    normal + 'x',
  ]) {
    assert.deepEqual(clientPreviewActivity('galt', invalid, now), {
      valid: false,
      staff: false,
      authId: '',
      passwordAt: 0,
    });
  }
  assert.equal(clientPreviewActivity('martinez', normal, now).valid, false);
  assert.equal(
    clientPreviewActivity('galt', normal, now + previewSessionSeconds * 1000)
      .valid,
    false,
  );
  for (const ua of [
    'HeadlessChrome',
    'Proofpoint URL Defense',
    'Mimecast Link Check',
    'Barracuda',
    'SafeLinks',
    'Googlebot',
  ])
    assert.equal(isAutomatedActivityAgent(ua), true, ua);
  assert.equal(
    isAutomatedActivityAgent('Mozilla/5.0 Chrome/140.0 Safari/537.36'),
    false,
  );
});
