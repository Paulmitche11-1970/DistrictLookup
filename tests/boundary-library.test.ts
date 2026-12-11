import test from 'node:test';
import assert from 'node:assert/strict';
import {
  boundaryAgencies,
  boundaryFor,
  boundaryDirectoryEntries,
} from '../lib/boundary-catalog';
import { readBoundaryMap } from '../lib/boundary-library';
import { reviewDestination } from '../lib/review-destination';
import { colorFor } from '../lib/model';
import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { locate, normalizeMap } from '../lib/geo';
import type { Address } from '../lib/model';
import { intersect } from '@turf/intersect';
import { area } from '@turf/area';

void test('Laguna Niguel preview map passes import validation and locates every prepared address', async () => {
  const seed = JSON.parse(readFileSync('data/agencies/laguna-niguel/seed.json', 'utf8'));
  const { map, skipped } = normalizeMap(seed.map, 'district', 'laguna-niguel');
  assert.equal(skipped, 0);
  assert.deepEqual(await readBoundaryMap('laguna-niguel'), map);
  const addresses: Address[] = JSON.parse(gunzipSync(readFileSync('data/agencies/laguna-niguel/addresses.json.gz')).toString('utf8'));
  assert.equal(addresses.length, 26928);
  for (const address of addresses) assert.equal(locate(map, address), address.district, address.id);
});

