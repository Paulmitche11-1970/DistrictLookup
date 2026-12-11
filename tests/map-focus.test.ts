import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { mapFocusGeometry } from '../lib/map-focus';
import type { DistrictMap } from '../lib/model';

test('San Francisco camera keeps the city readable without changing Farallon or Treasure Island lookup geometry', () => {
  const geo: DistrictMap = JSON.parse(readFileSync('data/agencies/san-francisco/seed.json', 'utf8')).map;
  const original = JSON.stringify(geo);
  const focus = mapFocusGeometry(geo, 'san-francisco');
  const district4 = geo.features.find(f => f.properties.district === '4')!;
  const camera4 = focus.features.find(f => f.properties.district === '4')!;
  assert.equal(district4.geometry.type, 'MultiPolygon');
  assert.ok(JSON.stringify(camera4.geometry).length < JSON.stringify(district4.geometry).length);
  assert.deepEqual(focus.features.find(f => f.properties.district === '6'), geo.features.find(f => f.properties.district === '6'));
  assert.equal(JSON.stringify(geo), original);
  assert.equal(mapFocusGeometry(geo, 'other-agency'), geo);
  assert.equal(mapFocusGeometry(geo, 'san-francisco', {id:'offshore',label:'Farallon Islands',lon:-123,lat:37.7}), geo);
});
