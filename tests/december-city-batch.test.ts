import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync,existsSync} from 'node:fs';
import {agencySchema,officialSchema} from '../lib/validation';
import {inAgency,photoInScope} from '../lib/agency-scope';
import {clientPreviewPassword} from '../lib/client-preview-token';
import {locate} from '../lib/geo';
import type {Content,Address} from '../lib/model';
import {gunzipSync} from 'node:zlib';
const seed=(id:string)=>JSON.parse(readFileSync('data/agencies/'+id+'/seed.json','utf8')) as Content;
for(const [id,prefix] of [['anaheim','ANAHEIM'],['irvine','IRVINE'],['garden-grove','GARDENGROVE']]){
 void test(id+' has a complete city council with valid assets and working samples for six districts',()=>{
  const content=seed(id);const audit=JSON.parse(readFileSync('data/agencies/'+id+'/provenance.json','utf8')).addressAudit;
  assert.ok(agencySchema.safeParse(content.agency).success);
  assert.equal(content.officials.length,7);assert.equal(content.map.features.length,6);
  assert.deepEqual(content.officials.filter(o=>o.district).map(o=>o.district).sort((a,b)=>Number(a)-Number(b)),['1','2','3','4','5','6']);
  assert.equal(content.officials.filter(o=>o.district===null).length,1);
  assert.equal(content.officials.find(o=>o.district===null)?.title,'Mayor');
  assert.equal(clientPreviewPassword(id),prefix+'Preview');
  for(const o of content.officials){assert.ok(officialSchema.safeParse(o).success,o.name);assert.ok(inAgency(id,()=>photoInScope(o.photo)));assert.ok(existsSync('public'+o.photo));assert.ok(o.bio.length>100);}
  for(const a of audit.samples as Address[])assert.equal(locate(content.map,a),a.district);
  assert.equal(audit.samples.length,6);
 });
}
void test('December council transitions replace outgoing members and preserve the correct district and at-large representation',()=>{
 const irvine=seed('irvine');assert.equal(irvine.officials.find(o=>o.id==='kathleen-treseder')?.district,'6');assert.equal(irvine.officials.find(o=>o.id==='kathleen-treseder')?.termEnd,'2030-12');
 const gg=seed('garden-grove');assert.equal(gg.officials.find(o=>o.district==='1')?.name,'Roger Flanders');assert.equal(gg.officials.find(o=>o.district==='4')?.name,'Hieu Nguyen');assert.equal(gg.officials.find(o=>o.district==='5')?.name,'Yesenia Muñeton');assert.ok(!gg.officials.some(o=>['george-brietigam','joe-dovinh'].includes(o.id)));
 for(const id of ['roger-flanders','hieu-nguyen']){const o=gg.officials.find(o=>o.id===id)!;assert.equal(o.email,'');assert.equal(o.website,'');assert.equal(o.phoneLabel,'Council office');}
 const anaheim=seed('anaheim');for(const district of ['2','3','6'])assert.equal(anaheim.officials.find(o=>o.district===district)?.termEnd,'2030-12');
});
void test('Haster Street address corrections match the city lookup and the selected district geometry',()=>{
 const content=seed('garden-grove');const audit=JSON.parse(readFileSync('data/agencies/garden-grove/provenance.json','utf8')).addressAudit;
 const records=JSON.parse(gunzipSync(readFileSync('data/agencies/garden-grove/addresses.json.gz')).toString()) as Address[];
 assert.equal(audit.verifiedAddressCorrections.length,11);
 for(const correction of audit.verifiedAddressCorrections){const record=records.find(a=>a.id===correction.id)!;assert.ok(record);assert.equal(record.district,'5');assert.equal(record.lon,correction.lon);assert.equal(record.lat,correction.lat);assert.equal(locate(content.map,record),'5');}
});
