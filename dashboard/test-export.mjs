import {test,after} from 'node:test';
import assert from 'node:assert/strict';
import {Window} from 'happy-dom';
const w=new Window({settings:{disableCSSFileLoading:true,disableJavaScriptFileLoading:true}});
for(const k of ['window','document','HTMLElement','customElements','ResizeObserver'])globalThis[k]=w[k];
await import('./cuktech-studio.js');
const {chartImageSVG}=await import('./chart-export.mjs');globalThis.XMLSerializer=w.XMLSerializer;
after(()=>{document.body.replaceChildren();w.happyDOM.abort();});
function fixture(){const card=document.createElement('cuktech-studio');card.setConfig({});card._historyState='ready';card._buffer.points=[{t:Date.now()-1000,v:[30,10,20,null,0],history:true}];card._drawChart();return {card,q:s=>card.shadowRoot.querySelector(s)};}
test('navigation queries exact older windows and pins them across redraws',async()=>{
 const {card,q}=fixture(),requests=[];card._hass={connection:{connected:true},callApi:async(method,url)=>{requests.push(url);return [];}};
 q('[data-nav="prev"]').click();await new Promise(r=>setTimeout(r,220));const before={...card._chartWindow};assert.equal(card._navigation.follow,false);assert.match(requests.at(-1),new RegExp(encodeURIComponent(new Date(before.start).toISOString())));assert.match(requests.at(-1),new RegExp(encodeURIComponent(new Date(before.end).toISOString())));
 card._buffer.points.push({t:Date.now(),v:[50,20,30,null,0]});card._drawChart();assert.equal(card._chartWindow.start,before.start);assert.equal(card._chartWindow.end,before.end);q('[data-nav="live"]').click();assert.equal(card._navigation.follow,true);card.remove();
});
test('export serializes only visible selected-window data with original per-series timestamps and gaps',()=>{
 const svg=document.createElementNS('http://www.w3.org/2000/svg','svg');svg.setAttribute('viewBox','0 0 500 250');svg.innerHTML='<path class="recharts-area-curve" d="M0 20L30 10"/>';
 const text=chartImageSVG({svg,start:10,end:30,visible:[true,false,true,false,false],colors:['blue','red','green','orange','pink'],labels:['Total','C1','C2','C3','USB-A'],theme:'dark',points:[{t:5,v:[1,2,3,4,5]},{t:20,v:[30,10,null,20,0],sampleTimes:[19,18,null,17,16]},{t:25,v:[null,null,null,null,null],gap:true},{t:40,v:[4,3,2,1,0]}]});
 const doc=new w.DOMParser().parseFromString(text,'image/svg+xml'),meta=JSON.parse(doc.querySelector('metadata').textContent);assert.deepEqual(meta.points.map(p=>p.t),[20,25]);assert.deepEqual(meta.points[0].v,[{series:0,value:30,timestamp:19},{series:2,value:null,timestamp:null}]);assert.equal(meta.points[1].gap,true);assert.equal(doc.documentElement.getAttribute('width'),'1800');assert.ok(!doc.querySelectorAll('text').values().toArray().some(e=>e.textContent==='C1'));assert.match(text,/>100 W</);assert.match(text,/>0 W</);assert.match(text,/preserveAspectRatio="none"/);
});
test('export uses fixed Vietnam local display while preserving epoch metadata',()=>{
 const svg=document.createElementNS('http://www.w3.org/2000/svg','svg');svg.innerHTML='<path class="recharts-area-curve" d="M0 0L1 1"/>';
 const start=Date.parse('2026-12-11T23:30:00Z'),end=start+3600000;
 const text=chartImageSVG({svg,start,end,visible:[true],colors:['blue'],labels:['Total'],theme:'light',points:[]});
 const doc=new w.DOMParser().parseFromString(text,'image/svg+xml');const display=[...doc.querySelectorAll('text')].map(n=>n.textContent).join(' ');
 assert.match(display,/12\/12\/2026 06:30 — 12\/12\/2026 07:30/);assert.doesNotMatch(display,/UTC|GMT|2026-12-11|23:30/);
 assert.equal(JSON.parse(doc.querySelector('metadata').textContent).start,start);
});
test('PNG export is named, has outline icon, pending guard and recoverable failure',async()=>{
 const {card,q}=fixture(),b=q('[data-export-chart]');assert.ok(b,'export control exists');assert.equal(b.getAttribute('aria-label'),'Download Power History as PNG');assert.ok(b.querySelector('svg[aria-hidden="true"]'));assert.equal(b.disabled,false);
 let reject,calls=0;card._downloadChart=()=>{calls++;return new Promise((_,r)=>reject=r);};
 const p=card._exportChart();assert.equal(b.disabled,true);assert.equal(b.getAttribute('aria-busy'),'true');await card._exportChart();assert.equal(calls,1);reject(Error('canvas unavailable'));await p;
 assert.equal(b.disabled,false);assert.equal(b.getAttribute('aria-busy'),'false');assert.match(q('[data-export-status]').textContent,/Export failed/);card.remove();
});
test('summary has power-led hierarchy and a truthful decorative energy rail',()=>{const {card,q}=fixture();assert.match(q('.power').textContent,/Total Power/i);assert.ok(q('[data-energy-rail][aria-hidden="true"]'));assert.ok(q('#settings-title').querySelector('svg'));card.remove();});
test('success history explanation and redundant Settings paragraph are absent; statuses remain',()=>{
 const {card,q}=fixture();assert.equal(q('[data-history-note]').hidden,true);assert.doesNotMatch(card.shadowRoot.textContent,/HA history · Smooth curves · Gaps preserved|Output enabled does not mean a device is drawing power\. Device identity is not exposed by this integration\./);
 for(const selector of ['[data-settings]','[data-settings-close]','[data-reload-history]','#history-heading'])assert.ok(q(selector).querySelector('svg[aria-hidden="true"]'),selector);
 card._historyState='error';card._drawChart();assert.equal(q('[data-history-note]').hidden,false);assert.match(q('[data-history-note]').textContent,/History unavailable/);assert.equal(q('[data-export-chart]').disabled,true);
 card._historyState='loading';card._drawChart();assert.match(q('[data-history-note]').textContent,/Loading/);card.remove();
});
