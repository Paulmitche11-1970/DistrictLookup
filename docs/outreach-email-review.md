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
