# Outreach email review

RP staff can review the first batch of prior-client emails at `/admin/outreach/drafts`, linked
from RP administration and Outreach & implementation. The existing RP review
password protects both the page and `/api/admin/outreach/drafts`.

Drafts are imported through the RP-authenticated API and stored on the private
application volume. Contact details, email copy and preview passwords are not
committed to the public repository. Each draft has agency-specific
copy, a primary contact, case-sensitive client preview password, tagged sending
link, standard free-through-June-2027 pricing, and internal source/review notes.
Those internal notes are never included in the email body or `.eml` file.

Outreach copy focuses on residents finding their representative, agency editing
choices, layouts, and next steps. Routine implementation work—such as preserving
cross-county geography or reconciling source maps—stays in internal notes. A
specific issue raised by the client can be acknowledged in a follow-up; technical
detail is included only when it helps the agency make a meaningful decision.
Use the outreach voice rules in `AGENTS.md` for every future batch.

Prior-client wording requires a recorded source establishing RP's work for that
agency. Do not infer a personal relationship with today's recipient from an old
agency engagement. For a community college with no confirmed prior engagement,
use this introduction before its agency-specific preview description:

> Over the past two redistricting cycles, Redistricting Partners has worked with
> the Community College League and the Foundation for California Community
> Colleges to help community college districts with redistricting.
>
> Through RP Data, we're building a district lookup tool to help residents see
> which district they live in, who represents them and how to get in touch.
> I wanted to share what we've put together for your district.

This replaces the prior-work opening and the paragraph about webmaps RP created.
It does not change the recipient's customized preview details, pricing, or edits.
Unknown relationships remain unconfirmed; they are not evidence of nonclient
status. Keep the research and source links in private review notes.

Recent districting clients receive an opening acknowledging their first district
election and asking how the changeover went. The preview description explains
the actual mix of district and continuing at-large representation, including
when remaining districts first vote. The shared agency email notes distinguish
current transitions from future first elections, appointments, vacancies, and
permanent at-large mayors. Importing new transition drafts leaves them in Needs
review; it does not change existing edited, Ready, or Sent emails.

The standard signature is:

```text
Thanks,

Paul Mitchell
Owner, Redistricting Partners
(916) 612-8686
```

Apply it to new and unsent drafts while preserving the rest of Paul's edits.
Already sent copies retain the signature that was used when they were sent.

The initial batch contains 25 completed-preview drafts plus a held priority
follow-up for Kern CCD. Held drafts show their outstanding work, have no
unverified sending link/password, and cannot be marked ready or exported.
The import validates held agencies against the development boundary directory.

`info@redistrictingpartners.com` is enforced as a CC on every save and export.
Previously researched internal staff are suggested in the editor; eligible
assistant/communications contacts start selected. Older unverified alternate
addresses and duplicate office mailboxes are not selected. Users can edit To,
additional CCs, subject and body. Other agencies' selected recipients are disabled
in the suggestion list. Marking ready checks for duplicate recipients across the
batch, except the deliberately shared RP info mailbox. It also checks for the
correct agency link and password. An edit to a ready email requires saving and
reviewing it again.

Changes persist in `DATA_DIR/outreach-drafts.sqlite` on the existing Railway
volume. An authenticated `POST` with `action: "import"` and a `seeds` array
validates agency IDs/passwords and inserts missing records only. Identical imports
are idempotent; a changed original is rejected. Deployment/restarts never
overwrite reviewed or edited drafts. Saves use optimistic version checks in
SQLite transactions; prior versions are recorded in `email_draft_history`.
Restore original affects only the selected email and returns it to needs review.

Copy email includes To, CC, subject and body. Download `.eml` produces a UTF-8
plain-text message with `X-Unsent: 1`, intended for opening as a mail draft.
Export for Dot downloads only explicitly reviewed drafts as JSON, including
recipients, body, agency, preview URL/password and review timestamp. It does not
change their state. Dot can use that file to prepare/send messages and monitor
the sending mailbox for bounces/replies, subject to Paul's instructions in Dot.

This interface does not send email, connect a mailbox, schedule follow-ups,
claim delivery, or mark exports as sent. No email-sending credentials are used.
There are no public endpoints exposing these drafts or passwords.

Historical agency contacts are imported separately into the private
`agency_contacts` table via the staff-only `contacts` action. They appear as
unchecked suggestions and never replace current To/CC selections or message
text. Saving accepts comma/semicolon-separated `Name <email>` entries and
remembers newly added recipients for that agency, even after they are removed
from a particular draft. The heading follows the selected primary recipient.

The primary recipient's full name, role, and email also appear above To and in
the contact list. Promoting a suggested contact updates a greeting that matched
the former recipient. Other personal copy stays intact. Named greeting mismatches
are flagged and block review/export until corrected. Historical nicknames such
as Don/Donald and accented names are accepted. The excluded `demographers.com`
domain is removed from suggestions, unsent selections, and reset copies, and
cannot be re-added through imports or saves.

Staff can record an independently verified Outlook send using `record-sent`
with the reviewed version and receipt. This does not send mail. Repeated recording
of the same receipt is idempotent; sent records are immutable and excluded from
ready exports, with a link to the sent Outlook copy. Delivery and bounces still
need to be checked in the mailbox.

The staff-only `complete-preview` action releases a held draft only after the
agency has verified boundaries, local address lookup, and a ready preview status.
It preserves current recipients and subject, checks the version, records both
originals in history, and leaves the updated email in Needs review. Kern's
December 2026 preview uses the incoming seven trustees and the agency-adopted map,
with address coverage across all five counties.
