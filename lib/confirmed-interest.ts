/**
 * Shared definition used by outreach and Dot, with upper timestamp and Pacific
 * day parameters. Entrance hits and password-only visits never qualify.
 * New records link a server-verified credential across tabs / returning visits.
 * Legacy records require a matching agency + visit, in the correct time order.
 * Missing evidence is left unconfirmed; no historical data is fabricated.
 */
export const confirmedInterestCte = `WITH interest_limits AS (SELECT ? untilTime, ? lastDay), password_events AS (
  SELECT e.*, COALESCE(CASE WHEN e.previewAuthId!='' AND e.previewPasswordAt>0 AND e.previewPasswordAt<=e.createdAt THEN e.previewPasswordAt END, (
    SELECT MIN(l.createdAt) FROM events l
    WHERE l.agency=e.agency AND l.type='preview_login' AND l.audience='agency_preview'
      AND l.createdAt<=e.createdAt AND (
        (e.previewAuthId!='' AND l.previewAuthId=e.previewAuthId) OR
        (e.previewAuthId='' AND l.previewAuthId='' AND l.visitId=e.visitId)
      )
  )) passwordAt
  FROM events e WHERE e.audience='agency_preview' AND e.agency!='' AND e.path NOT LIKE '/preview/%'
    AND e.createdAt<(SELECT untilTime FROM interest_limits) AND e.day<=(SELECT lastDay FROM interest_limits)
), engaged_visits AS (
  SELECT agency,visitId,MIN(createdAt) engagedAt FROM password_events
  WHERE passwordAt IS NOT NULL AND type='page_view'
    AND (layout IN ('classic','concierge','explorer','directory','default')
      OR path LIKE '/' || agency || '/officials/%'
      OR path IN ('/' || agency || '/administration','/' || agency || '/implementation'))
  GROUP BY agency,visitId
), interest_events AS (
  SELECT p.*,v.engagedAt FROM password_events p
  JOIN engaged_visits v ON v.agency=p.agency AND v.visitId=p.visitId
  WHERE p.passwordAt IS NOT NULL
    AND (p.type='preview_login' OR p.createdAt>=v.engagedAt)
)`;

export const unconfirmedInterestCounts = `SELECT
  COALESCE(SUM(type='page_view' AND path LIKE '/preview/%'),0) previewEntranceViews,
  COALESCE(SUM(type='preview_login' AND NOT EXISTS (
    SELECT 1 FROM interest_events i WHERE i.agency=events.agency AND i.type='page_view'
      AND i.createdAt>=events.createdAt AND (
        (events.previewAuthId!='' AND i.previewAuthId=events.previewAuthId) OR
        (events.previewAuthId='' AND i.previewAuthId='' AND i.visitId=events.visitId)
      )
  )),0) passwordOnlyLogins`;

export const interestExplanation =
  'Client interest requires a successful agency-password login followed by browsing a lookup layout, biography, preview editor or implementation page. Preview entrance hits, password-only visits, public/unclassified traffic and identified RP staff activity are excluded. Visits are anonymous sessions, not named people or proof of purchase intent. Historical records without matching login and browsing evidence remain unconfirmed.';