void test('boundary files match the audited district IDs and carry only district geometry', async () => {
  assert.equal(
    new Set(boundaryAgencies.map((a) => a.id)).size,
    boundaryAgencies.length,
  );
  assert.equal(boundaryAgencies.length, 231);
  for (const agency of boundaryAgencies) {
    const map = await readBoundaryMap(agency.id);
    if (!agency.mapAvailable) {
      assert.equal(map, null);
      continue;
    }
    assert.ok(map);
    assert.equal(map.type, 'FeatureCollection');
    assert.deepEqual(
      map.features.map((f) => f.properties.district),
      agency.districts,
      agency.name,
    );
    for (const feature of map.features) {
      assert.deepEqual(Object.keys(feature.properties), ['district']);
      assert.ok(['Polygon', 'MultiPolygon'].includes(feature.geometry.type));
      assert.ok(feature.properties.district.trim());
    }
  }
});
void test('map selection cannot read arbitrary paths', async () => {
  assert.equal(boundaryFor('../instances'), undefined);
  assert.equal(await readBoundaryMap('../../.env.local'), null);
});
void test('Olivehurst uses its parcel-based final plan instead of the misplaced college map', async () => {
  const agency = boundaryFor('olivehurst-public-utility-district');
  assert.ok(agency);
  assert.equal(agency.shapefile, 'OPUD Final Plan Base on Parcels.shp');
  assert.ok(
    agency.bounds && agency.bounds[1] > 38.9 && agency.bounds[3] < 39.2,
  );
  const geo = await readBoundaryMap(agency.id);
  assert.equal(geo?.features.length, 5);
  assert.notEqual(
    agency.mapSha256,
    boundaryFor('mt-san-jacinto-community-college-district')?.mapSha256,
  );
});
void test('school boards stay separate from counties and existing water lookup identity is preserved', () => {
  assert.equal(boundaryFor('napa-county')?.category, 'Counties');
  assert.equal(
    boundaryFor('napa-county-board-of-education')?.category,
    'County education boards',
  );
  assert.equal(
    boundaryDirectoryEntries.filter((a) => a.type === 'schools').length,
    58,
  );
  assert.equal(
    boundaryDirectoryEntries.filter((a) => a.type === 'colleges').length,
    30,
  );
  assert.equal(
    boundaryDirectoryEntries.filter((a) => a.type === 'special').length,
    32,
  );
  assert.equal(
    boundaryDirectoryEntries.filter((a) => a.type === 'cities').length,
    98,
  );
  assert.equal(
    boundaryDirectoryEntries.filter((a) => a.type === 'counties').length,
    13,
  );
  assert.equal(
    boundaryDirectoryEntries.find((a) => a.id === 'midpeninsula-water')
      ?.boundaryId,
    'midpeninsula-water-district',
  );
});
void test('county-clipped education files cannot replace full district maps', async () => {
  for (const id of [
    'north-orange-county-community-college-district',
  ]) {
    assert.equal(await readBoundaryMap(id), null, id);
    assert.ok(boundaryFor(id)?.warnings.some((w) => w.includes('county lines')));
  }
  assert.equal((await readBoundaryMap('cerritos-community-college-district'))?.features.length, 7);
  assert.equal((await readBoundaryMap('riverside-county-board-of-education'))?.features.length, 7);
  assert.equal((await readBoundaryMap('orange-county-office-of-education'))?.features.length, 5);
  assert.match(boundaryFor('orange-county-office-of-education')!.source, /ocvote\.gov/);
});
void test('ABC, Rowland and Fullerton Joint maps retain their Orange County portions and verified address assignments', async () => {
  for (const [id, count] of [
    ['abc-unified-school-district', 7],
    ['rowland-unified-school-district', 5],
    ['fullerton-joint-union-high-school-district', 5],
  ] as const) {
    const map = await readBoundaryMap(id);
    assert.equal(map?.features.length, count);
    const source = JSON.parse(gunzipSync(readFileSync(`data/boundaries/supplemental/${id}-orange-county-fragment.json.gz`)).toString('utf8'));
    for (const fragment of source.features) {
      const target = map!.features.find(f => f.properties.district === fragment.properties.district)!;
      const overlap = intersect({ type: 'FeatureCollection', features: [fragment, target] });
      assert.ok(overlap);
      assert.ok(area(overlap) / area(fragment) > .99999, id + ' must retain its full OC portion');
    }
    const provenance = JSON.parse(readFileSync(`data/agencies/${id}/provenance.json`, 'utf8'));
    const addresses: Address[] = JSON.parse(gunzipSync(readFileSync(`data/agencies/${id}/addresses.json.gz`)).toString('utf8'));
    assert.equal(addresses.length, provenance.addressAudit.acceptedCount);
    for (const address of addresses) assert.equal(locate(map!, address), address.district, address.id);
    if (id !== 'abc-unified-school-district') assert.ok(provenance.addressAudit.byCountySource.oc > 0);
    assert.equal(boundaryFor(id)?.schoolExteriorReview?.verified, false);
  }
});
void test('Cerritos and Riverside full maps retain their Orange County supplemental territory', async () => {
  for (const [id, district] of [['cerritos-community-college-district', '4'], ['riverside-county-board-of-education', '7']]) {
    const map = await readBoundaryMap(id);
    assert.equal(map?.features.length, 7);
    const source = JSON.parse(gunzipSync(readFileSync(`data/boundaries/supplemental/${id}-orange-county-fragment.json.gz`)).toString('utf8'));
    const target = map!.features.find(f => f.properties.district === district)!;
    for (const fragment of source.features) {
      const overlap = intersect({ type: 'FeatureCollection', features: [fragment, target] });
      assert.ok(overlap);
      assert.ok(area(overlap) / area(fragment) > .99999, id + ' must retain its OC portion');
    }
  }
});
void test('boundary review returns to a safe RP-only route after sign-in', () => {
  for (const route of [
    '/admin/boundaries',
    '/admin/boundaries/barstow-community-college-district',
  ]) {
    assert.equal(reviewDestination('rp', route), route);
    assert.equal(reviewDestination('martinez', route), '/martinez');
  }
  for (const route of [
    '//evil.example',
    '/admin/boundaries/../logs',
    '/admin/boundaries/%2f%2fevil',
    '/admin/boundaries/a?next=https://evil.example',
  ])
    assert.equal(reviewDestination('rp', route), '/');
});
void test('lettered and seven/nine-area maps have distinct colors without changing the existing palette', () => {
  assert.equal(colorFor('1'), '#2a808b');
  assert.equal(colorFor('5'), '#b06580');
  assert.equal(new Set('ABCDEFG'.split('').map(colorFor)).size, 7);
  assert.equal(
    new Set(Array.from({ length: 9 }, (_, i) => colorFor(String(i + 1)))).size,
    9,
  );
});

void test('Lowell Joint uses its full adopted five-area map and retains addresses in both counties', async () => {
  const id = 'lowell-joint-school-district';
  const map = await readBoundaryMap(id);
  assert.ok(map);
  assert.deepEqual(map.features.map(f => f.properties.district).sort(), ['1', '2', '3', '4', '5']);
  const audit = JSON.parse(readFileSync(`data/agencies/${id}/provenance.json`, 'utf8')).addressAudit;
  const addresses: (Address & {source: string})[] = JSON.parse(gunzipSync(readFileSync(`data/agencies/${id}/addresses.json.gz`)).toString('utf8'));
  assert.ok(audit.byCountySource.la > 10000);
  assert.ok(audit.byCountySource.oc > 2000);
  assert.equal(addresses.length, audit.acceptedCount);
  for (const address of addresses) assert.equal(locate(map, address), address.district, address.id);
});
