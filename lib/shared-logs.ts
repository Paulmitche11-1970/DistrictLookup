import { createHash, randomBytes, timingSafeEqual } from 'node:crypto';
import type { SQLInputValue } from 'node:sqlite';
import { activityDatabase } from './activity-store';
import {
  RETENTION_DAYS,
  activityLabels,
  type ActivityType,
} from './activity-model';
import { instanceFor } from './instances';

// A separate capability: never creates a review/admin session or accepts those cookies.
const hash = (value: string) =>
  createHash('sha256').update(value).digest('hex');
function accessStore() {
  const db = activityDatabase();
  db.exec(`CREATE TABLE IF NOT EXISTS shared_log_access (
    id INTEGER PRIMARY KEY CHECK (id=1), tokenHash TEXT NOT NULL, createdAt TEXT NOT NULL
  )`);
  return db;
}
export function sharedLogsStatus() {
  const row = accessStore()
    .prepare('SELECT createdAt FROM shared_log_access WHERE id=1')
    .get() as { createdAt: string } | undefined;
  return { active: !!row, createdAt: row?.createdAt || null };
}
export function replaceSharedLogsLink() {
  const token = randomBytes(32).toString('base64url');
  accessStore()
    .prepare(
      'INSERT OR REPLACE INTO shared_log_access(id,tokenHash,createdAt) VALUES(1,?,?)',
    )
    .run(hash(token), new Date().toISOString());
  return { ...sharedLogsStatus(), path: '/logs/shared/' + token };
}
export function revokeSharedLogsLink() {
  accessStore().prepare('DELETE FROM shared_log_access WHERE id=1').run();
  return sharedLogsStatus();
}
export function validSharedLogsToken(token: string) {
  if (!/^[A-Za-z0-9_-]{43}$/.test(token)) return false;
  const row = accessStore()
    .prepare('SELECT tokenHash FROM shared_log_access WHERE id=1')
    .get() as { tokenHash: string } | undefined;
  return (
    !!row &&
    timingSafeEqual(Buffer.from(hash(token)), Buffer.from(row.tokenHash))
  );
}
export class SharedLogsFilterError extends Error {}
export function sharedLogsFilters(params: URLSearchParams, now = Date.now()) {
  const oldest = now - RETENTION_DAYS * 86400000;
  const days = Number(params.get('days') || 30);
  if (![1, 7, 30, 90].includes(days))
    throw new SharedLogsFilterError('Choose 1, 7, 30 or 90 days.');
  const timestamp = (key: string, fallback: number) => {
    const text = params.get(key);
    if (!text) return fallback;
    if (
      !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/.test(text) ||
      !Number.isFinite(Date.parse(text)) ||
      new Date(text).toISOString() !== text
    )
      throw new SharedLogsFilterError(
        'Use UTC ISO timestamps for since and until.',
      );
    return Date.parse(text);
  };
  const requestedSince = timestamp('since', now - days * 86400000);
  const since = Math.max(oldest, requestedSince);
  const until = Math.min(now, timestamp('until', now));
  if (since > until)
    throw new SharedLogsFilterError('since must be before until.');
  const agency = params.get('agency') || '';
  if (agency && !instanceFor(agency))
    throw new SharedLogsFilterError('Unknown agency.');
  const page = Number(params.get('page') || 1);
  if (!Number.isSafeInteger(page) || page < 1 || page > 100000)
    throw new SharedLogsFilterError('Invalid page number.');
  return {
    since,
    until,
    agency,
    page,
    days,
    retentionClamped: requestedSince < oldest,
  };
}
export type SharedLogsFilters = ReturnType<typeof sharedLogsFilters>;
type AgencyActivity = {
  agency: string;
  visits: number;
  views: number;
  logins: number;
  lookups: number;
  editors: number;
  saves: number;
  requests: number;
  lastSeen: number;
  layouts: string | null;
  sources: string | null;
};
type SharedEvent = {
  id: string;
  visitId: string;
  createdAt: number;
  agency: string;
  path: string;
  layout: string;
  type: ActivityType;
  audience: string;
  source: string;
  medium: string;
  campaign: string;
};
export function sharedLogsReport(filters: SharedLogsFilters) {
  const db = activityDatabase();
  const values: SQLInputValue[] = [filters.since, filters.until];
  let where = `WHERE createdAt>=? AND createdAt<? AND agency!='' AND audience!='rp_staff'`;
  if (filters.agency) {
    where += ' AND agency=?';
    values.push(filters.agency);
  }
  const agencies = db
    .prepare(`SELECT agency,COUNT(DISTINCT visitId) visits,
    SUM(type='page_view') views,SUM(type='preview_login') logins,
    SUM(type='address_lookup') lookups,SUM(type='page_view' AND path LIKE '%/administration') editors,
    SUM(type='preview_save') saves,SUM(type='implementation_request') requests,
    MAX(createdAt) lastSeen,
    GROUP_CONCAT(DISTINCT CASE WHEN layout!='' THEN layout END) layouts,
    GROUP_CONCAT(DISTINCT source) sources FROM events ${where} GROUP BY agency ORDER BY lastSeen DESC`)
    .all(...values) as AgencyActivity[];
  const pages = db
    .prepare(`SELECT agency,path,layout,COUNT(*) views,COUNT(DISTINCT visitId) visits
    FROM events ${where} AND type='page_view' GROUP BY agency,path,layout ORDER BY views DESC,agency,path`)
    .all(...values) as {
    agency: string;
    path: string;
    layout: string;
    views: number;
    visits: number;
  }[];
  const totalEvents = (
    db.prepare(`SELECT COUNT(*) count FROM events ${where}`).get(...values) as {
      count: number;
    }
  ).count;
  // Explicit projection intentionally excludes searched addresses, contact details and click text.
  const events = db
    .prepare(`SELECT id,visitId,createdAt,agency,path,layout,type,audience,source,medium,campaign
    FROM events ${where} ORDER BY createdAt DESC,id DESC LIMIT 200 OFFSET ?`)
    .all(...values, (filters.page - 1) * 200) as SharedEvent[];
  const name = (id: string) => instanceFor(id)?.name || id;
  return {
    schemaVersion: 1,
    generatedAt: new Date().toISOString(),
    window: {
      since: new Date(filters.since).toISOString(),
      until: new Date(filters.until).toISOString(),
      retentionDays: RETENTION_DAYS,
      retentionClamped: filters.retentionClamped,
    },
    scope:
      'Read-only agency activity. RP staff traffic excluded. No administrator access.',
    interpretation:
      'Visits are anonymous browser sessions, not identified people. Preview entrance views may include automated link checks. Password acceptance and editor saves are stronger engagement signals, not proof of purchase intent. Public and unclassified visits may be residents. This is not email-open or delivery tracking.',
    agencies: agencies.map((a) => ({
      ...a,
      agencyName: name(a.agency),
      lastSeen: new Date(a.lastSeen).toISOString(),
      layouts: a.layouts?.split(',') || [],
      sources: a.sources?.split(',') || [],
    })),
    pages: pages.map((p) => ({ ...p, agencyName: name(p.agency) })),
    events: events.map((e) => ({
      ...e,
      agencyName: name(e.agency),
      createdAt: new Date(e.createdAt).toISOString(),
      activity: activityLabels[e.type] || e.type,
    })),
    pagination: {
      page: filters.page,
      pageSize: 200,
      totalEvents,
      nextPage: filters.page * 200 < totalEvents ? filters.page + 1 : null,
    },
  };
}
