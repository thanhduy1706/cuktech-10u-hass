import test from 'node:test';
import assert from 'node:assert/strict';
import {snapshot,historyPoints,PREFIX} from './cuktech-model.mjs';
const now=Date.now(),stamp=new Date(now).toISOString();
const e=(state,attributes={})=>({state:String(state),attributes});
function production(){return {
 [`sensor.${PREFIX}total_power`]:e(15,{last_update:stamp}),
 [`sensor.${PREFIX}a_power`]:e(15,{last_update:stamp}),
 [`sensor.${PREFIX}a_voltage`]:e(5),[`sensor.${PREFIX}a_current`]:e(3),[`sensor.${PREFIX}a_energy`]:e(.1),
 [`binary_sensor.${PREFIX}a_supplying_power`]:e('on',{connected:true,last_update:stamp}),
 [`switch.${PREFIX}a_enabled`]:e('on',{last_update:stamp})};}
test('production A telemetry is populated and missing property freshness never affirms live',()=>{
 const s=snapshot(production(),true,now);assert.equal(s.ports[3].power,15);assert.equal(s.ports[3].voltage,5);assert.equal(s.ports[3].output,true);assert.notEqual(s.status,'live');assert.notEqual(s.ports[3].status,'live');
});
test('property freshness, connected and supplying jointly gate affirmative motion',()=>{
 const states=production(),power=states[`sensor.${PREFIX}a_power`],binary=states[`binary_sensor.${PREFIX}a_supplying_power`];
 power.attributes.last_sample=stamp;power.attributes.sample_fresh=true;
 binary.attributes.last_sample=stamp;binary.attributes.sample_fresh=true;
 assert.equal(snapshot(states,true,now).ports[3].charging,true);
 for(const change of [()=>binary.attributes.connected=false,()=>{binary.attributes.connected=true;power.attributes.sample_fresh=false;},()=>{power.attributes.sample_fresh=true;power.attributes.last_sample=new Date(now-180000).toISOString();}]){change();assert.equal(snapshot(states,true,now).ports[3].charging,false);}
});
test('staggered production history preserves only original per-series observations and gaps',()=>{
 const rows=[[{entity_id:`sensor.${PREFIX}total_power`,state:'10',last_changed:new Date(now-3000).toISOString()},{state:'20',last_changed:stamp}],[{entity_id:`sensor.${PREFIX}a_power`,state:'5',last_changed:new Date(now-2000).toISOString()},{state:'unavailable',last_changed:new Date(now-1000).toISOString()}]];
 const points=historyPoints(rows);assert.equal(points[1].v[0],null);assert.equal(points[1].v[4],5);assert.equal(points[2].sampleTimes[0],null);assert.equal(points[3].v[4],null);assert.equal(points[2].sampleTimes[4],now-1000);
});

import {Window} from 'happy-dom';
const w=new Window({settings:{disableCSSFileLoading:true,disableJavaScriptFileLoading:true}});
for(const k of ['window','document','HTMLElement','customElements','ResizeObserver'])globalThis[k]=w[k];
await import('./cuktech-studio.js');
function cardFixture(){const card=document.createElement('cuktech-studio');card.setConfig({});card._bootstrap=()=>{};card._refreshHistoryOriginal=card._refreshHistory;card._refreshHistory=()=>{};card.hass={states:production(),connection:{connected:true}};return card;}
test('production output commands target existing enabled switches; settings actions retain icons',async()=>{
 const card=cardFixture(),calls=[];card._hass.callService=async(...args)=>calls.push(args);card._waitFor=async()=>{};
 card._hass.states[`switch.${PREFIX}a_enabled`].attributes.connected=true;
 await card._toggleOutput('usb_a');assert.equal(calls[0]?.[2]?.entity_id,`switch.${PREFIX}a_enabled`);
 for(const selector of ['[data-low-toggle]','[data-save-names]','[data-cancel-names]'])assert.ok(card._q(selector).querySelector('svg'),selector);
 assert.match(card.shadowRoot.textContent,/Temperature unavailable—not exposed by integration/);card.remove();
});
test('all-null selected visible series cannot enable PNG',()=>{
 const card=cardFixture();card._navigation.end=now;card._navigation.follow=false;card._recordedWindow=[{t:now-1000,v:[10,null,null,null,null],history:true}];card._hidden=new Set([0,2,3,4]);card._historyState='ready';card._drawChart();assert.equal(card._exportAvailable,false);card.remove();
});
test('pinned end duration race rejects old response and scopes loading to latest identity',async()=>{
 const card=cardFixture(),requests=[];card._hass.callApi=()=>new Promise(resolve=>requests.push(resolve));card._refreshHistory=card._refreshHistoryOriginal;card._historyBusy=false;card._navigation.follow=false;card._navigation.end=now;
 const first=card._refreshHistory(true);card._navigation.span=6*3600000;const second=card._refreshHistory(true);
 requests[0]([[{entity_id:`sensor.${PREFIX}total_power`,state:'9',last_changed:new Date(now-1000).toISOString()}]]);await first;
 assert.equal(card._historyState,'loading');assert.equal(card._exportAvailable,false);assert.equal(card._recordedWindow.some(p=>p.v[0]===9),false);
 requests[1]([]);await second;assert.equal(card._historyState,'empty');card.remove();
});
test.after(()=>w.happyDOM.abort());

