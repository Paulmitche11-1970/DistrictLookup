import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { instanceFor } from '../lib/instances';
import { boundaryDirectoryEntries } from '../lib/boundary-catalog';
import { locate, normalizeMap } from '../lib/geo';
import { officialSchema, agencySchema } from '../lib/validation';
import {
  representativesFor,
  validateRepresentation,
} from '../lib/representation';
import { inAgency, photoInScope } from '../lib/agency-scope';
import type { Content, Address } from '../lib/model';

const priorities = [
  'san-jose-evergreen',
  'barstow-college',
  'placer-union-high-school',
  'california-city',
  'olivenhain-water',
  'galt',
  'petaluma',
];
const load = (id: string) =>
  JSON.parse(readFileSync(`data/agencies/${id}/seed.json`, 'utf8')) as Content;
for (const id of priorities) {
  void test(`${id}: complete scoped package with matching district geometry and address assignments`, () => {
    const instance = instanceFor(id)!;
    assert.ok(instance);
    assert.equal(instance.addressMode, 'local');
    const content = load(id);
    agencySchema.parse(content.agency);
    validateRepresentation(content);
    const map = normalizeMap(content.map, 'district', id).map;
    assert.equal(map.features.length, instance.districtCount);
    assert.equal(content.officials.filter(o => !o.vacant).length, instance.officialCount);
    for (const official of content.officials) {
      officialSchema.parse(official);
      assert.ok(inAgency(id, () => photoInScope(official.photo)));
      if (official.vacant) {
        assert.equal(official.photo, '', 'A vacancy must not retain an outgoing portrait');
        assert.ok(official.staffEmail || content.agency.contactEmail, 'Vacancies retain an agency contact');
      } else assert.ok(official.photo && existsSync('public' + official.photo));
    }
    assert.ok(existsSync('public' + instance.logo));
    const addresses = JSON.parse(
      gunzipSync(
        readFileSync(`data/agencies/${id}/addresses.json.gz`),
      ).toString(),
    ) as Address[];
    assert.ok(addresses.length > 1000, 'Real address coverage required');
    assert.equal(new Set(addresses.map((a) => a.id)).size, addresses.length);
    const counts: Record<string, number> = {};
    for (const a of addresses) {
      assert.equal(locate(map, a), a.district, a.id);
      assert.ok(a.city && a.label);
      assert.ok(
        Object.keys(a).every((k) =>
          ['id', 'label', 'lon', 'lat', 'city', 'zip', 'district'].includes(k),
        ),
      );
      counts[a.district!] = (counts[a.district!] || 0) + 1;
    }
    for (const f of map.features) assert.ok(counts[f.properties.district] > 0);
    assert.equal(locate(map, { lon: 0, lat: 0 }), null);
  });
}
void test('Incoming Galt and California City boards show district members alongside continuing at-large members', () => {
  for (const id of ['galt', 'california-city']) {
    const content = load(id);
    const atLarge = content.officials.filter(o => o.district === null);
    assert.equal(atLarge.length, id === 'galt' ? 2 : 3);
    for (const f of content.map.features) {
      const district = f.properties.district;
      const electedDistrict = (id === 'galt' ? ['1','3','5'] : ['1','3']).includes(district);
      assert.equal(content.districtElections?.[district].status, electedDistrict ? 'district' : 'transition');
      const representatives = representativesFor(content, district);
      assert.equal(representatives.length, atLarge.length + Number(electedDistrict));
      for (const official of atLarge) assert.ok(representatives.some(o => o.id === official.id));
      assert.ok(representatives.filter(o => o.district !== null).every(o => o.district === district));
    }
  }
});
void test('Placer Union has four elected area trustees and a vacancy after the provisional appointment was vacated', () => {
  const content = load('placer-union-high-school');
  assert.ok(content.officials.every(o => o.district !== null));
  assert.equal(representativesFor(content, '1').length, 1);
  assert.equal(representativesFor(content, '5').length, 0);
  assert.equal(representativesFor(content, '2')[0].name, 'Kim Barry');
  assert.equal(representativesFor(content, '3')[0].name, 'Jessica Spaid');
  assert.equal(representativesFor(content, '4')[0].name, 'Emerson Lake');
  assert.equal(content.officials.find(o => o.district === '5')?.vacant, true);
  assert.ok(!content.officials.some(o => ['Tom Duncan','Carleton Copa','David Underwood'].includes(o.name)));
});
void test('Known term years remain editable without inventing a month', () => {
  const official = load('barstow-college').officials[0];
  for (const termEnd of ['2026', '2028-11', ''])
    assert.ok(officialSchema.safeParse({ ...official, termEnd }).success);
  for (const termEnd of ['2026-13', '2026-00', '26', '2028-1'])
    assert.ok(!officialSchema.safeParse({ ...official, termEnd }).success);
});
void test('Boundary directory uses the same identities as newly activated college and board pages', () => {
  for (const id of priorities.filter(
    (id) => !['galt', 'california-city'].includes(id),
  )) {
    assert.equal(boundaryDirectoryEntries.filter((a) => a.id === id).length, 1);
  }
});
