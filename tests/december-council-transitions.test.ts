import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { agencySchema, officialSchema } from '../lib/validation';
import { clientPreviewPassword } from '../lib/client-preview-token';
import {
  representativesFor,
  validateRepresentation,
} from '../lib/representation';
import { locate } from '../lib/geo';
import type { Content, Address } from '../lib/model';
const seed = (id: string) =>
  JSON.parse(readFileSync(`data/agencies/${id}/seed.json`, 'utf8')) as Content;
for (const [id, prefix, districts] of [
  ['dana-point', 'DANAPOINT', 5],
  ['la-palma', 'LAPALMA', 5],
  ['placentia', 'PLACENTIA', 5],
  ['stanton', 'STANTON', 4],
  ['lake-forest', 'LAKEFOREST', 5],
  ['mission-viejo', 'MISSIONVIEJO', 5],
  ['los-alamitos', 'LOSALAMITOS', 5],
  ['rancho-santa-margarita', 'RSM', 4],
  ['aliso-viejo', 'ALISOVIEJO', 5],
  ['laguna-hills', 'LAGUNAHILLS', 5],
] as const) {
  void test(`${id}: incoming roster and local address index agree with council geography`, () => {
    const c = seed(id);
    const p = JSON.parse(
      readFileSync(`data/agencies/${id}/provenance.json`, 'utf8'),
    );
    const addresses = JSON.parse(
      gunzipSync(
        readFileSync(`data/agencies/${id}/addresses.json.gz`),
      ).toString(),
    ) as Address[];
    assert.ok(agencySchema.safeParse(c.agency).success);
    validateRepresentation(c);
    assert.equal(c.officials.length, 5);
    assert.equal(c.map.features.length, districts);
    assert.equal(clientPreviewPassword(id), prefix + 'Preview');
    assert.equal(addresses.length, p.addressAudit.acceptedCount);
    assert.equal(new Set(addresses.map((a) => a.id)).size, addresses.length);
    for (const o of c.officials) {
      assert.ok(officialSchema.safeParse(o).success, o.name);
      if (o.photo) assert.ok(existsSync('public' + o.photo));
      assert.ok(o.bio.length > 80);
    }
    for (const a of p.addressAudit.samples as Address[]) {
      assert.ok(a.district);
      assert.equal(locate(c.map, a), a.district);
      assert.equal(
        representativesFor(c, a.district).length,
        id === 'laguna-hills'
          ? ['3', '5'].includes(a.district)
            ? 2
            : 3
          : ['stanton', 'rancho-santa-margarita'].includes(id)
            ? 2
            : 1,
      );
    }
    for (const disputed of p.addressDisagreements) {
      assert.ok(
        !addresses.some(
          (a) =>
            Math.abs(a.lon - disputed.lon) < 1e-7 &&
            Math.abs(a.lat - disputed.lat) < 1e-7,
        ),
      );
    }
    assert.equal(
      p.addressDisagreements.length,
      id === 'dana-point' ? 4 : id === 'lake-forest' ? 1 : 0,
    );
  });
}
void test('Laguna Hills keeps the continuing at-large members visible throughout its district transition', () => {
  const c = seed('laguna-hills');
  for (const district of ['3', '5']) {
    assert.equal(c.districtElections?.[district].status, 'transition');
    assert.equal(c.districtElections?.[district].firstElection, '2028-11');
    assert.deepEqual(
      representativesFor(c, district).map((o) => o.name),
      ['Don Caskey', 'Jared Mathis'],
    );
    assert.ok(!c.officials.some((o) => o.district === district));
  }
  assert.deepEqual(
    representativesFor(c, '1').map((o) => o.name),
    ['Harry Huggins', 'Don Caskey', 'Jared Mathis'],
  );
  assert.deepEqual(
    representativesFor(c, '4').map((o) => o.name),
    ['Scott Miller', 'Don Caskey', 'Jared Mathis'],
  );
  assert.equal(
    c.officials.find((o) => o.district === '2')?.selectionMethod,
    'appointed',
  );
});
void test('Aliso Viejo preserves the partial District 3 term and uncontested District 4 appointment', () => {
  const c = seed('aliso-viejo');
  assert.equal(
    c.officials.find((o) => o.district === '3')?.name,
    'Marie Tsasaan',
  );
  assert.equal(c.officials.find((o) => o.district === '3')?.termEnd, '2028-11');
  assert.equal(
    c.officials.find((o) => o.district === '4')?.selectionMethod,
    'appointed',
  );
  assert.equal(c.officials.find((o) => o.district === '4')?.termEnd, '2030-11');
  assert.equal(c.officials.filter((o) => o.district === null).length, 0);
});
void test('La Palma completes district transition while Stanton retains the citywide mayor', () => {
  const palma = seed('la-palma');
  assert.deepEqual(
    palma.officials
      .map((o) => o.district)
      .sort((a, b) => (a || '').localeCompare(b || '')),
    ['1', '2', '3', '4', '5'],
  );
  assert.equal(
    palma.officials.find((o) => o.district === '2')?.name,
    'Andrew Kim',
  );
  assert.equal(
    palma.officials.find((o) => o.district === '4')?.name,
    'Mary Paningsoro',
  );
  const stanton = seed('stanton');
  assert.deepEqual(
    representativesFor(stanton, '1').map((o) => o.name),
    ['Thomas M. Frazier', 'David J. Shawver'],
  );
  assert.deepEqual(
    representativesFor(stanton, '3').map((o) => o.name),
    ['Marlon-Ray Velasco', 'David J. Shawver'],
  );
  assert.equal(
    stanton.officials.find((o) => o.district === null)?.title,
    'Mayor',
  );
  assert.equal(
    seed('placentia').officials.find((o) => o.district === '2')?.name,
    'Matt Waugh',
  );
  for (const o of seed('dana-point').officials.filter((o) =>
    ['1', '2', '3'].includes(o.district || ''),
  )) {
    assert.equal(o.selectionMethod, 'appointed');
    assert.ok(o.termEnd.startsWith('2030'));
  }
});
void test('Lake Forest uses the incoming five district representatives without an extra mayor seat', () => {
  const c = seed('lake-forest');
  assert.equal(c.officials.filter((o) => o.district === null).length, 0);
  assert.equal(c.officials.find((o) => o.district === '3')?.name, 'Tom Grable');
  assert.equal(
    c.officials.find((o) => o.district === '4')?.name,
    'Amy Stevens',
  );
  assert.ok(c.officials.every((o) => o.photo));
  for (const o of c.officials) {
    assert.ok(
      o.termEnd.startsWith(
        ['2', '3', '4'].includes(o.district || '') ? '2030' : '2028',
      ),
    );
  }
});
void test('Mission Viejo preserves the two-year 2026 terms for Districts 2 and 4', () => {
  const c = seed('mission-viejo');
  assert.deepEqual(
    c.officials.map((o) => o.name),
    [
      'Bob Ruesch',
      'Saga Conroy',
      'Bryan Zahn',
      'James Morrison',
      'Steven Thornton',
    ],
  );
  for (const o of c.officials) {
    assert.ok(o.district);
    assert.equal(representativesFor(c, o.district).length, 1);
    assert.equal(
      o.termEnd,
      ['2', '4'].includes(o.district) ? '2028-12' : '2030-12',
    );
  }
});
void test('Rancho Santa Margarita completes district transition and retains its elected citywide mayor', () => {
  const c = seed('rancho-santa-margarita');
  assert.deepEqual(
    representativesFor(c, '1').map((o) => o.name),
    ['Josh Bastian', 'L. Anthony Beall'],
  );
  assert.equal(
    c.officials.find((o) => o.district === null)?.termEnd,
    '2028-11',
  );
  assert.equal(c.officials.find((o) => o.district === '3')?.termEnd, '2028-11');
  for (const o of c.officials.filter((o) =>
    ['1', '2', '4'].includes(o.district || ''),
  ))
    assert.equal(o.termEnd, '2030-11');
  const los = seed('los-alamitos');
  assert.equal(
    los.officials.find((o) => o.district === '4')?.termEnd,
    '2030-11',
  );
  assert.equal(
    los.officials.find((o) => o.district === '5')?.termEnd,
    '2030-11',
  );
});