import {preparePowerChart} from './power-chart.bundle.mjs';
test('renderer separates unobserved series timestamps from explicit unavailable boundaries',()=>{
 const points=historyPoints([[{entity_id:`sensor.${PREFIX}total_power`,state:'10',last_changed:new Date(now-4000).toISOString()},{state:'12',last_changed:new Date(now-2000).toISOString()},{state:'unavailable',last_changed:new Date(now-1000).toISOString()},{state:'11',last_changed:stamp}],[{entity_id:`sensor.${PREFIX}a_power`,state:'3',last_changed:new Date(now-3000).toISOString()}]]);
 const chart=preparePowerChart(points,now-5000,now);
 assert.deepEqual(chart.series[0].map(p=>[p.t,p.s0]),[[now-4000,10],[now-2000,12],[now-1000,null],[now,11]]);
 assert.deepEqual(chart.series[4].map(p=>p.t),[now-3000]);
});
test('total power composition uses decorative arc, real watts, and no capacity percentage',()=>{
 const card=cardFixture();assert.ok(card._q('[data-power-ring]'));assert.equal(card._q('[data-total]').textContent,'15');assert.ok(!card._q('[data-power-ring]').hasAttribute('aria-valuenow'));card.remove();
});

import {ChartBuffer} from './cuktech-model.mjs';
test('card supplies renderer independent series, not only union rows',()=>{
 const card=cardFixture();let props;card._powerChart={render(p){props=p;},destroy(){}};card._drawChart();assert.ok(Array.isArray(props.series));card.remove();
});
test('live buffer emits port observations at their own timestamps and retains measured idle zero',()=>{
 const buffer=new ChartBuffer();buffer.ingest({status:'live',updated:now,total:15,ports:[{status:'live',power:15,powerUpdated:now-1000},{status:'idle',power:0,powerUpdated:now-500},{status:'missing'},{status:'missing'}]},now);
 assert.ok(buffer.points.some(p=>p.t===now-1000&&p.v[1]===15));assert.ok(buffer.points.some(p=>p.t===now-500&&p.v[2]===0));assert.equal(buffer.points.find(p=>p.t===now).v[1],null);
});
test('production raw diagnostics include actual bytes and estimates only when exposed',()=>{
 const card=cardFixture(),state=card._hass.states[`binary_sensor.${PREFIX}a_supplying_power`];Object.assign(state.attributes,{bytes_le:[1,11,30,50],raw_hex:'0x321e0b01',state_byte:1,protocol_byte:'0x0b',power_est_w:15,voltage_est_v:5,current_est_a:3});card._tick();
 const text=card._q('[data-raw-diagnostics]').textContent;assert.match(text,/bytes_le.*raw/);assert.match(text,/power_est_w.*estimate/);assert.match(text,/0x321e0b01/);assert.match(card._q('.raw-diagnostics').textContent,/Temperature unavailable—not exposed by integration/);card.remove();
});
