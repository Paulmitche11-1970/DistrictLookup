import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { agencySchema, officialSchema } from '../lib/validation';
import { locate } from '../lib/geo';
import type { Content, Address } from '../lib/model';
void test('Kern uses the adopted map, incoming seven trustees, and lookup samples across all five counties', () => {
  const folder = 'data/agencies/kern-community-college-district/';
  const content = JSON.parse(
    readFileSync(folder + 'seed.json', 'utf8'),
  ) as Content;
  const provenance = JSON.parse(
    readFileSync(folder + 'provenance.json', 'utf8'),
  );
  assert.ok(agencySchema.safeParse(content.agency).success);
  assert.equal(content.map.features.length, 7);
  assert.deepEqual(
    content.officials.map((o) => [o.district, o.name]),
    [
      ['1', 'Kyle Carter'],
      ['2', 'Christina Scrivner'],
      ['3', 'Paula Dahl'],
      ['4', 'Dan Diaz'],
      ['5', 'Juan Figueroa, Jr.'],
      ['6', 'Yovani Jimenez'],
      ['7', 'Kay S. Meek'],
    ],
  );
  assert.equal(content.officials[1].title, 'Board Clerk');
  assert.equal(content.officials[6].title, 'Board President');
  for (const o of content.officials) {
    assert.ok(officialSchema.safeParse(o).success, o.name);
    assert.ok(existsSync('public' + o.photo));
    assert.ok(o.bio);
  }
  assert.deepEqual(
    Object.values(
      provenance.boundaryComparison.current.differencesFromApprovedM2,
    ),
    Array(7).fill(0),
  );
  assert.equal(Object.keys(provenance.addressAudit.bySource).length, 5);
  const samples = [
    ...provenance.addressAudit.samples,
    ...provenance.addressAudit.crossCountySamples,
  ] as Address[];
  assert.equal(samples.length, 11);
  for (const a of samples) assert.equal(locate(content.map, a), a.district);
  const addresses = JSON.parse(
    gunzipSync(readFileSync(folder + 'addresses.json.gz')).toString(),
  ) as Address[];
  assert.equal(addresses.length, provenance.addressAudit.acceptedCount);
  assert.equal(new Set(addresses.map((a) => a.id)).size, addresses.length);
  assert.equal(content.officials[2].email, '');
  assert.equal(content.officials[4].email, '');
});
