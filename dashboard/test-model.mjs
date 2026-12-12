import test from 'node:test';
import assert from 'node:assert/strict';
import { numberState, freshness, snapshot, escapeHTML, cleanLabels, labelReadRequest, labelWriteRequest, sceneRequest, PREFIX, historyPoints, mergePoints, ChartBuffer, chartPaths } from './cuktech-model.mjs';

const now = Date.parse('2026-12-03T12:00:00Z');
const entity = (state, attributes = {}) => ({state: String(state), attributes});
test('unknown telemetry remains unknown, not a fabricated zero', () => {
  for (const state of [undefined, 'unknown', 'unavailable', '', null, 'NaN', 'Infinity']) assert.equal(numberState(state === undefined ? undefined : {state}), null);
  assert.equal(numberState(entity('0')), 0);
  assert.equal(numberState(entity('5.1')), 5.1);
  const s = snapshot({}, true, now);
  assert.equal(s.status, 'missing');
  assert.equal(s.total, null);
  assert.equal(s.ports[0].power, null);
});
test('freshness uses device last_update, never HA last_changed', () => {
  assert.equal(freshness({attributes:{last_update:'2026-12-03T11:59:50Z'}}, true, now), 'live');
  assert.equal(freshness({attributes:{last_update:'2026-12-03T11:57:59Z'}}, true, now), 'stale');
  assert.equal(freshness({last_changed:new Date(now).toISOString(),attributes:{}}, true, now), 'missing');
  assert.equal(freshness({attributes:{last_update:new Date(now).toISOString()}}, false, now), 'offline');
  assert.equal(freshness({attributes:{last_update:'tomorrow'}}, true, now), 'missing');
  assert.equal(freshness({attributes:{last_update:'2026-12-04T12:00:00Z'}}, true, now), 'stale');
});
test('snapshot maps exact ports, binary attributes and read-only switches', () => {
  const states = {
    [`sensor.${PREFIX}total_power`]:entity(0,{last_update:'2026-12-03T11:50:00Z'}),
    [`sensor.${PREFIX}c2_voltage`]:entity(5.1),
    [`binary_sensor.${PREFIX}c2_supplying_power`]:entity('off',{connected:true,active:false,protocol_byte:42,last_update:'2026-12-03T11:50:00Z'}),
    [`switch.${PREFIX}c2_output`]:entity('on'),
    [`switch.${PREFIX}usb_a_low_current`]:entity('off')
  };
  const s = snapshot(states,true,now);
  assert.equal(s.status,'stale');
  assert.equal(s.ports[1].voltage,5.1);
  assert.equal(s.ports[1].connected,true);
  assert.equal(s.ports[1].supplying,false);
  assert.equal(s.ports[1].output,true);
  assert.equal(s.lowCurrent,false);
  assert.equal(s.ports[1].device,undefined);
});
test('an active negotiated port at zero current must not claim it is supplying power', () => {
  const states = {[`binary_sensor.${PREFIX}c2_supplying_power`]:entity('off',{connected:true,active:true})};
  assert.equal(snapshot(states,true,now).ports[1].supplying,false);
  assert.equal(snapshot(states,true,now).ports[1].connected,true);
});
test('a BLE coordinator link must not impersonate a physical attached device', () => {
  const states = {[`binary_sensor.${PREFIX}c2_supplying_power`]:entity('off',{connected:true,active:true})};
  const port = snapshot(states,true,now).ports[1];
  assert.equal(port.deviceConnected, null);
  assert.equal(port.connected, true, 'legacy connected represents only the BLE charger link');
});
test('labels are bounded and use HA value dictionary payload', () => {
  assert.deepEqual(labelReadRequest(),{type:'frontend/get_user_data',key:'cuktech_studio_labels_v1'});
  const raw={c1:'  MacBook  ',c2:'x'.repeat(80),c3:42,usb_a:'Mouse',surprise:'no'};
  const value=cleanLabels(raw);
  assert.deepEqual(value,{c1:'MacBook',c2:'x'.repeat(48),c3:'',usb_a:'Mouse'});
  assert.deepEqual(labelWriteRequest(raw),{type:'frontend/set_user_data',key:'cuktech_studio_labels_v1',value});
});
test('HTML escaping covers injected markup, quotes, ampersands', () => {
  assert.equal(escapeHTML('<img src=x onerror="alert(1)"> & \'x\''),'&lt;img src=x onerror=&quot;alert(1)&quot;&gt; &amp; &#39;x&#39;');
});
test('scene requests require both a known scene and native HA option', () => {
  const options=['AI Smart','Digital Ecosystem','Ultra-fast Single Charging','Balanced Output'];
  assert.deepEqual(sceneRequest('AI Smart',options),{domain:'select',service:'select_option',data:{entity_id:`select.${PREFIX}charging_scene`,option:'AI Smart'}});
  assert.equal(sceneRequest('AI Smart',[]),null);
  assert.equal(sceneRequest('Malicious arbitrary option',['Malicious arbitrary option']),null);
  assert.equal(sceneRequest('Ultra-fast Single Port',['Ultra-fast Single Port']).data.option,'Ultra-fast Single Port');
});

