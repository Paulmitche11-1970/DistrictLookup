# December 6, 2026 agency preview batch

Three additional agencies have functional, editable client previews. They use the shared four layouts, local address search, street/satellite basemaps, internal biography pages, scoped preview editor, reset, and board transition tools. These are agency-review previews; registration does not indicate agency approval for a resident launch.

| Agency | Districts / zones | Searchable addresses | Portraits | Sending link |
| --- | ---: | ---: | ---: | --- |
| Santa Rosa | 7 | 80,227 | 7 | https://wheresmydistrict.com/preview/santa-rosa |
| Imperial County | 5 | 59,970 | 5 | https://wheresmydistrict.com/preview/imperial-county |
| Coastside County Water District | 5 | 7,702 | 0 | https://wheresmydistrict.com/preview/coastside-county-water-district |

Each `data/agencies/<id>/provenance.json` records public sources, filtering, excluded addresses, boundary checks and remaining work. `status.json` explicitly distinguishes client preview readiness from public launch approval. Preview passwords are managed by the existing server-side credential configuration and visible to RP staff in Sending Links.

## Source decisions and launch follow-up

- **Santa Rosa:** selected the city's current published council GIS. Its GeoJSON export contains malformed nested rings; reconstruction from native projected ESRI rings reproduces the city's district areas within 0.1 square feet. All imported points are assigned to one district using this map and pass the application's topology and lookup checks. Address records were filtered to `AddressType = 'MAI'`; other types, outside points and duplicates were excluded. The service has no published coded-value domain. Current council names, district assignments and officer titles were checked against the city website on December 6; confirm the December transition before public launch. Extended biographies remain optional.
- **Imperial County:** retained the valid RP Final Plan 3a shapefile. The county's linked GIS has small overlaps and boundary differences (up to approximately 63 meters). Every searchable address must resolve uniquely to the same district in both maps; six disagreeing/ambiguous points were excluded. Obtain agency confirmation of the map before resident launch. Public county situs records provide the address locations; no parcel ownership, valuation, voter or household data is retained. Term dates and extended biographies remain to be supplied. Peggy Price's current Chairwoman title is included.
- **Coastside Water:** the RP shapefile matches the final approved interactive map linked by the district. County address points were filtered to its five election zones. The current district board page supplies names, zones and business emails. No individual headshots were available there, so photo display is off. **Before outreach after December 8:** confirm the swearing-in of Joey P. Silva in place of Bob Feldman, the new terms for David Dickson and Chris Mickelsen, and the board's officer selections. The December 8 agenda is recorded in provenance. Do not guess the incoming member's email or officer titles. Term-date display is off until confirmed.

## Validation

- 109 unit tests pass, including strict point-in-polygon checks for every address in these three new snapshots, map topology, roster/seat consistency, assets and source provenance.
- 715 HTTP checks pass across all 22 registered instances (21 real agencies plus Arpeeville): preview passwords, four layouts, biography editing, image uploads, restoration, conflicts, CSRF, agency isolation and denied live publication.
- Production build, TypeScript and focused lint pass.
- Browser checks cover all four layouts and the editor for each new agency, a lookup from each district, internal profile pages, mobile width, and actual rendered screenshot cards.

## Next queue

Continue with school/college/special-district boundary packages and the staged candidates. Napa County remains held for overlapping published geometry. Sequoia Healthcare remains held for conflicting Zone E roster information. Belmont–Redwood Shores requires reconciliation of the Area 5 appointment and the old at-large roster with the current map/election transition. Do not mark those sources ready merely because a shapefile exists.
