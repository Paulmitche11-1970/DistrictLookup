# Dot activity access

RP staff can create, replace or disable a password-free activity link in `/logs`.
The link is a 256-bit bearer capability for one read-only route,
`/logs/shared/<token>`. It is not a login and grants no access to any other
logs export, agency page, admin route, contact list or email draft. Anyone with
the link can read this limited report, so share it only with the intended Dot.

Only a SHA-256 hash is stored in the persistent activity database. The raw link
is shown once on creation. Replacing or disabling it invalidates the old link
immediately. The normal RP staff session and same-origin check are required for
creating or revoking access. The read route supports GET/HEAD only, sets no
cookies, has no tracking/scripts/external assets, and sends no-store, no-referrer
and noindex headers. It does not write visitor events.

Append `?format=json` for the machine-readable report. Optional filters:

- `agency`: agency slug; omit for all agency activity.
- `days`: 1, 7, 30 (default), or 90.
- `since` and `until`: UTC ISO timestamps including milliseconds, overriding days.
- `page`: event page, 200 events per page, newest first.

For a recurring check, follow `pagination.next` (relative to the current origin)
until null. Pagination keeps a fixed time window. After processing all pages,
save `window.until` and pass it as `since` for the next check, omitting `until`.
Deduplicate by event ID. If a query exceeds retention, `retentionClamped` is true;
the feed cannot recover expired events. The source log retains up to 90 days.

Agency totals and browsed pages cover the full selected window, not just the
current event page. RP staff activity and non-agency traffic are excluded.
Addresses/search text, click text, referrer details, contact databases and
implementation form contents are not exposed. Report anonymous visit IDs,
agency/page/layout, activity time, source/campaign, audience, sign-ins, editor
usage and implementation requests. A visit is not a known individual; browser
or crawler activity is not proof of purchase intent. Preview sign-ins and
confirmed saves are stronger signals than entrance views. No email-open,
delivery, bounce or reply tracking is provided by this endpoint.

Creating access does not schedule Dot. Give Dot the private URL and its checking
instructions separately. Never commit a generated capability URL.
