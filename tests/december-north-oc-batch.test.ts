import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { agencySchema, officialSchema } from '../lib/validation';
import { inAgency, photoInScope } from '../lib/agency-scope';
import { clientPreviewPassword } from '../lib/client-preview-token';
import { locate } from '../lib/geo';
import type { Content, Address } from '../lib/model';
const seed = (id: string) =>
  JSON.parse(
    readFileSync('data/agencies/' + id + '/seed.json', 'utf8'),
  ) as Content;
for (const [id, prefix] of [
  ['buena-park', 'BUENAPARK'],
  ['fullerton', 'FULLERTON'],
]) {
  void test(
    id +
      ' incoming council has five district representatives, working addresses and scoped assets',
    () => {
      const content = seed(id);
      const provenance = JSON.parse(
        readFileSync('data/agencies/' + id + '/provenance.json', 'utf8'),
      );
      assert.ok(agencySchema.safeParse(content.agency).success);
      assert.equal(content.officials.length, 5);
      assert.equal(content.map.features.length, 5);
      assert.deepEqual(content.officials.map((o) => o.district).sort(), [
        '1',
        '2',
        '3',
        '4',
        '5',
      ]);
      assert.ok(content.officials.every((o) => o.title === 'Councilmember'));
      assert.equal(clientPreviewPassword(id), prefix + 'Preview');
      for (const official of content.officials) {
        assert.ok(officialSchema.safeParse(official).success, official.name);
        assert.ok(inAgency(id, () => photoInScope(official.photo)));
        assert.ok(existsSync('public' + official.photo));
        assert.ok(official.bio.length > 100);
      }
      for (const address of provenance.addressAudit.samples as Address[])
        assert.equal(locate(content.map, address), address.district);
      assert.equal(provenance.addressAudit.samples.length, 5);
      assert.equal(provenance.countyComparison.changedBetweenDistricts, 0);
      assert.equal(provenance.countyComparison.addressesInRemovedSlivers, 0);
      const addresses = JSON.parse(
        gunzipSync(
          readFileSync('data/agencies/' + id + '/addresses.json.gz'),
        ).toString(),
      ) as Address[];
      assert.equal(addresses.length, provenance.addressAudit.acceptedCount);
      assert.equal(new Set(addresses.map((a) => a.id)).size, addresses.length);
      assert.equal(locate(content.map, { lon: -121.89, lat: 37.33 }), null);
    },
  );
}
void test('Incoming District 5 members replace outgoing officials without invented city emails', () => {
  const buena = seed('buena-park');
  const fullerton = seed('fullerton');
  assert.equal(
    buena.officials.find((o) => o.district === '5')?.name,
    'Brandon Schooner',
  );
  assert.equal(
    fullerton.officials.find((o) => o.district === '5')?.name,
    'Jozef Maldonado',
  );
  assert.equal(
    buena.officials.find((o) => o.district === '1')?.selectionMethod,
    'appointed',
  );
  for (const content of [buena, fullerton]) {
    const incoming = content.officials.find((o) => o.district === '5')!;
    assert.equal(incoming.email, '');
    assert.equal(incoming.website, '');
    assert.ok(incoming.termEnd.startsWith('2030'));
    assert.ok(
      !content.officials.some((o) =>
        ['connor-traut', 'ahmad-zahra'].includes(o.id),
      ),
    );
  }
  assert.equal(
    fullerton.officials.find((o) => o.district === '3')?.termEnd,
    '2030-12',
  );
  assert.equal(
    buena.officials.find((o) => o.district === '2')?.termEnd,
    '2030-11',
  );
});
