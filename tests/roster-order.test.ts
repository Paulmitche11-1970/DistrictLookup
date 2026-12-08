import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import type { Content } from '../lib/model';
import {
  rosterOfficials,
  rosterSeatLabel,
  leadershipTitle,
} from '../lib/roster-order';
import { representativesFor } from '../lib/representation';
import { agencySchema } from '../lib/validation';

const fixture = () =>
  JSON.parse(
    readFileSync(
      'data/agencies/alameda-county-board-of-education/seed.json',
      'utf8',
    ),
  ) as Content;
void test('Default roster and headings retain district order; title ordering does not mutate stored content', () => {
  const content = fixture();
  assert.deepEqual(
    rosterOfficials(content).map((o) => o.district),
    ['1', '2', '3', '4', '5', '6', '7'],
  );
  assert.equal(
    rosterSeatLabel(content.officials[6], content.agency, true),
    'Trustee Area 7',
  );
  content.agency.officialSort = 'title-district';
  assert.deepEqual(
    rosterOfficials(content).map((o) => o.district),
    ['7', '4', '2', '1', '3', '5', '6'],
  );
  assert.equal(
    rosterSeatLabel(content.officials[6], content.agency, true),
    'Board President — Trustee Area 7',
  );
  assert.equal(
    rosterSeatLabel(content.officials[0], content.agency, true),
    'Trustee Area 1',
  );
  assert.deepEqual(
    content.officials.map((o) => o.district),
    ['1', '2', '3', '4', '5', '6', '7'],
  );
  assert.equal(representativesFor(content, '1')[0].district, '1');
  content.agency.officialSort = 'district';
  assert.equal(rosterOfficials(content)[0].district, '1');
});
void test('Additional officer titles rank correctly; former titles are not officers; numeric and alphabetic district ties sort naturally', () => {
  const content = fixture();
  content.agency.officialSort = 'title-district';
  content.officials = ['10', '2', 'A', 'B'].map((district, i) => ({
    ...content.officials[0],
    id: String(i),
    district,
    title: 'Trustee',
  }));
  content.officials[2].additionalTitles = ['Board Vice-President / Clerk'];
  content.officials[3].title = 'Past President';
  assert.equal(
    leadershipTitle(content.officials[2]),
    'Board Vice-President / Clerk',
  );
  assert.equal(leadershipTitle(content.officials[3]), undefined);
  assert.deepEqual(
    rosterOfficials(content).map((o) => o.district),
    ['A', '2', '10', 'B'],
  );
});
void test('Sorting preserves hidden mayors, vacant seats and transitioning district exclusions', () => {
  const content = fixture();
  content.agency.kind = 'city';
  content.agency.districtLabel = 'District';
  content.agency.officialSort = 'title-district';
  content.officials[6].vacant = true;
  content.officials.push({
    ...content.officials[0],
    id: 'mayor',
    district: null,
    title: 'Mayor',
  });
  content.districtElections = { '2': { status: 'transition' } };
  content.agency.showMayor = true;
  const mayor = rosterOfficials(content)[0];
  assert.equal(mayor.id, 'mayor');
  assert.equal(
    rosterSeatLabel(mayor, content.agency, true),
    'Mayor — At Large',
  );
  assert.ok(!rosterOfficials(content).some((o) => o.district === '2'));
  assert.equal(rosterOfficials(content).at(-1)?.district, '7');
  content.agency.showMayor = false;
  assert.ok(!rosterOfficials(content).some((o) => o.id === 'mayor'));
});
void test('Agency editor accepts both ordering settings and old agencies without a setting', () => {
  const agency = fixture().agency;
  for (const officialSort of [undefined, 'district', 'title-district'] as const)
    assert.equal(
      agencySchema.parse({ ...agency, officialSort }).officialSort,
      officialSort,
    );
  assert.equal(
    agencySchema.safeParse({ ...agency, officialSort: 'invalid' }).success,
    false,
  );
});
