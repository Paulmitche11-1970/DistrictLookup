<!-- BEGIN:nextjs-agent-rules -->

# This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

## Agency reporting conventions requested by Paul

Use `★ CA Official` beside a K-12 school district in project summaries only when
`hasVerifiedSchoolExterior` confirms the currently selected map against the
user-supplied CDE DistrictAreas2526 source. The recorded test uses a 5-meter
geometric tolerance and at least 99.9% footprint overlap. The badge confirms
the complete exterior, not internal trustee boundaries. A changed map hash
invalidates the badge. Include pending comparisons without a star; do not
treat a failed strict comparison alone as proof that an election plan is wrong.

Do not use the Foundation community college extent layer as authoritative;
Paul reports known errors. Prefer agency/registrar adopted maps. Preserve and
include cross-county portions, specifically the OC fragments of Cerritos CCD
Area 4 and Riverside County Board of Education Area 7. OC BOE uses the current
Registrar map linked by ocbe.us, not earlier RP litigation alternatives.

## Agency outreach voice requested by Paul

Write client emails around the agency's needs, residents' experience, useful
choices, and next steps. Personalize with the agency name, its elected body,
and established relationship. Do not describe internal development work as a
selling point: county-edge handling, shapefile reconciliation, geometry cleanup,
data sourcing, and routine validation belong in internal notes. Agencies expect
their full territory to be included. Mention a technical issue only when it is
part of the client's own conversation or affects a decision they need to make.
Retain useful resident-facing distinctions such as district and at-large
representation. Preserve Paul's edited greetings, recipients, terms, and other
copy when applying a specific correction; never regenerate or resend an edited
message as part of a template update.

Use prior-client follow-up language only with recorded evidence: Paul's confirmed
client list, completed RP project deliverables, a contract, working correspondence,
or an agency source naming RP. A folder name or Foundation contact alone does not
establish a client relationship. A former agency client also does not establish
that Paul personally knows the current recipient. When the relationship is
unconfirmed, use an introduction and do not imply RP created that agency's maps.
For community colleges being introduced to RP, explain Paul's stated experience
working with the Community College League and the Foundation for California
Community Colleges over the past two redistricting cycles, then explain the
resident benefit: finding their district, their representative, and contact
information. Apply this to new/unreviewed copy; preserve Paul's edited drafts.

For recent districting clients, tailor outreach to their actual election phase.
After their first district election, ask how the changeover went and explain
how the lookup shows district representatives alongside continuing at-large
members. Confirm the first-election year, district numbers, continuing terms,
and any separately elected at-large mayor. Do not count an unfilled at-large
seat as a person, describe unopposed appointments as contested wins, or say a
future first election already happened. A permanent mixed system is not a
districting transition. Use agency-specific notes in `data/agency-email-notes.json`
for new drafts, preserving saved user edits and Ready/Sent states.

Use Paul's December 16 outreach signature on all new and unsent emails:
`Thanks,` followed by a blank line, `Paul Mitchell`,
`Owner, Redistricting Partners`, and `(916) 612-8686`, each on its own line.
Signature-only updates preserve all other copy and recipients; sent messages
remain immutable.