test('minimal HA history retains only original per-series observations', () => {
  const rows = [
    [{entity_id:`sensor.${PREFIX}total_power`,state:'10',last_changed:'2026-12-03T11:00:00Z'}, {state:'20',last_changed:'2026-12-03T11:30:00Z'}],
    [{entity_id:`sensor.${PREFIX}c1_power`,state:'8',last_changed:'2026-12-03T11:05:00Z'}, {state:'unavailable',last_changed:'2026-12-03T11:45:00Z'}]
  ];
  const points=historyPoints(rows);
  assert.equal(points.length,4);
  assert.deepEqual(points[0].v,[10,null,null,null,null]);
  assert.deepEqual(points[2].v,[20,null,null,null,null]);
  assert.equal(points[3].v[1],null);
});
test('merge deduplicates timestamps, preserves gap markers, sorts and bounds', () => {
  const p=(t,n,gap=false)=>({t,v:[n,null,null,null,null],gap});
  assert.deepEqual(mergePoints([p(3,3),p(1,1)],[p(3,30),p(2,2)],{max:2}).map(p=>[p.t,p.v[0]]),[[1,1],[3,30]]);
  assert.equal(mergePoints([p(4,null,true)],[p(4,4)])[0].gap,true);
  assert.deepEqual(mergePoints([p(1,1),p(5,5)],[],{since:3}).map(p=>p.t),[5]);
});
test('live buffer samples actual telemetry only; stale and reconnect break lines', () => {
  const buffer=new ChartBuffer({max:10,window:3600000});
  const live=t=>({status:'live',updated:t,total:20,ports:[{power:20,status:'live'},{power:0,status:'live'},{power:null,status:'missing'},{power:0,status:'live'}]});
  buffer.ingest(live(now-10_000),now-10_000);
  buffer.ingest(live(now-10_000),now);
  assert.equal(buffer.points.length,1,'timer must not fabricate a sample');
  buffer.ingest({...live(now-10_000),status:'stale'},now+121_000);
  buffer.ingest({...live(now-10_000),status:'offline'},now+122_000);
  assert.equal(buffer.points.length,2,'one gap per outage');
  assert.equal(buffer.points[1].gap,true);
  buffer.ingest(live(now+130_000),now+130_000);
  assert.equal(buffer.points.at(-1).v[0],20);
  assert.ok(buffer.points.some(p=>p.gap));
  buffer.merge([{t:now-10_000,v:[22,22,0,0,0]}],now+130_000);
  assert.ok(buffer.points.some(p=>p.gap),'history refresh must not erase known outages');
});
test('actual SVG paths separate stale gaps and unknown values', () => {
  const points=[{t:0,v:[10,1,null,0,0]},{t:100,v:[20,2,null,0,0]},{t:150,gap:true,v:[]},{t:200,v:[5,1,null,0,0]}];
  const out=chartPaths(points,0,300,600,200);
  assert.equal(out.paths.length,5);
  assert.equal((out.paths[0].match(/M/g)||[]).length,2);
  assert.equal(out.paths[2],'');
  assert.ok(out.max>=20);
  assert.ok(!out.paths[0].includes('NaN'));
});

