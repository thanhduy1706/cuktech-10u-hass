import {test} from 'node:test';
import assert from 'node:assert/strict';
import {Window} from 'happy-dom';
import {PREFIX,snapshot,sceneRequest,historyPoints} from './cuktech-model.mjs';
const w=new Window({settings:{disableCSSFileLoading:true,disableJavaScriptFileLoading:true}});
for(const key of ['window','document','HTMLElement','customElements','ResizeObserver'])globalThis[key]=w[key];
await import('./cuktech-studio.js');
const prefix='example_charger_',stamp=new Date().toISOString();
const entity=(state,attributes={})=>({state:String(state),attributes:{last_update:stamp,...attributes}});
const states={
 [`sensor.${prefix}total_power`]:entity(21),
 [`sensor.${PREFIX}total_power`]:entity(999),
 [`sensor.${prefix}c1_power`]:entity(21),
 [`binary_sensor.${prefix}c1_supplying_power`]:entity('on'),
 [`switch.${prefix}c1_output`]:entity('on'),
 [`switch.${prefix}usb_a_low_current`]:entity('off'),
 [`select.${prefix}charging_scene`]:entity('AI Smart',{options:['AI Smart','Balanced Output']})
};
test('custom prefix routes pure telemetry, scene requests and history without fallback leakage',()=>{
 assert.equal(snapshot(states,true,Date.now(),prefix).total,21);
 assert.equal(sceneRequest('Balanced Output',['Balanced Output'],prefix).data.entity_id,`select.${prefix}charging_scene`);
 const rows=[[{entity_id:`sensor.${prefix}total_power`,state:'21',last_changed:stamp}],[{entity_id:`sensor.${PREFIX}total_power`,state:'999',last_changed:stamp}]];
 const points=historyPoints(rows,prefix);assert.equal(points.length,1);assert.equal(points[0].v[0],21);
});
test('custom prefix routes actual card controls, history filter and device lookup',async()=>{
 const card=document.createElement('cuktech-studio');card.setConfig({entity_prefix:prefix});
 const writes=[],requests=[],ws=[];
 card._hass={states,connection:{connected:true},callService:async(...args)=>writes.push(args),callApi:async(method,path)=>{requests.push([method,path]);return [[{entity_id:`sensor.${prefix}total_power`,state:'21',last_changed:stamp}]];},callWS:async msg=>{ws.push(msg);return msg.type==='config/entity_registry/list'?[{entity_id:`sensor.${prefix}total_power`,device_id:'synthetic'}]:msg.type==='config/device_registry/list'?[{id:'synthetic',model:'Test model',sw_version:'1'}]:{value:{}};}};
 card._connectionState=true;card._lastHistory=Date.now();card._tick();
 assert.equal(card._snapshot.total,21);
 await card._bootstrap();assert.equal(card.shadowRoot.querySelector('[data-device-model]').textContent,'Test model');
 card.shadowRoot.querySelector('[data-scene]').value='Balanced Output';await card._changeScene();await card._toggleOutput('c1');await card._toggleLowCurrent();
 assert.deepEqual(writes.map(x=>x[2].entity_id),[`select.${prefix}charging_scene`,`switch.${prefix}c1_output`,`switch.${prefix}usb_a_low_current`]);
 await card._refreshHistory(true);
 const filter=new URLSearchParams(requests[0][1].split('?')[1]).get('filter_entity_id');
 assert.equal(filter,`sensor.${prefix}total_power,sensor.${prefix}c1_power,sensor.${prefix}c2_power,sensor.${prefix}c3_power,sensor.${prefix}usb_a_power`);
 assert.ok(card._buffer.points.some(p=>p.history&&p.v[0]===21));
 card.disconnectedCallback();await w.happyDOM.abort();
});
test('prefix validation rejects invalid values and changing device on an existing card',()=>{
 for(const entity_prefix of ['',null,5,'Sensor.bad_','bad-prefix_','bad']){
  if(entity_prefix===null)continue; // null/undefined select the safe generic fallback.
  assert.throws(()=>document.createElement('cuktech-studio').setConfig({entity_prefix}));
 }
 const card=document.createElement('cuktech-studio');card.setConfig({entity_prefix:prefix});
 assert.doesNotThrow(()=>card.setConfig({entity_prefix:prefix}));
 assert.throws(()=>card.setConfig({entity_prefix:'another_charger_'}),/Recreate/);
 assert.equal(card._prefix,prefix);card.disconnectedCallback();
});
