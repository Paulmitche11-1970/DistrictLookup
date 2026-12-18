import type { SharedLogsFilters, sharedLogsReport } from './shared-logs';
import { instances } from './instances';
type Report = ReturnType<typeof sharedLogsReport>;
const esc = (value: string | number | null | undefined) =>
  String(value ?? '').replace(
    /[&<>"']/g,
    (c) =>
      ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[
        c
      ]!,
  );
const time = (value: string) =>
  new Intl.DateTimeFormat('en-US', {
    timeZone: 'America/Los_Angeles',
    dateStyle: 'medium',
    timeStyle: 'short',
  }).format(new Date(value));
export function sharedLogsUrl(
  path: string,
  filters: SharedLogsFilters,
  page: number,
  format = 'json',
) {
  const params = new URLSearchParams({
    since: new Date(filters.since).toISOString(),
    until: new Date(filters.until).toISOString(),
    page: String(page),
    format,
  });
  if (filters.agency) params.set('agency', filters.agency);
  return path + '?' + params;
}
export function sharedLogsHtml(
  report: Report,
  filters: SharedLogsFilters,
  path: string,
) {
  const table = (headers: string[], rows: (string | number)[][]) =>
    `<div class="scroll"><table><thead><tr>${headers.map((h) => `<th>${esc(h)}</th>`).join('')}</tr></thead><tbody>${rows.length ? rows.map((row) => `<tr>${row.map((cell) => `<td>${esc(cell)}</td>`).join('')}</tr>`).join('') : `<tr><td colspan="${headers.length}">No activity in this view yet.</td></tr>`}</tbody></table></div>`;
  const sum = (key: 'views' | 'visits' | 'saves' | 'requests') =>
    report.agencies.reduce((n, a) => n + a[key], 0);
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex,nofollow,noarchive"><title>Agency interest · RP Data</title>
  <style>body{margin:0;background:#f3f7f9;color:#193e50;font:16px/1.5 system-ui,sans-serif}header{background:#193e50;color:white;padding:24px 5%}main{max-width:1400px;margin:auto;padding:32px 5%}h1{font-size:32px;margin:4px 0}h2{font-size:22px}p{max-width:1000px}a{color:#146c79}section{background:white;border:1px solid #d5e1e7;border-radius:12px;margin:24px 0;padding:24px}.scroll{overflow:auto}table{width:100%;border-collapse:collapse;font-size:14px}th,td{text-align:left;vertical-align:top;padding:12px;border-bottom:1px solid #e2e9ee}th{background:#edf4f6;white-space:nowrap}td{overflow-wrap:anywhere}form,.actions,.stats{display:flex;gap:18px;flex-wrap:wrap;align-items:end}label{display:grid;gap:6px}select,button{font:inherit;padding:10px;border:1px solid #a8bfc8;border-radius:6px;max-width:100%}button{background:#166976;color:white;cursor:pointer}.stats div{background:white;padding:18px 28px;border-radius:10px;border:1px solid #d5e1e7}.stats strong{display:block;font-size:30px}.note{color:#506b77;font-size:14px}code{overflow-wrap:anywhere}footer{padding-bottom:30px}@media(max-width:650px){main{padding:20px 4%}section{padding:16px}select{width:100%}form label{width:100%}}</style></head><body>
  <header><strong>RP Data</strong> · Read-only activity access</header><main><h1>Agency interest</h1><p>Only visits with an agency-password login and subsequent page browsing count as client interest. Email link scans and identified RP staff visits are excluded.</p>
  <div class="actions"><a href="${esc(path)}">Refresh latest activity</a><a href="${esc(sharedLogsUrl(path, filters, 1))}">JSON feed for Dot</a></div>
  <section><form method="get" action="${esc(path)}"><label>Period<select name="days">${[1, 7, 30, 90].map((d) => `<option value="${d}"${d === filters.days ? ' selected' : ''}>Last ${d} day${d === 1 ? '' : 's'}</option>`).join('')}</select></label><label>Agency<select name="agency"><option value="">All agencies</option>${instances.map((a) => `<option value="${esc(a.id)}"${a.id === filters.agency ? ' selected' : ''}>${esc(a.name)}</option>`).join('')}</select></label><button type="submit">Apply</button></form><p class="note">${esc(time(report.window.since))} – ${esc(time(report.window.until))} · Pacific time · Up to ${report.window.retentionDays} days retained</p></section>
  <div class="stats">${(
    [
      ['Pages browsed', sum('views')],
      ['Confirmed preview visits', sum('visits')],
      ['Editor saves', sum('saves')],
      ['Implementation requests', sum('requests')],
    ] as const
  )
    .map(
      ([label, value]) =>
        `<div>${label}<strong>${value.toLocaleString('en-US')}</strong></div>`,
    )
    .join('')}</div>
  <section><h2>Unconfirmed activity — not client interest</h2><p>${report.unconfirmed.previewEntranceViews} preview-screen views · ${report.unconfirmed.passwordOnlyLogins} password logins without confirmed browsing in this view.</p><p class="note">Email security scans and link previews can produce these screen views. They are excluded from interest totals and the confirmed events feed.</p></section>
  <section><h2>Confirmed agency engagement</h2>${table(
    [
      'Agency',
      'Visits',
      'Views',
      'Password verified',
      'Lookups',
      'Editor visits',
      'Saves',
      'Requests',
      'Layouts',
      'Last activity',
    ],
    report.agencies.map((a) => [
      a.agencyName,
      a.visits,
      a.views,
      'Verified',
      a.lookups,
      a.editors,
      a.saves,
      a.requests,
      a.layouts.map((l) => (l === 'directory' ? 'Presentation' : l)).join(', '),
      time(a.lastSeen),
    ]),
  )}</section>
  <section><h2>Pages browsed</h2>${table(
    ['Agency', 'Page', 'Layout', 'Views', 'Visits'],
    report.pages.map((p) => [
      p.agencyName,
      p.path,
      p.layout === 'directory' ? 'Presentation' : p.layout,
      p.views,
      p.visits,
    ]),
  )}</section>
  <section><h2>Recent activity</h2><p class="note">${report.pagination.totalEvents} events · Page ${filters.page} · Newest first</p>${table(
    [
      'Time · Pacific',
      'Agency',
      'Activity',
      'Page',
      'Source / campaign',
      'Audience',
      'Anonymous visit',
    ],
    report.events.map((e) => [
      time(e.createdAt),
      e.agencyName,
      e.activity,
      e.path,
      [e.source, e.campaign].filter(Boolean).join(' · '),
      e.audience,
      e.visitId,
    ]),
  )}<div class="actions">${filters.page > 1 ? `<a href="${esc(sharedLogsUrl(path, filters, filters.page - 1, 'html'))}">Previous</a>` : ''}${report.pagination.nextPage ? `<a href="${esc(sharedLogsUrl(path, filters, report.pagination.nextPage, 'html'))}">Next</a>` : ''}</div></section>
  <footer><h2>How to read this</h2><p>${esc(report.interpretation)}</p><p class="note">A visit is a browser session, not a named person. One session visiting two agencies is counted once for each agency. This link provides activity access only. Searched addresses, contact lists, drafts and editor controls are not included. Opening this report does not count as a visit.</p><details><summary>Instructions for Dot</summary><p>Check the JSON feed periodically. Follow <code>pagination.next</code> until it is null before finishing a check. Save <code>window.until</code>, then use it as <code>?format=json&amp;since=...</code> on the next check (omit <code>until</code>). Use event IDs to avoid duplicate alerts. Alert only on confirmed engagement in the events list. Do not treat unconfirmed screen hits or password-only logins as client interest. Report pages browsed, editor saves and implementation requests; do not infer a visitor’s identity. Keep this access link private.</p></details></footer></main></body></html>`;
}
