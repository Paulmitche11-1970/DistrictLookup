import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync,existsSync} from 'node:fs';
import {agencySchema,officialSchema} from '../lib/validation';
import {inAgency,photoInScope} from '../lib/agency-scope';
import {clientPreviewPassword} from '../lib/client-preview-token';
import {locate} from '../lib/geo';
import type {Content,Address} from '../lib/model';
const seed=(id:string)=>JSON.parse(readFileSync('data/agencies/'+id+'/seed.json','utf8')) as Content;
for(const [id,prefix,count] of [['coast-community-college-district','COAST',5],['rancho-santiago-community-college-district','RSCCD',7]] as const){
 void test(id+' has district trustees, scoped assets and lookup samples for every area',()=>{
  const content=seed(id);const audit=JSON.parse(readFileSync('data/agencies/'+id+'/provenance.json','utf8')).addressAudit;
  assert.ok(agencySchema.safeParse(content.agency).success);
  assert.equal(content.officials.length,count);assert.equal(content.map.features.length,count);
  assert.deepEqual(content.officials.map(o=>o.district).sort((a,b)=>Number(a)-Number(b)),Array.from({length:count},(_,i)=>String(i+1)));
  assert.equal(content.officials.filter(o=>o.district===null).length,0);
  assert.equal(clientPreviewPassword(id),prefix+'Preview');
  for(const o of content.officials){assert.ok(officialSchema.safeParse(o).success,o.name);assert.ok(inAgency(id,()=>photoInScope(o.photo)));assert.ok(existsSync('public'+o.photo));assert.ok(o.bio.length>100);}
  for(const a of audit.samples as Address[])assert.equal(locate(content.map,a),a.district);
  assert.equal(audit.samples.length,count);
 });
}
void test('Coast uses the incoming Area 1 trustee and never reuses his former city contact',()=>{
 const content=seed('coast-community-college-district');const area1=content.officials.find(o=>o.district==='1')!;
 assert.equal(area1.name,'Joe Kalmick');assert.equal(area1.termEnd,'2030-12');assert.equal(area1.email,'');assert.equal(area1.phoneLabel,'Board office');
 assert.ok(!content.officials.some(o=>o.name==='Jim Moreno'));assert.equal(content.officials.find(o=>o.district==='3')?.termEnd,'2028-12');
});
