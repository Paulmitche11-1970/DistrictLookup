import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync,existsSync} from 'node:fs';
import {agencySchema,officialSchema} from '../lib/validation';
import {instanceFor} from '../lib/instances';
import {inAgency,photoInScope} from '../lib/agency-scope';
import {clientPreviewPassword} from '../lib/client-preview-token';
import {locate} from '../lib/geo';
import {agencyLabels} from '../lib/agency-labels';
import type {Content,Address} from '../lib/model';

for(const [id,districts,password] of [['valley-water',7,'VALLEYWATERPreview'],['orange-county-education',5,'OCBEPreview'],['santa-ana',6,'SANTAANAPreview']] as const){
 void test(id+' has a validated roster, isolated assets, and a verified lookup sample in every district',()=>{
  const content=JSON.parse(readFileSync('data/agencies/'+id+'/seed.json','utf8')) as Content;
  const audit=JSON.parse(readFileSync('data/agencies/'+id+'/provenance.json','utf8')).addressAudit;
  assert.ok(agencySchema.safeParse(content.agency).success);
  assert.equal(content.map.features.length,districts);
  assert.equal(clientPreviewPassword(id),password);
  for(const official of content.officials){
   assert.ok(officialSchema.safeParse(official).success,official.name);
   if(!official.vacant){
    assert.ok(inAgency(id,()=>photoInScope(official.photo)),official.photo);
    assert.ok(existsSync('public'+official.photo));
   }
  }
  assert.equal(audit.samples.length,districts);
  for(const a of audit.samples as Address[])assert.equal(locate(content.map,a),a.district);
  assert.ok(instanceFor(id));
 });
}
void test('Santa Ana displays wards and retains its citywide mayor alongside a ward councilmember',()=>{
 const content=JSON.parse(readFileSync('data/agencies/santa-ana/seed.json','utf8')) as Content;
 assert.equal(agencyLabels(content.agency).presentationDistrict,'Ward');
 assert.equal(content.officials.filter(o=>o.district===null).length,1);
 assert.equal(content.officials.find(o=>o.district===null)?.title,'Mayor');
 assert.equal(content.officials.find(o=>o.district===null)?.name,'Dan Shimell');
 assert.equal(content.officials.find(o=>o.district==='4')?.name,'Sandra E. De Anda');
 assert.equal(content.officials.find(o=>o.district==='6')?.name,'Isuri S. Ramos');
 assert.ok(content.officials.find(o=>o.district==='3')?.vacant);
 assert.equal(content.officials.find(o=>o.district==='2')?.termEnd,'2030-12');
});
