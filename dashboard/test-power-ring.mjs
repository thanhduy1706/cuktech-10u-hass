import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {powerRing,PORT_COLORS} from './power-ring.mjs';
const ports=values=>values.map((power,i)=>({id:['c1','c2','c3','usb_a'][i],power,status:'live'}));
test('ring shares use measured positive port sum, never total capacity',()=>{
 const r=powerRing({status:'live',total:99,ports:ports([30,10,0,-2])});
 assert.equal(r.sum,40);assert.deepEqual(r.segments.map(s=>s.share),[.75,.25,0,0]);
 assert.equal(r.segments.reduce((s,p)=>s+p.share,0),1);
 assert.equal(r.total,99);
});
test('zero, absent, negative and non-finite values never invent fill',()=>{
 for(const values of [[0,0,0,0],[null,undefined,NaN,-2]]){
 const r=powerRing({status:'idle',total:null,ports:ports(values)});
 assert.equal(r.sum,0);assert.ok(r.segments.every(s=>s.share===0));assert.equal(r.total,null);
 }
});
test('offline and unverified readings retain honest values but no current-share arcs',()=>{
 for(const status of ['offline','stale','missing','unverified']){
 const r=powerRing({status,total:55,ports:ports([25,30,0,0])});
 assert.equal(r.total,55);assert.ok(r.segments.every(s=>s.share===0));assert.equal(r.available,false);
 }
 const p=ports([20,30,0,0]);p[0].status='unverified';
 assert.equal(powerRing({status:'live',ports:p}).available,false);
});
test('distinct port palette and complete responsive overview',async()=>{
 assert.deepEqual(PORT_COLORS,['#35dfff','#3fe08c','#b49bff','#ffb443']);
 const source=await readFile(new URL('./cuktech-studio.js',import.meta.url),'utf8');
 assert.match(source,/data-power-ring/);assert.match(source,/Positive port share/);
 assert.match(source,/MiniWatts adaptation/);assert.match(source,/power-ring\.mjs/);
 assert.match(source,/grid-template-areas:\s*"summary ports"/);
 assert.match(source,/@container\s*\(max-width:650px\)/);
});
test('compact portrait keeps measured dial and 44px controls without fake fit',async()=>{
 const s=await readFile(new URL('./cuktech-studio.js',import.meta.url),'utf8');
 assert.match(s,/\.power\{grid-column:2;grid-row:1\/4;width:120px;height:120px/);
 assert.match(s,/grid-template-rows:repeat\(2,minmax\(104px,auto\)\)/);
 assert.match(s,/chart-navigation button\{[^}]*min-width:44px/);
 assert.match(s,/\.plot\{min-height:139px;height:139px/);
});
