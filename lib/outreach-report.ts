import { activityDatabase } from './activity-store';
import type { ActivityFilters } from './activity-model';
import type { SQLInputValue } from 'node:sqlite';
import {
  confirmedInterestCte,
  unconfirmedInterestCounts,
} from './confirmed-interest';
export function outreachReport(filters: ActivityFilters) {
  const values: SQLInputValue[] = [
    Date.now() + 1,
    filters.to,
    filters.from,
    filters.to,
  ];
  let where = `WHERE day>=? AND day<=?`;
  if (filters.agency) {
    where += ' AND agency=?';
    values.push(filters.agency);
  }
  const db = activityDatabase();
  const agencies = db
    .prepare(`${confirmedInterestCte} SELECT agency, COUNT(DISTINCT visitId) visits,
    SUM(type='page_view') views, SUM(type='preview_login') logins,
    SUM(type='page_view' AND path LIKE '%/administration') editors,
    SUM(type='preview_save') saves, SUM(type='implementation_request') requests,
    GROUP_CONCAT(DISTINCT CASE WHEN type='page_view' AND layout!='' THEN layout END) layouts,
    MAX(createdAt) lastSeen FROM interest_events ${where} GROUP BY agency`)
    .all(...values) as {
    agency: string;
    visits: number;
    views: number;
    logins: number;
    editors: number;
    saves: number;
    requests: number;
    layouts: string | null;
    lastSeen: number;
  }[];
  const pages = db
    .prepare(`${confirmedInterestCte} SELECT agency,path,layout,SUM(type='page_view') views,COUNT(DISTINCT visitId) visits
    FROM interest_events ${where} AND type='page_view' GROUP BY agency,path,layout ORDER BY views DESC LIMIT 100`)
    .all(...values) as {
    agency: string;
    path: string;
    layout: string;
    views: number;
    visits: number;
  }[];
  const sessions = db
    .prepare(`${confirmedInterestCte} SELECT agency,visitId,MIN(createdAt) firstSeen,MAX(createdAt) lastSeen,
    SUM(type='page_view') views,SUM(type='preview_save') saves,SUM(type='implementation_request') requests,
    GROUP_CONCAT(DISTINCT source) sources, GROUP_CONCAT(DISTINCT campaign) campaigns,
    GROUP_CONCAT(DISTINCT audience) audiences FROM interest_events ${where}
    GROUP BY agency,visitId ORDER BY lastSeen DESC LIMIT 50`)
    .all(...values) as {
    agency: string;
    visitId: string;
    firstSeen: number;
    lastSeen: number;
    views: number;
    saves: number;
    requests: number;
    sources: string;
    campaigns: string;
    audiences: string;
  }[];
  const unconfirmed = db
    .prepare(`${confirmedInterestCte} ${unconfirmedInterestCounts} FROM events ${where}
    AND audience IN ('preview_entry','agency_preview')`)
    .get(...values) as {
    previewEntranceViews: number;
    passwordOnlyLogins: number;
  };
  return { agencies, pages, sessions, unconfirmed };
}
