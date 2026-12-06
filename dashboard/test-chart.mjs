import {test,after} from 'node:test';
import assert from 'node:assert/strict';
import {historyPoints,chartPaths,PREFIX,ChartBuffer,snapshot} from './cuktech-model.mjs';
import {Window} from 'happy-dom';
const w=new Window({settings:{disableCSSFileLoading:true,disableJavaScriptFileLoading:true}});
for(const k of ['window','document','HTMLElement','customElements','ResizeObserver'])globalThis[k]=w[k];
await import('./cuktech-studio.js');
after(()=>{document.body.replaceChildren();w.happyDOM.abort();});
test('chart areas close each stepped segment without bridging outages',()=>{
 const result=chartPaths([{t:10,v:[12]},{t:20,v:[9]},{t:30,gap:true,v:[]},{t:40,v:[4]}],0,60,600,190);
 assert.equal(result.areas?.length,5);assert.equal((result.areas[0].match(/Z/g)||[]).length,2);
 assert.match(result.areas[0],/H200.00 V/);assert.doesNotMatch(result.areas[0],/[CQ]/);
});
test('history retains original per-series sample timestamps, not merged event times',()=>{
 const rows=[[{entity_id:`sensor.${PREFIX}total_power`,state:'12.3456',last_changed:'2026-12-06T10:00:00Z'}],[{entity_id:`sensor.${PREFIX}c1_power`,state:'9',last_changed:'2026-12-06T10:00:01Z'}]];
 const p=historyPoints(rows);assert.equal(p[1].sampleTimes?.[0],null);assert.equal(p[1].sampleTimes?.[1],p[1].t);
});
test('live chart motion requires each authoritative positive supplying port and its fresh power sample',()=>{
 const card=document.createElement('cuktech-studio');card.setConfig({});card._bootstrap=()=>{};card._refreshHistory=()=>{};const stamp=new Date().toISOString(),entity=(state,t=stamp)=>({state:String(state),attributes:{last_update:t,last_sample:t,sample_fresh:true,connected:true}}),states={[`sensor.${PREFIX}total_power`]:entity(12)};
 for(const id of ['c1','c2','c3','usb_a']){states[`sensor.${PREFIX}${id}_power`]=entity(id==='c1'?12:0);states[`binary_sensor.${PREFIX}${id}_supplying_power`]=entity(id==='c1'?'on':'off');}
 const hass={states,connection:{connected:true}};card.hass=hass;const dots=card._q('[data-chart-dots]').children;assert.equal(dots[0].dataset.live,'true');assert.equal(dots[1].dataset.live,'true');assert.equal(dots[2].dataset.live,'false');
 states[`sensor.${PREFIX}c1_power`]=entity(12,new Date(Date.now()-180000).toISOString());card.hass=hass;assert.equal(dots[0].dataset.live,'false');assert.equal(dots[1].dataset.live,'false');
 states[`sensor.${PREFIX}c1_power`]=entity(12);hass.connection.connected=false;card.hass=hass;assert.ok([...dots].every(d=>d.dataset.live==='false'));
 hass.connection.connected=true;states[`binary_sensor.${PREFIX}c1_supplying_power`]=entity('off');card.hass=hass;assert.ok([...dots].every(d=>d.dataset.live==='false'));
});
test('live buffer retains each actual power observation time, never the supplying timestamp',()=>{
 const now=Date.now(),states={},e=(state,t)=>({state:String(state),attributes:{last_sample:new Date(t).toISOString(),sample_fresh:true,connected:true}});states[`sensor.${PREFIX}total_power`]=e(12.3456,now);for(const id of ['c1','c2','c3','a']){states[`sensor.${PREFIX}${id}_power`]=e(id==='c1'?12.3456:0,id==='c1'?now-1234:now);states[`binary_sensor.${PREFIX}${id}_supplying_power`]=e(id==='c1'?'on':'off',now-500);}
 const buffer=new ChartBuffer();buffer.ingest(snapshot(states,true,now),now);assert.deepEqual(buffer.points.map(p=>[p.t,p.v]),[[now-1234,[null,12.3456,null,null,null]],[now,[12.3456,null,0,0,0]]]);assert.equal(buffer.points[0].sampleTimes[1],now-1234);
});
function fixture(){const card=document.createElement('cuktech-studio');card.setConfig({});card._refreshHistory=()=>{};card._historyState='ready';const now=Date.now();card._buffer.points=[{t:now-3000,v:[12.3456,12.3456,0,null,0],history:true},{t:now-2000,gap:true,v:[]},{t:now-1000,v:[9,9,0,null,0],history:true}];card._drawChart();return card;}
test('keyboard inspection uses exact original samples, skips gaps, survives redraw and Escape dismisses',()=>{
 const card=fixture(),svg=card._q('.chart-svg'),tip=card._q('[data-chart-tooltip]');assert.ok(tip);assert.equal(svg.getAttribute('tabindex'),'0');
 svg.dispatchEvent(new w.KeyboardEvent('keydown',{key:'Home',bubbles:true}));assert.equal(tip.hidden,false);assert.match(tip.textContent,/12.3456 W/);assert.match(tip.textContent,/C3.*—/);const original=tip.textContent;card._drawChart();assert.equal(tip.textContent,original);
 svg.dispatchEvent(new w.KeyboardEvent('keydown',{key:'ArrowRight',bubbles:true}));assert.match(tip.textContent,/9 W/);
 svg.dispatchEvent(new w.KeyboardEvent('keydown',{key:'Escape',bubbles:true}));assert.equal(tip.hidden,true);assert.equal(card._q('.chart-svg'),svg);
});