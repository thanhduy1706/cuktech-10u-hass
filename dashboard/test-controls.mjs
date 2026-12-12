import {test,after} from 'node:test';
import assert from 'node:assert/strict';
import {Window} from 'happy-dom';
import {PREFIX,PORTS} from './cuktech-model.mjs';
const w=new Window({settings:{disableCSSFileLoading:true,disableJavaScriptFileLoading:true}});for(const k of ['window','document','HTMLElement','customElements','ResizeObserver'])globalThis[k]=w[k];
await import('./cuktech-studio.js');after(()=>{for(const c of document.querySelectorAll('cuktech-studio'))c.remove();w.happyDOM.abort();});
const e=(state,attributes={})=>({state,attributes:{last_update:new Date().toISOString(),...attributes}});
function fixture(){const calls=[],states={
 [`sensor.${PREFIX}total_power`]:e('0'),[`select.${PREFIX}charging_scene`]:e('AI Smart',{options:['AI Smart','Balanced Output','Injected']}),
 ...Object.fromEntries(PORTS.flatMap(id=>[[`switch.${PREFIX}${id}_output`,e('on')],[`binary_sensor.${PREFIX}${id}_supplying_power`,e('off')]])),[`switch.${PREFIX}usb_a_low_current`]:e('off')};
 const card=document.createElement('cuktech-studio');card.setConfig({});card._bootstrap=()=>{};card._refreshHistory=()=>{};
 const hass={states,connection:{connected:true},callService:async(...a)=>calls.push(a)};card.hass=hass;
 return {card,hass,states,calls,q:s=>card.shadowRoot.querySelector(s)};}
test('scene applies once without confirmation, shows authoritative value even focused, pending until HA update',async()=>{
 const {card,hass,states,calls,q}=fixture();w.confirm=()=>{throw Error('Must not confirm');};const s=q('[data-scene]');s.focus();s.value='Balanced Output';await card._changeScene();
 assert.equal(calls.length,1);assert.deepEqual(calls[0],['select','select_option',{entity_id:`select.${PREFIX}charging_scene`,option:'Balanced Output'}]);assert.equal(s.value,'AI Smart');assert.equal(s.disabled,true);await card._changeScene();assert.equal(calls.length,1);
 states[`select.${PREFIX}charging_scene`]=e('Balanced Output',{options:['AI Smart','Balanced Output']});card.hass=hass;assert.equal(s.value,'Balanced Output');assert.equal(s.disabled,false);
 states[`select.${PREFIX}charging_scene`].state='AI Smart';card.hass=hass;assert.equal(s.value,'AI Smart');assert.ok(!q('[data-scene-note]'),'confirmation text absent');assert.equal(s.querySelector('option[value="Injected"]'),null);card.remove();});
test('scene failures, stale, invalid choices and timeouts cannot leave optimistic values',async()=>{
 const {card,hass,calls,q}=fixture(),s=q('[data-scene]');s.value='Injected';await card._changeScene();assert.equal(calls.length,0);assert.equal(s.value,'AI Smart');
 hass.callService=async()=>{throw Error('Mock rejection');};s.value='Balanced Output';await card._changeScene();assert.equal(s.value,'AI Smart');assert.match(q('[data-control-error]').textContent,/failed/i);assert.equal(s.disabled,false);
 hass.callService=async()=>{};s.value='Balanced Output';await card._changeScene();for(const p of card._pending.values())p.deadline=0;card._syncControls();assert.equal(s.disabled,false);assert.match(q('[data-control-error]').textContent,/not confirmed/i);
 hass.states[`select.${PREFIX}charging_scene`].attributes.last_update=new Date(Date.now()-180000).toISOString();card.hass=hass;assert.equal(s.disabled,true);card.remove();});
test('four output toggles map exactly, enabled is not supplying, no optimism, low-current real setting',async()=>{
 const {card,hass,states,calls,q}=fixture();for(const id of PORTS){const b=q(`[data-output-toggle="${id}"]`);assert.ok(b);assert.equal(b.getAttribute('aria-checked'),'true');assert.match(q(`[data-port="${id}"] [data-port-status]`).textContent,/Last known/);
 await card._toggleOutput(id);assert.deepEqual(calls.at(-1),['switch','turn_off',{entity_id:`switch.${PREFIX}${id}_output`}]);assert.equal(b.getAttribute('aria-checked'),'true');assert.equal(b.disabled,true);await card._toggleOutput(id);assert.equal(calls.length,PORTS.indexOf(id)+1);
 states[`switch.${PREFIX}${id}_output`]=e('off');card.hass=hass;assert.equal(b.getAttribute('aria-checked'),'false');assert.equal(b.disabled,false);}
 await card._toggleOutput('arbitrary');assert.equal(calls.length,4);await card._toggleLowCurrent();assert.deepEqual(calls.at(-1),['switch','turn_on',{entity_id:`switch.${PREFIX}usb_a_low_current`}]);
 hass.connection.connected=false;card.hass=hass;assert.ok(PORTS.every(id=>q(`[data-output-toggle="${id}"]`).disabled));card.remove();});
