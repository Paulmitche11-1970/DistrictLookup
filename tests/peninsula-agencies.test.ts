import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { instanceFor } from '../lib/instances';
import { agencyLabels } from '../lib/agency-labels';
import { locate, normalizeMap } from '../lib/geo';
import { agencySchema, officialSchema } from '../lib/validation';
import {
  representativesFor,
  validateRepresentation,
} from '../lib/representation';
import {
  clientPreviewPassword,
  matchesClientPreviewPassword,
} from '../lib/client-preview-token';
import type { Content, Address } from '../lib/model';

const agencies = [
  {
    id: 'belmont-redwood-shores-school-district',
    count: 15534,
    prefix: 'BRSSD',
    mixed: false,
  },
  {
    id: 'san-mateo-county-harbor-district',
    count: 256405,
    prefix: 'SMHARBOR',
    mixed: false,
  },
  {
    id: 'montara-water-and-sanitary-district',
    count: 2534,
    prefix: 'MWSD',
    mixed: false,
  },
];
void test('Harbor commissioners use their agency terminology in every shared layout', () => {
  const labels = agencyLabels(instanceFor('san-mateo-county-harbor-district'));
  assert.equal(labels.body, 'Board of Harbor Commissioners');
  assert.equal(labels.member, 'commissioner');
  assert.equal(labels.presentationBody, labels.body);
  assert.equal(agencyLabels({ kind: 'special' }).body, 'Board of Directors');
});
for (const { id, count, prefix, mixed } of agencies) {
  void test(`${id}: every imported address and current representation are valid`, () => {
    const instance = instanceFor(id);
    assert.ok(instance);
    const content = JSON.parse(
      readFileSync(`data/agencies/${id}/seed.json`, 'utf8'),
    ) as Content;
    agencySchema.parse(content.agency);
    validateRepresentation(content);
    const { map, skipped } = normalizeMap(content.map, 'district', id);
    assert.equal(skipped, 0);
    assert.equal(map.features.length, 5);
    assert.equal(content.officials.length, 5);
    assert.equal(instance.addressMode, 'local');
    const addresses = JSON.parse(
      gunzipSync(
        readFileSync(`data/agencies/${id}/addresses.json.gz`),
      ).toString(),
    ) as Address[];
    assert.equal(addresses.length, count);
    assert.equal(new Set(addresses.map((a) => a.id)).size, count);
    const districtCounts = new Map<string, number>();
    for (const address of addresses) {
      assert.equal(locate(map, address), address.district, address.id);
      assert.ok(address.label && address.city);
      assert.ok(
        Object.keys(address).every((k) =>
          ['id', 'label', 'lon', 'lat', 'city', 'zip', 'district'].includes(k),
        ),
      );
      districtCounts.set(
        address.district!,
        (districtCounts.get(address.district!) || 0) + 1,
      );
    }
    assert.equal(districtCounts.size, 5);
    assert.equal(locate(map, { lon: 0, lat: 0 }), null);
    for (const official of content.officials) {
      officialSchema.parse(official);
      if (official.photo) assert.ok(existsSync('public' + official.photo));
      assert.ok(!official.vacant);
    }
    assert.ok(existsSync('public' + instance.logo));
    assert.equal(
      content.officials.filter((o) => o.district === null).length,
      mixed ? 3 : 0,
    );
    for (const district of ['1', '2', '3', '4', '5']) {
      const reps = representativesFor(content, district);
      assert.equal(
        reps.length,
        mixed ? (['2', '4'].includes(district) ? 4 : 3) : 1,
      );
      if (mixed) {
        for (const official of content.officials.filter(
          (o) => o.district === null,
        ))
          assert.ok(reps.some((o) => o.id === official.id));
      } else assert.equal(reps[0].district, district);
    }
    const password = clientPreviewPassword(id);
    assert.equal(password, prefix + 'Preview');
    assert.ok(matchesClientPreviewPassword(id, password));
    assert.ok(!matchesClientPreviewPassword('martinez', password));
  });
}
