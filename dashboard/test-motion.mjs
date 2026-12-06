import {test,after} from 'node:test';
import assert from 'node:assert/strict';
import {chargingMotion} from './cuktech-motion.mjs';
import {Window} from 'happy-dom';
import {PREFIX,PORTS} from './cuktech-model.mjs';
const w=new Window({settings:{disableCSSFileLoading:true,disableJavaScriptFileLoading:true}});
for(const k of ['window','document','HTMLElement','customElements','ResizeObserver'])globalThis[k]=w[k];
await import('./cuktech-studio.js');
after(()=>{document.body.replaceChildren();w.happyDOM.abort();});
const motion=(power,previous=0,extra={})=>chargingMotion({fresh:true,supplying:true,power,...extra},previous);
test('visual bands classify actual finite watts, exact boundaries and sensible duration ranges',()=>{
 for(const [watts,tier] of [[.1,1],[14.99,1],[15,2],[44.99,2],[45,3],[89.99,3],[90,4],[140,4]]){
  const m=motion(watts);assert.equal(m.tier,tier);assert.ok(m.duration>=850&&m.duration<=2800);
 }
 for(const watts of [0,-1,NaN,Infinity,null,undefined,'20'])assert.deepEqual(motion(watts,4),{tier:0,duration:0});
 for(const extra of [{fresh:false},{supplying:false},{supplying:null}])assert.equal(motion(100,4,extra).tier,0);
});
test('2W hysteresis on all three thresholds, jumps and immediate reset/reconnect classification',()=>{
 for(const [threshold,lower] of [[15,1],[45,2],[90,3]]){
  assert.equal(motion(threshold+1.99,lower).tier,lower);
  assert.equal(motion(threshold+2,lower).tier,lower+1);
  assert.equal(motion(threshold-2,lower+1).tier,lower+1);
  assert.equal(motion(threshold-2.01,lower+1).tier,lower);
 }
 assert.equal(motion(120,1).tier,4);assert.equal(motion(1,4).tier,1);
 const reset=motion(100,4,{fresh:false});assert.equal(motion(15,reset.tier).tier,2);
 assert.equal(motion(0,4).tier,0);
});
const entity=(state,t=new Date().toISOString())=>({state:String(state),attributes:{last_update:t,last_sample:t,sample_fresh:true,connected:true}});
function fixture(){const card=document.createElement('cuktech-studio');card.setConfig({});card._bootstrap=()=>{};card._refreshHistory=()=>{};
 const states={[`sensor.${PREFIX}total_power`]:entity(120)};
 for(const [i,id] of PORTS.entries()){states[`sensor.${PREFIX}${id}_power`]=entity([10,30,65,100][i]);states[`binary_sensor.${PREFIX}${id}_supplying_power`]=entity('on');}
 const hass={states,connection:{connected:true}};card.hass=hass;return {card,hass,q:s=>card.shadowRoot.querySelector(s)};}
test('real telemetry sets bands; no remount, unknown/stale power and supplying stop immediately',()=>{
 const {card,hass,q}=fixture(),nodes=[...card.shadowRoot.querySelectorAll('.port-card')];assert.deepEqual(nodes.map(n=>n.dataset.motionTier),['1','2','3','4']);
 card._editNames();const input=q('[data-name-input]');input.value='unsaved';input.focus();card.hass=hass;assert.equal(q('[data-port="c1"]'),nodes[0]);assert.equal(q('[data-name-input]'),input);assert.equal(input.value,'unsaved');
 hass.states[`sensor.${PREFIX}c1_power`]=entity('unknown');card.hass=hass;assert.equal(nodes[0].dataset.motionTier,'0');
 hass.states[`sensor.${PREFIX}c2_power`]=entity(30,new Date(Date.now()-180000).toISOString());card.hass=hass;assert.equal(nodes[1].dataset.motionTier,'0');
 hass.states[`binary_sensor.${PREFIX}c3_supplying_power`]=entity('off');card.hass=hass;assert.equal(nodes[2].dataset.motionTier,'0');
 hass.connection.connected=false;card.hass=hass;assert.ok(nodes.every(n=>n.dataset.motionTier==='0'));
 hass.connection.connected=true;card.hass=hass;assert.equal(nodes[3].dataset.motionTier,'4');card.remove();
});
test('Settings/form entrance and mocked save pending are explicit and cleanup on failure',async()=>{
 const {card,hass,q}=fixture();let finish;hass.callWS=()=>new Promise(r=>finish=r);
 const calls=[];card._motion=(node,frames,options)=>calls.push({node,options});
 card._openSettings();assert.equal(calls[0].node,q('dialog'));card._editNames();assert.equal(calls.length,7);
 const promise=card._saveNames();assert.equal(q('[data-save-names]').textContent,'Saving…');assert.equal(q('[data-save-names]').getAttribute('aria-busy'),'true');assert.ok(q('[data-name-input]').disabled);
 hass.callWS=async()=>({value:{c1:'mismatch'}});finish({});await promise;
 assert.equal(q('[data-save-names]').getAttribute('aria-busy'),'false');assert.equal(q('[data-save-names]').textContent,'Save names');assert.ok(!q('[data-name-input]').disabled);assert.match(q('[data-name-error]').textContent,/not saved/);assert.ok(!q('[data-name-editor]').hidden);card._closeSettings();card.remove();
});
test('hidden/reduced motion disables every loop and native motion is cancellation-safe',()=>{
 const {card,q}=fixture(),css=q('style').textContent;
 assert.match(css,/:host\(\[data-hidden\]\).*::before/);assert.match(css,/animation:none!important;transition:none!important/);
 let count=0,canceled=0;const node=q('[data-total]');node.animate=()=>{count++;return {cancel(){canceled++;},finished:Promise.resolve()};};
 Object.defineProperty(document,'hidden',{value:false,configurable:true});w.matchMedia=()=>({matches:false});card._motion(node,[]);assert.equal(count,1);card._stopMotion();assert.equal(canceled,1);
 Object.defineProperty(document,'hidden',{value:true,configurable:true});card._motion(node,[]);assert.equal(count,1);
 Object.defineProperty(document,'hidden',{value:false,configurable:true});w.matchMedia=()=>({matches:true});card._motion(node,[]);assert.equal(count,1);card.remove();
});