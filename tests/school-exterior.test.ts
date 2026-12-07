import test from 'node:test';
import assert from 'node:assert/strict';
import { boundaryFor } from '../lib/boundary-catalog';
import { hasVerifiedSchoolExterior } from '../lib/boundary-model';

void test('CA Official confirms only a verified matching K-12 footprint and is invalidated by map changes', () => {
  const verified=boundaryFor('central-unified-school-district')!;
  assert.equal(hasVerifiedSchoolExterior(verified),true);
  assert.equal(hasVerifiedSchoolExterior({...verified,mapSha256:'changed'}),false);
  assert.equal(hasVerifiedSchoolExterior({...verified,category:'County education boards'}),false);
  assert.equal(hasVerifiedSchoolExterior({...verified,mapAvailable:false}),false);
  assert.equal(hasVerifiedSchoolExterior(boundaryFor('lowell-joint-school-district')!),false);
  assert.equal(hasVerifiedSchoolExterior(boundaryFor('belmont-redwood-shores-school-district')!),false);
});
