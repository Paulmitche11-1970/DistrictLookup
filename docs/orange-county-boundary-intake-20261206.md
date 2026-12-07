# Orange County boundary intake â€” December 6, 2026

Inspected the user-supplied ZIP files without changing the originals. These are boundary candidates, not completed lookup sites. Internal district identifiers are parsed from the `District` field. Each file is reprojected using its own `.prj`; the collection mixes Web Mercator and NAD83 geographic coordinates.

The city file contains 133 districts/wards covering 26 cities. The eight absent cities are Brea, Fountain Valley, Huntington Beach, La Habra, Laguna Beach, Laguna Woods, Villa Park and Yorba Linda. They have citywide election systems. Newport Beach is a special case: its seven residence districts are present, but its council is elected citywide.

The city metadata records a February 20, 2026 processing date. On December 6, all six Orange County ZIPs were downloaded again from the [OC Registrar download page](https://ocvote.gov/bin/maps/shapefiles/) and matched the supplied files exactly by SHA-256. Metadata processing dates do not establish that a newer file exists. See regional-boundary-review-20261206.html for the completed RP comparisons and cross-county checks.

The five education ZIP files contain 171 records representing 35 distinct named agencies. Several records cover only the Orange County portion of cross-county agencies. The college file also contains a Riverside County Office of Education row; it is excluded from the college queue.

## Inventory

### OC Board_of_Education.zip

6 records; source CRS ('EPSG', '4269'); latest recorded processing 20240725. Invalid geometry records: 0.

| Agency | District labels | Intake status |
|---|---|---|
| Orange County Board of Education | 1, 2, 3, 4, 5 | labels-present; requires agency validation |
| Riverside County Office of Education | 7 | cross-county coverage review required |

### OC Community_College_Subdistrict.zip

28 records; source CRS ('EPSG', '4269'); latest recorded processing 20240725. Invalid geometry records: 1.

| Agency | District labels | Intake status |
|---|---|---|
| Cerritos Community College District | 4 | cross-county coverage review required |
| Coast Community College District | 1, 2, 3, 4, 5 | labels-present; requires agency validation |
| North Orange County Community College District | 1, 2, 3, 4, 5, 6, 7 | labels-present; requires agency validation |
| Rancho Santiago Community College District | 1, 2, 3, 4, 5, 6, 7 | labels-present; requires agency validation |
| Riverside County Office of Education | 7 | misclassified source row; excluded from college queue |
| South Orange County Community College District | 1, 2, 3, 4, 5, 6, 7 | labels-present; requires agency validation |

### OC Elementary_School_Subdistrict.zip

59 records; source CRS ('EPSG', '3857'); latest recorded processing 20260723. Invalid geometry records: 0.

| Agency | District labels | Intake status |
|---|---|---|
| Anaheim Elementary School District | 1, 2, 3, 4, 5 | labels-present; requires agency validation |
| Buena Park School District | 1, 2, 3, 4, 5 | labels-present; requires agency validation |
| Centralia School District | 1, 2, 3, 4, 5 | labels-present; requires agency validation |
| Cypress School District | A, B, C, D, E | labels-present; requires agency validation |
| Fullerton School District | 1, 2, 3, 4, 5 | labels-present; requires agency validation |
| Huntington Beach City School District | 1, 2, 3, 4, 5 | labels-present; requires agency validation |
| La Habra City School District | 1, 2, 3, 4, 5 | labels-present; requires agency validation |
| Lowell Joint School District | 1, 2, 4, 5 | cross-county coverage review required |
| Magnolia School District | 1, 2, 3, 4, 5 | labels-present; requires agency validation |
| Ocean View School District | 1, 2, 3, 4, 5 | labels-present; requires agency validation |
| Savanna School District | 1, 2, 3, 4, 5 | labels-present; requires agency validation |
| Westminster School District | 1, 2, 3, 4, 5 | labels-present; requires agency validation |

### OC High_School_Subdistrict.zip

15 records; source CRS ('EPSG', '4269'); latest recorded processing 20240725. Invalid geometry records: 1.

| Agency | District labels | Intake status |
|---|---|---|
| Anaheim Union High School District | 1, 2, 3, 4, 5 | labels-present; requires agency validation |
| Fullerton Joint Union High School District | 1, 2, 3, 4, 5 | cross-county coverage review required |
| Huntington Beach Union High School District | 1, 2, 3, 4, 5 | labels-present; requires agency validation |

### OC Unified_School_Subdistrict.zip

63 records; source CRS ('EPSG', '4269'); latest recorded processing 20240725. Invalid geometry records: 0.

| Agency | District labels | Intake status |
|---|---|---|
| ABC Unified School District | 7 | cross-county coverage review required |
| Brea Olinda Unified School District | 1, 2, 3, 4, 5 | labels-present; requires agency validation |
| Capistrano Unified School District | 1, 2, 3, 4, 5, 6, 7 | labels-present; requires agency validation |
| Garden Grove Unified School District | 1, 2, 3, 4, 5 | labels-present; requires agency validation |
| Irvine Unified School District | 1, 2, 3, 4, 5 | labels-present; requires agency validation |
| Los Alamitos Unified School District | 1, 2, 3, 4, 5 | cross-county coverage review required |
| Newport-Mesa Unified School District | 1, 2, 3, 4, 5, 6, 7 | labels-present; requires agency validation |
| Orange Unified School District | 1, 2, 3, 4, 5, 6, 7 | labels-present; requires agency validation |
| Placentia-Yorba Linda Unified School District | 1, 2, 3, 4, 5 | labels-present; requires agency validation |
| Rowland Unified School District | 5 | cross-county coverage review required |
| Saddleback Valley Unified School District | 1, 2, 3, 4, 5 | labels-present; requires agency validation |
| Santa Ana Unified School District | 1, 2, 3, 4, 5 | labels-present; requires agency validation |
| Tustin Unified School District | 1, 2, 3, 4, 5 | labels-present; requires agency validation |

### Orange County City_Subdistrict.zip

133 records; source CRS ('EPSG', '3857'); latest recorded processing 20260220. Invalid geometry records: 0.

| Agency | District labels | Intake status |
|---|---|---|
| Aliso Viejo | 1, 2, 3, 4, 5 | labels-present; requires agency validation |
| Anaheim | 1, 2, 3, 4, 5, 6 | labels-present; requires agency validation |
| Buena Park | 1, 2, 3, 4, 5 | labels-present; requires agency validation |
| Costa Mesa | 1, 2, 3, 4, 5, 6 | labels-present; requires agency validation |
| Cypress | 1, 2, 3, 4, 5 | labels-present; requires agency validation |
| Dana Point | 1, 2, 3, 4, 5 | labels-present; requires agency validation |
| Fullerton | 1, 2, 3, 4, 5 | labels-present; requires agency validation |
| Garden Grove | 1, 2, 3, 4, 5, 6 | labels-present; requires agency validation |
| Irvine | 1, 2, 3, 4, 5, 6 | labels-present; requires agency validation |
| La Palma | 1, 2, 3, 4, 5 | labels-present; requires agency validation |
| Laguna Hills | 1, 2, 3, 4, 5 | labels-present; requires agency validation |
| Laguna Niguel | 1, 2, 3, 4, 5 | labels-present; requires agency validation |
| Lake Forest | 1, 2, 3, 4, 5 | labels-present; requires agency validation |
| Los Alamitos | 1, 2, 3, 4, 5 | labels-present; requires agency validation |
| Mission Viejo | 1, 2, 3, 4, 5 | labels-present; requires agency validation |
| Newport Beach | 1, 2, 3, 4, 5, 6, 7 | labels-present; requires agency validation |
| Orange | 1, 2, 3, 4, 5, 6 | labels-present; requires agency validation |
| Placentia | 1, 2, 3, 4, 5 | labels-present; requires agency validation |
| Rancho Santa Margarita | 1, 2, 3, 4 | labels-present; requires agency validation |
| San Clemente | 1, 2, 3, 4 | labels-present; requires agency validation |
| San Juan Capistrano | 1, 2, 3, 4, 5 | labels-present; requires agency validation |
| Santa Ana | 1, 2, 3, 4, 5, 6 | labels-present; requires agency validation |
| Seal Beach | 1, 2, 3, 4, 5 | labels-present; requires agency validation |
| Stanton | 1, 2, 3, 4 | labels-present; requires agency validation |
| Tustin | 1, 2, 3, 4 | labels-present; requires agency validation |
| Westminster | 1, 2, 3, 4 | labels-present; requires agency validation |

Two shapes need geometry review: North Orange County Community College Area 3 and Fullerton Joint Union High School Area 3. They are held as candidates.

## Next steps

1. Compare each candidate to the agency-adopted map and current election sequence.
2. Obtain complete cross-county maps, especially Cerritos, ABC, Rowland and Lowell Joint; Lowell Joint is missing Area 3 in this file.
3. Verify full extent even when all trustee labels appear, including Fullerton Joint Union and Los Alamitos Unified.
4. Match current trustees and continuing at-large members, then add address coverage, branding and portraits.
5. Keep unverified boundary candidates out of the shareable-preview count.
