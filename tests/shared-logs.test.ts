import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import {
  activityDatabase,
  recordActivity,
  type ActivityEvent,
} from '../lib/activity-store';
import { activityContext } from '../lib/activity-model';
import { validReviewToken } from '../lib/review-token';
import {
  replaceSharedLogsLink,
  revokeSharedLogsLink,
  sharedLogsStatus,
  validSharedLogsToken,
  sharedLogsFilters,
  sharedLogsReport,
} from '../lib/shared-logs';
import { sharedLogsHtml, sharedLogsUrl } from '../lib/shared-logs-html';

process.env.DATA_DIR = mkdtempSync(path.join(tmpdir(), 'rp-shared-logs-'));
void test('Capability is hashed, independent of review credentials, replaceable and revocable', () => {
  assert.equal(sharedLogsStatus().active, false);
  assert.equal(validSharedLogsToken('RPdata'), false);
  const first = replaceSharedLogsLink();
  const token = first.path.split('/').at(-1)!;
  assert.equal(token.length, 43);
  assert.equal(validSharedLogsToken(token), true);
  assert.equal(validReviewToken(token, 'rp'), false);
  assert.equal(validReviewToken(token, 'martinez'), false);
  assert.equal(validSharedLogsToken('a'.repeat(43)), false);
  assert.equal(activityContext(first.path), null);
  assert.equal(JSON.stringify(sharedLogsStatus()).includes(token), false);
  const row = activityDatabase()
    .prepare('SELECT * FROM shared_log_access')
    .get();
  assert.equal(JSON.stringify(row).includes(token), false);
  const second = replaceSharedLogsLink();
  assert.equal(validSharedLogsToken(token), false);
  assert.equal(validSharedLogsToken(second.path.split('/').at(-1)!), true);
  revokeSharedLogsLink();
  assert.equal(sharedLogsStatus().active, false);
  assert.equal(validSharedLogsToken(second.path.split('/').at(-1)!), false);
});
void test('Incremental feed excludes staff and sensitive detail, paginates a fixed window and escapes HTML', () => {
  const now = Date.now();
  const make = (overrides: Partial<ActivityEvent> = {}): ActivityEvent => ({
    id: randomUUID(),
    visitId: 'anonymous-test-visit',
    agency: 'martinez',
    layout: 'classic',
    path: '/martinez/classic',
    type: 'page_view',
    source: '<img src=x onerror=alert(1)>',
    referrerHost: 'private-host',
    medium: 'email',
    campaign: 'martinez',
    target: 'Private click detail',
    address: 'Private street address',
    district: '1',
    device: 'Desktop',
    audience: 'agency_preview',
    previewAuthId: 'verified-test-credential',
    previewPasswordAt: now - 5000,
    ...overrides,
  });
  for (let i = 0; i < 205; i++) recordActivity(make(), new Date(now - 1000));
  recordActivity(make({ audience: 'rp_staff' }), new Date(now - 1000));
  recordActivity(make({ agency: '' }), new Date(now - 1000));
  recordActivity(make({ type: 'preview_save' }), new Date(now));
  const filters = sharedLogsFilters(new URLSearchParams(), now);
  const first = sharedLogsReport(filters);
  assert.equal(first.pagination.totalEvents, 205);
  assert.equal(first.agencies[0].views, 205);
  assert.equal(first.agencies[0].visits, 1);
  assert.equal(first.events.length, 200);
  const nextUrl = new URL(
    sharedLogsUrl('/logs/shared/token', filters, 2),
    'https://example.org',
  );
  const second = sharedLogsReport(
    sharedLogsFilters(nextUrl.searchParams, now + 5000),
  );
  assert.equal(second.events.length, 5);
  assert.equal(second.pagination.nextPage, null);
  assert.equal(
    new Set([...first.events, ...second.events].map((e) => e.id)).size,
    205,
  );
  const nextCheck = sharedLogsReport(
    sharedLogsFilters(
      new URLSearchParams({ since: first.window.until }),
      now + 1,
    ),
  );
  assert.equal(nextCheck.events.length, 1);
  assert.equal(nextCheck.agencies[0].saves, 1);
  for (const privateText of [
    'Private street address',
    'Private click detail',
    'private-host',
    'Desktop',
  ])
    assert.equal(JSON.stringify(first).includes(privateText), false);
  const html = sharedLogsHtml(first, filters, '/logs/shared/token');
  assert.equal(html.includes('<img src=x'), false);
  assert.equal(html.includes('&lt;img'), true);
  assert.equal(html.includes('<script'), false);
  assert.equal(html.includes('href="/admin'), false);
  assert.equal(html.includes('href="/logs/export'), false);
  assert.equal(
    sharedLogsReport({ ...filters, agency: 'galt' }).events.length,
    0,
  );
});
void test('Feed rejects malformed filters and reports retention truncation', () => {
  for (const query of [
    'since=yesterday',
    'until=garbage',
    'page=-1',
    'page=Infinity',
    'agency=not-an-agency',
    'days=999',
  ])
    assert.throws(() => sharedLogsFilters(new URLSearchParams(query)));
  assert.equal(
    sharedLogsFilters(
      new URLSearchParams({ since: '2020-01-01T00:00:00.000Z' }),
    ).retentionClamped,
    true,
  );
});