test('native scenes without last_update use fresh real telemetry; unavailable and stale controls stay disabled',async()=>{const {card,hass,states,calls,q}=fixture();delete states[`select.${PREFIX}charging_scene`].attributes.last_update;card.hass=hass;assert.equal(q('[data-scene]').disabled,false);q('[data-scene]').value='Balanced Output';await card._changeScene();assert.equal(calls.length,1);for(const p of card._pending.values())p.deadline=0;card._tick();assert.match(q('[data-control-error]').textContent,/not confirmed/i);assert.equal(q('[data-scene]').disabled,false);states[`switch.${PREFIX}c1_output`]=e('unavailable');card.hass=hass;assert.equal(q('[data-output-toggle="c1"]').disabled,true);assert.equal(q('[data-output-toggle="c1"]').textContent,'—');await card._toggleOutput('c1');assert.equal(calls.length,1);states[`sensor.${PREFIX}total_power`].attributes.last_update=new Date(Date.now()-180000).toISOString();card._tick();assert.equal(q('[data-scene]').disabled,true);card.remove();});
test('unknown names hidden, explicit saved aliases have user provenance and never claim detection',()=>{const {card,q}=fixture();assert.ok(!q('[data-connected]'),'unknown attached caption absent');assert.equal(q('[data-alias="c1"]').hidden,true);card._labels={c1:'Unknown',c2:'My laptop',c3:'',usb_a:''};card._renderAliases();assert.equal(q('[data-alias="c1"]').hidden,true);assert.equal(q('[data-alias="c2"]').textContent,'Alias · My laptop');assert.equal(q('[data-alias="c2"]').dataset.provenance,'user-label');assert.doesNotMatch(card.shadowRoot.textContent,/Attached Unknown/);card.remove();});
test('footer metadata is absent while Settings retains async registry diagnostics and low-current state',async()=>{
 const {card,hass,q}=fixture();
 assert.ok(!q('.foot .info'),'footer metadata strip removed');
 assert.ok(q('[data-settings]'));assert.ok(q('[data-desktop-diagnostics]'));
 card._labelsLoaded=true;card._deviceLoaded=false;
 hass.callWS=async({type})=>type==='config/entity_registry/list'?[{entity_id:`sensor.${PREFIX}total_power`,device_id:'fixture-device'}]:[{id:'fixture-device',model:'CUKTECH 10 Ultra',sw_version:'fixture-1.2'}];
 card._openSettings();
 await Object.getPrototypeOf(card)._bootstrap.call(card);
 const text=q('[data-diagnostics]').textContent;
 assert.match(text,/CUKTECH 10 Ultra/);assert.match(text,/fixture-1.2/);assert.match(text,/Last device update/);
 assert.match(q('[data-desktop-device]').textContent,/fixture-1.2/);
 assert.equal(q('[data-low-toggle]').getAttribute('aria-checked'),'false');card._tick();card.remove();
});
test('header uses module-relative authentic logo, not typed branding',()=>{
 const {card,q}=fixture();card.setConfig({local_logo:true});const logo=q('.brand img');assert.ok(logo,'authentic logo image');
 assert.equal(logo.getAttribute('alt'),'CUKTECH');assert.match(logo.src,/\/cuktech-logo\.png$/);
 assert.ok(!q('.wordmark'));card.remove();
});
test('history window and inspection use fixed Vietnam local time without timezone suffix',()=>{
 const {card,q}=fixture(),start=Date.parse('2026-12-11T23:30:00Z'),end=start+3600000;
 card._syncNavigation(start,end);
 assert.equal(q('[data-view-range]').textContent,'Live · 12/12/2026 06:30 – 07:30');
 const p={t:start,v:[10,null,null,null,null],sampleTimes:[start,null,null,null,null]};card._chartWindow={start,end,max:20};card._sampleMap=new Map([[start,p]]);card._inspectionTime=start;card._inspectChart();
 assert.match(q('[data-chart-tooltip]').textContent,/12\/12\/2026 06:30:00/);assert.doesNotMatch(q('[data-chart-tooltip]').textContent,/UTC|GMT|23:30/);assert.equal(p.t,start);card.remove();
});
test('secondary history tools are expandable and ring caption remains accessible without crowding',()=>{
 const {card,q}=fixture();const tools=q('details.history-tools');assert.ok(tools,'secondary tools use native disclosure');assert.ok(tools.querySelector('summary'));for(const selector of ['[data-export-chart]','[data-chart-pan]','[data-nav=in]','[data-nav=out]','[data-nav=fit]','[data-nav=prev]','[data-nav=next]'])assert.ok(tools.querySelector(selector),selector);assert.ok(!tools.querySelector('[data-range]'));assert.ok(!tools.querySelector('[data-nav=live]'));assert.ok(q('[data-ring-caption]').classList.contains('sr-only'));card.remove();
});
test('Settings has real controls, focus trap, escape and focus return, no label form',()=>{const {card,q}=fixture();document.body.append(card);q('[data-settings]').focus();card._openSettings();const d=q('[data-settings-dialog]');assert.equal(d.open,true);const close=q('[data-settings-close]');assert.equal(card.shadowRoot.activeElement,close);const last=q('[data-reload-history]');last.focus();d.dispatchEvent(new w.KeyboardEvent('keydown',{key:'Tab',bubbles:true,cancelable:true}));assert.equal(card.shadowRoot.activeElement,close);close.focus();d.dispatchEvent(new w.KeyboardEvent('keydown',{key:'Tab',shiftKey:true,bubbles:true,cancelable:true}));assert.equal(card.shadowRoot.activeElement,last);d.dispatchEvent(new w.KeyboardEvent('keydown',{key:'Escape',bubbles:true,cancelable:true}));assert.equal(d.open,false);assert.equal(card.shadowRoot.activeElement,q('[data-settings]'));assert.ok(q('[data-name-editor]').hidden);assert.ok(q('[data-name-input]'));card.remove();});