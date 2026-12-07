# Agency preview expansion — December 6, 2026, second batch

Three additional agency previews bring the registered total to 25 instances: 24 real agencies and Arpeeville. They are ready for client review, subject to the launch checks below. Existing published agency content is not overwritten.

| Agency | Sending link | Password | Areas | Searchable addresses | Photos |
|---|---|---|---:|---:|---:|
| Belmont–Redwood Shores School District | https://wheresmydistrict.com/preview/belmont-redwood-shores-school-district | BRSSDPreview | 5 | 15,534 | 5 of 5 |
| San Mateo County Harbor District | https://wheresmydistrict.com/preview/san-mateo-county-harbor-district | SMHARBORPreview | 5 | 256,405 | 5 of 5 |
| Montara Water & Sanitary District | https://wheresmydistrict.com/preview/montara-water-and-sanitary-district | MWSDPreview | 5 | 2,534 | 0 of 5; photos off |

Each package includes four layouts, actual gallery screenshots, an agency logo, current agency-published contact information, internal biography pages, street/satellite views, and the shared preview editor with restore-to-default. Passwords are case-sensitive and grant access only to that agency's preview, not live administration.

## Data and representation

- BRSSD: RP final Plan E.1 matches the district-linked final map to floating-point precision. Anne Dang represents Area 2 and Shelley Tang represents Area 4. David Koss, April Northrup and Jackee Bruno remain at large in the agency-published roster. Brief biographies were paraphrased from the official board page; Shelley's email was corrected against the county roster.
- Harbor: RP final Plan E has valid, nonoverlapping geometry. Labels and major divisions visually agree with the PDF currently linked by the agency; this is not a coordinate-exact comparison. All five commissioners have verified district assignments, current titles, contacts and official portraits. George Domurat, Tom Mattusch and Virginia Chang Kiraly have brief sourced biographies; the other two have editable biography placeholders. Shared terminology now supports Board of Harbor Commissioners and commissioner without changing other agencies' labels.
- Montara: RP's final D2B has valid, nonoverlapping geometry. Its linked RP webmap differs by 107.28 square meters in Division 2; all 2,534 accepted addresses return the same division in both copies. Kathryn Slater-Carter represents Division 2; Cid Young represents Division 4. Scott Boyd, Bill Softky and appointed director Leah Champion are currently published as continuing at-large directors. All three appear for every resident, alongside the district director where applicable.
- Address source for all three: San Mateo County's public master address layer, https://gis.smcgov.org/maps/rest/services/Common/SMC_GIS/FeatureServer/0. Only address labels, locality, ZIP, coordinates, source IDs and district assignments are retained. Downloads were checked against the complete source ID set; ambiguous, out-of-boundary and conflicting duplicate points were excluded. Every accepted address was rechecked using the application's own lookup logic.

## Human launch checklist

1. BRSSD: confirm the incoming board's December 14 installation and officer selections, then publish the new Areas 1, 3 and 5 roster. Do not relabel continuing at-large members prematurely.
2. Harbor and Montara: confirm the installed December 2026 membership and current officer titles. Obtain agency sign-off on the saved final boundaries.
3. Montara: request headshots and optional biographies. Its preview works with photo display off.

No agency is marked as approved for public launch merely because a preview is working. Per-agency `status.json` and `provenance.json` retain the remaining checks and source evidence.

## Verification

- Production build and TypeScript compilation pass; changed TypeScript files pass lint.
- 113 unit tests pass, including every new address and the two mixed-representation boards.
- 811 disposable-database HTTP checks pass across all 25 agencies: passwords, four layouts, bios, upload, reset, concurrent edits, cross-origin protections, tenant isolation and denial of live publication.
- Browser checks pass for all four layouts and the editor, all five areas per agency, internal profiles and mobile width. Interactive address selection shows a map pin and satellite tiles load.
- Existing agency records are left intact. Browser edit tests use a disposable database; production verification is read-only apart from preview sign-in.

## Next queue and incoming files

Cabrillo remains in source review: RP's final map and the current county GIS differ materially at some boundaries, and the county layer contains a small overlap. Sequoia Healthcare remains in roster review: November records identify a proposed new Zone E member, but its public board page still lists only four directors. Neither is promoted from these incomplete checks.

The newly supplied Orange County files have been inventoried separately in `orange-county-boundary-intake-20261206.md` and its JSON companion. They add 26 city boundary candidates and 35 named education agencies, with cross-county fragments, a misclassified record and two geometry issues explicitly identified. These intake counts are not counted as working previews.