test('Lovelace component: authenticated HA, safe labels, focus, history, scenes and reconnect', async ctx => {
  const {Window}=await import('happy-dom');
  const window=new Window({settings:{disableCSSFileLoading:true,disableJavaScriptFileLoading:true}});
  for(const key of ['window','document','HTMLElement','customElements','CustomEvent','ResizeObserver']) globalThis[key]=key==='window'?window:window[key];
  await import('./cuktech-studio.js');
  const calls=[], services=[], histories=[];
  let connected=true;
  const t=Date.now();
  const stamp=new Date(t-1000).toISOString();
  const states={
    [`sensor.${PREFIX}total_power`]:entity(30,{last_update:stamp,last_sample:stamp,sample_fresh:true,connected:true}),
    [`select.${PREFIX}charging_scene`]:entity('AI Smart',{last_update:stamp,options:['AI Smart','Balanced Output','<script>evil</script>']}),
    ...Object.fromEntries(['c1','c2','c3','usb_a'].flatMap(id=>[
      [`sensor.${PREFIX}${id}_power`,entity(id==='c1'?30:0,{last_sample:stamp,sample_fresh:true,connected:true})],
      [`binary_sensor.${PREFIX}${id}_supplying_power`,entity(id==='c1'?'on':'off',{last_update:stamp,active:id==='c1',connected:true,last_sample:stamp,sample_fresh:true})]
    ]))
  };
  const hass={states,connection:{get connected(){return connected;}},
    callWS:async msg=>{calls.push(msg);if(msg.type==='frontend/get_user_data')return {value:{c1:'<img onerror=evil>',c2:'Work laptop'}};
      if(msg.type==='config/entity_registry/list')return [{entity_id:`sensor.${PREFIX}total_power`,device_id:'device-1'}];
      if(msg.type==='config/device_registry/list')return [{id:'device-1',model:'10 Ultra',sw_version:'1.2.3'}];return null;},
    callApi:async(method,path)=>{histories.push({method,path});return [[{entity_id:`sensor.${PREFIX}total_power`,state:'20',last_changed:new Date(t-600000).toISOString()}]];},
    callService:async(...args)=>{services.push(args);}
  };
  const card=document.createElement('cuktech-studio');
  ctx.after(async()=>{card.remove();await window.happyDOM.abort();});
  card.setConfig({type:'custom:cuktech-studio'});
  document.body.append(card);card.hass=hass;
  const settle=()=>new Promise(resolve=>setTimeout(resolve,15));
  await settle();
  const root=card.shadowRoot;
  assert.ok(root.querySelector('[data-total]').textContent.includes('30'));
  assert.equal(root.querySelector('[data-status]').textContent,'Live');
  assert.ok(root.textContent.includes('1.2.3'));
  assert.ok(histories[0].path.includes('minimal_response'));
  assert.equal(histories[0].method,'GET');
  assert.ok(root.querySelector('[data-recharts-mount]'),'isolated Recharts mount; actual paths verified in browser');
  for(const dot of root.querySelectorAll('[data-chart-dots] circle'))if(dot.style.display!=='none')assert.ok(Number(dot.getAttribute('cy'))<=190,'zero-watt samples must stay inside the SVG viewport');
  assert.equal(root.querySelector('[data-alias="c1"]').textContent,'Alias · <img onerror=evil>');
  assert.equal(root.querySelectorAll('[data-alias] img').length,0,'aliases never become markup');
  assert.equal(Boolean(root.querySelector('.wrap input,[data-save-labels]')),false);
  assert.ok(!calls.some(msg=>msg.type==='frontend/set_user_data'));
  const select=root.querySelector('[data-scene]');
  assert.equal(select.querySelector('script'),null);
  assert.ok(![...root.querySelectorAll('[data-scene-list] [role=option]')].some(option=>option.dataset.option.includes('<script>')));
  window.confirm=()=>{throw Error('No confirmation allowed');};select.click();[...root.querySelectorAll('[data-scene-list] [role=option]')].find(option=>option.dataset.option==='Balanced Output').click();await settle();
  assert.deepEqual(services[0],['select','select_option',{entity_id:`select.${PREFIX}charging_scene`,option:'Balanced Output'}]);
  assert.equal(services.length,1,'no switch or charger output service writes');
  connected=false;card._tick();assert.equal(root.querySelector('[data-status]').textContent,'Offline');
  connected=true;card._tick();await settle();
  assert.equal(root.querySelector('[data-status]').textContent,'Live');
  assert.ok(histories.length>=2,'reconnect refreshes recorder history');
  states[`sensor.${PREFIX}total_power`]=entity(0,{last_update:new Date(t-600000).toISOString()});
  card.hass=hass;card._tick();assert.equal(root.querySelector('[data-status]').textContent,'Stale');
  assert.ok(root.querySelector('[data-freshness]').textContent.includes('Last known'));
  for(const p of card._pending.values())p.deadline=0;card._syncControls();
  card.hass={...hass,callService:async()=>{throw Error('Fixture service rejected');}};
  select.focus();select.value='Balanced Output';await card._changeScene();
  assert.equal(select.value,'AI Smart','a failed request cannot leave an optimistic selected scene');
  assert.ok(root.querySelector('[data-control-error]').textContent.includes('failed'));
  // Range changes and reconnects during an in-flight request must not be lost.
  const queued=[];let release;
  card.hass={...hass,callApi:async(method,path)=>{
    queued.push(path);
    return queued.length===1?new Promise(resolve=>{release=resolve;}):[];
  }};
  card._refreshHistory(true);card._range=6;card._navigation.fit(6);card._refreshHistory(true);
  connected=false;card._tick();connected=true;card._tick();
  release([]);await settle();await settle();
  assert.equal(queued.length,3,'latest-range and reconnect requests proceed independently; stale responses are ignored');
  const url=new URL(queued.at(-1),'https://test.invalid/');
  const start=Date.parse(decodeURIComponent(url.pathname.split('/').at(-1)));
  assert.ok(Math.abs(Date.parse(url.searchParams.get('end_time'))-start-6*3600000)<10);
  states[`select.${PREFIX}charging_scene`]=entity('unknown',{options:'unavailable'});
  assert.doesNotThrow(()=>{card.hass=hass;card._tick();});
  card.remove();await window.happyDOM.abort();
});

test('chart treats all-unknown history as empty and retains isolated actual samples', () => {
  assert.equal(chartPaths([{t:10,v:[null,null,null,null,null],history:true}],0,20).count,0);
  const one=chartPaths([{t:10,v:[12,null,null,null,null]}],0,20,100,100);
  assert.deepEqual(one.dots[0],{x:50,y:40,value:12,t:10});
  assert.equal(one.dots[1],null);
});
test('downsampling a bounded buffer retains the full time window and outage gaps', () => {
  const incoming=Array.from({length:100},(_,i)=>({t:i,v:[i,0,0,0,0]}));
  incoming[50]={t:50,gap:true,v:[null,null,null,null,null]};
  const points=mergePoints([],incoming,{max:10});
  assert.equal(points.length,10);
  assert.equal(points[0].t,0);
  assert.equal(points.at(-1).t,99);
  assert.ok(points.some(p=>p.gap&&p.t===50));
});