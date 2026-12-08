import {createHash} from 'node:crypto';
import {test} from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {preparePowerChart} from './power-chart.bundle.mjs';
test('real vertices only; nulls/outages/window preserved without overshoot padding',()=>{
 const points=[{t:0,v:[99,99,99,99,99]},{t:10,v:[12.345,5,null,0,0],history:true},{t:20,v:[null,8,3,0,0]},{t:30,v:[90,20,4,0,0],gap:true},{t:40,v:[30,20,4,0,0]}];
 const before=JSON.stringify(points),c=preparePowerChart(points,10,40);
 assert.deepEqual(c.rows.map(p=>p.t),[10,20,30,40]);assert.equal(c.rows[0].s0,12.345);assert.equal(c.rows[1].s0,null);assert.equal(c.rows[1].s1,8);assert.equal(c.rows[2].s0,null);assert.equal(c.max,30);assert.equal(JSON.stringify(points),before);
 assert.deepEqual(preparePowerChart([],0,100).rows,[]);assert.equal(preparePowerChart([points[1]],0,100).rows.length,1);
});
test('independent observation series keep exact timestamps, nulls and outage rows',()=>{
 const points=[
  {t:10,v:[12,null,null,null,null],sampleTimes:[10,null,null,null,null]},
  {t:13,v:[12,7,null,null,null],sampleTimes:[10,13,null,null,null]},
  {t:17,v:[null,7,null,null,null],sampleTimes:[17,13,null,null,null]},
  {t:21,v:[null,null,null,null,null],gap:true},
  {t:24,v:[15,7,null,null,null],sampleTimes:[24,13,null,null,null]},
 ];
 const before=JSON.stringify(points),c=preparePowerChart(points,10,24);
 assert.deepEqual(c.series[0].map(p=>[p.t,p.s0]),[[10,12],[17,null],[21,null],[24,15]]);
 assert.deepEqual(c.series[1].map(p=>[p.t,p.s1]),[[13,7],[21,null]]);
 assert.deepEqual(c.series[2].map(p=>[p.t,p.s2]),[[21,null]]);
 assert.deepEqual(c.rows.map(p=>p.t),points.map(p=>p.t));
 assert.equal(JSON.stringify(points),before);
 assert.equal(preparePowerChart([{t:5,v:[null,null,null,null,null]}],0,10).count,0);
});
test('checked-in renderer manifest matches local bytes',()=>{
 const manifest=JSON.parse(fs.readFileSync(new URL('./power-chart-build.json',import.meta.url),'utf8'));
 const bytes=fs.readFileSync(new URL('./power-chart.bundle.mjs',import.meta.url));
 assert.equal(manifest.renderer_sha256,createHash('sha256').update(bytes).digest('hex'));
 assert.equal(manifest.renderer_bytes,bytes.length);
});
test('Power history mounts real local Recharts rather than handcrafted step paths',()=>{
 const source=fs.readFileSync(new URL('./cuktech-studio.js',import.meta.url),'utf8');
 assert.match(source,/mountPowerChart/);
 assert.match(source,/data-recharts-mount/);
 assert.doesNotMatch(source,/const paths=this\._q\('\[data-chart-lines\]'/);
});