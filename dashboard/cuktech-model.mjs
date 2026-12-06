// Pure data and safety helpers. No authentication or device writes.
export const PREFIX = 'cuktech_10_ultra_';
export const PORTS = ['c1', 'c2', 'c3', 'usb_a'];
export const SERIES = ['total', ...PORTS];
export const SCENES = ['AI Smart', 'Digital Ecosystem', 'Ultra-fast Single Charging', 'Ultra-fast Single Port', 'Balanced Output'];
export const STALE_MS = 120_000;
export const LABEL_KEY = 'cuktech_studio_labels_v1';
export function numberState(entity) {
  const value = entity?.state;
  if (typeof value !== 'string' && typeof value !== 'number') return null;
  if (String(value).trim() === '') return null;
  const n = Number(value);
  return Number.isFinite(n) ? n : null;
}
export function updateTime(entity) {
  const value = entity?.attributes?.last_update;
  if (value == null || value === '') return null;
  const t = typeof value === 'number' ? (value < 1e12 ? value * 1000 : value) : Date.parse(value);
  return Number.isFinite(t) ? t : null;
}
export function freshness(entity, connected, now = Date.now()) {
  if (!connected) return 'offline';
  const t = updateTime(entity);
  if (t == null) return 'missing';
  return now - t > STALE_MS || t > now + 30_000 ? 'stale' : 'live';
}
function booleanState(entity) {
  return entity?.state === 'on' ? true : entity?.state === 'off' ? false : null;
}
// Explicit production suffixes plus known older dashboard aliases. Commands resolve
// only existing entities; an absent switch is never guessed.
export function entityId(states, prefix, domain, id, kind) {
  const port=id==='usb_a'?'a':id;
  const suffix=kind==='output'?`${port}_enabled`:id==='scene'?'charging_scene':`${port}_${kind}`;
  const primary=`${domain}.${prefix}${suffix}`;
  const legacy=`${domain}.${prefix}${id}_${kind}`;
  return states?.[primary]?primary:states?.[legacy]?legacy:null;
}
export function propertyTime(entity) {
  const a=entity?.attributes;
  if(a?.sample_fresh!==true || a.last_sample==null)return null;
  const v=a.last_sample;
  const t=typeof v==='number'?(v<1e12?v*1000:v):Date.parse(v);
  return Number.isFinite(t)?t:null;
}
export function propertyFresh(entity,now=Date.now()) {
 const t=propertyTime(entity);return t!==null&&now-t<=STALE_MS&&t<=now+30000;
}
export function snapshot(states = {}, connected = false, now = Date.now(), prefix = PREFIX) {
  const sensor=states[`sensor.${prefix}total_power`];
  const get=(domain,id,kind)=>states[entityId(states,prefix,domain,id,kind)];
  const ports=PORTS.map(id=>{
    const binary=get('binary_sensor',id,'supplying_power'),attr=binary?.attributes||{};
    const power=get('sensor',id,'power');
    const link=connected&&attr.connected===true;
    const fresh=link&&propertyFresh(power,now)&&propertyFresh(binary,now);
    const status=!connected||attr.connected===false?'offline':numberState(power)==null?'missing':fresh?(numberState(power)>0&&booleanState(binary)===true?'live':'idle'):(freshness(power,connected,now)==='stale'?'stale':'unverified');
    const value=kind=>numberState(get('sensor',id,kind));
    return {id,power:value('power'),powerUpdated:propertyTime(power),voltage:value('voltage'),current:value('current'),energy:value('energy'),
      energyUnit:get('sensor',id,'energy')?.attributes?.unit_of_measurement||'Wh',supplying:booleanState(binary),connected:typeof attr.connected==='boolean'?attr.connected:null,deviceConnected:null,
      output:booleanState(get('switch',id,'output')),status,updated:propertyTime(binary),
      charging:fresh&&booleanState(binary)===true&&Number.isFinite(value('power'))&&value('power')>0,
      diagnostics:Object.fromEntries(Object.entries(attr).filter(([k])=>['connected','active','supplying_power_estimate','electrical_record','bytes_le','raw_hex','state_byte','protocol_byte','power_est_w','voltage_est_v','current_est_a','last_sample','sample_fresh'].includes(k)))};
  });
  const live=connected&&numberState(sensor)!==null&&propertyFresh(sensor,now)&&ports.every(p=>p.status==='live'||p.status==='idle');
  const status=!connected?'offline':live?(numberState(sensor)>0&&ports.some(p=>p.charging)?'live':'idle'):numberState(sensor)==null?'missing':freshness(sensor,connected,now)==='stale'?'stale':'unverified';
  return {status,updated:propertyTime(sensor)??updateTime(sensor),total:numberState(sensor),ports,
    energy:numberState(states[`sensor.${prefix}total_energy`]),energyUnit:states[`sensor.${prefix}total_energy`]?.attributes?.unit_of_measurement||'Wh',
    lowCurrent:booleanState(states[`switch.${prefix}usb_a_low_current`])};
}
export function escapeHTML(value) {
  return String(value ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
}
export function cleanLabels(value = {}) {
  return Object.fromEntries(PORTS.map(id => [id, typeof value?.[id] === 'string' ? value[id].trim().slice(0, 48) : '']));
}
export const labelReadRequest = () => ({type:'frontend/get_user_data', key:LABEL_KEY});
export const labelWriteRequest = value => ({type:'frontend/set_user_data', key:LABEL_KEY, value:cleanLabels(value)});
export function sceneRequest(option, nativeOptions, prefix = PREFIX) {
  if (!SCENES.includes(option) || !Array.isArray(nativeOptions) || !nativeOptions.includes(option)) return null;
  return {domain:'select',service:'select_option',data:{entity_id:`select.${prefix}charging_scene`,option}};
}

export function historyPoints(rows, prefix = PREFIX) {
  const events = [];
  for (const group of Array.isArray(rows) ? rows : []) {
    if (!Array.isArray(group)) continue;
    const id = group.find(row => row.entity_id)?.entity_id;
    const i = SERIES.findIndex(key => id === `sensor.${prefix}${key==='usb_a'?'a':key}_power` || id === `sensor.${prefix}${key}_power`);
    if (i < 0) continue;
    for (const row of group) {
      const t = Date.parse(row.last_updated || row.last_changed);
      if (Number.isFinite(t)) events.push({t, i, n:numberState(row)});
    }
  }
  events.sort((a,b) => a.t-b.t);
  const held = Array(5).fill(null), sampleTimes = Array(5).fill(null), points = [];
  for (let i=0;i<events.length;) {
    const t=events[i].t; held.fill(null);sampleTimes.fill(null);
    while (i<events.length && events[i].t===t) { held[events[i].i]=events[i].n; sampleTimes[events[i].i]=t; i++; }
    points.push({t,v:[...held],sampleTimes:[...sampleTimes],history:true});
  }
  return points;
}
export function mergePoints(existing, incoming, {max=2400,since=-Infinity}={}) {
  const map = new Map();
  for (const point of [...existing,...incoming]) {
    if (!Number.isFinite(point.t) || point.t<since) continue;
    const previous=map.get(point.t);
    // A known disconnect/stale boundary must survive a history refresh.
    map.set(point.t, previous?.gap ? previous : point);
  }
  const sorted=[...map.values()].sort((a,b)=>a.t-b.t);
  if(sorted.length<=max) return sorted;
  if(max<2) return max===1?sorted.slice(-1):[];
  // Bound memory without throwing away the start of the displayed period.
  // Preserve outage boundaries before filling the remaining uniform samples.
  const keep=new Set([0,sorted.length-1]);
  const gaps=sorted.map((p,i)=>p.gap?i:-1).filter(i=>i>=0);
  for(const i of gaps.slice(Math.max(0,gaps.length-(max-2)))) keep.add(i);
  const remaining=max-keep.size;
  for(let j=1;j<=remaining;j++) {
    let index=Math.round(j*(sorted.length-1)/(remaining+1));
    while(keep.has(index)&&index<sorted.length-1)index++;
    while(keep.has(index)&&index>0)index--;
    keep.add(index);
  }
  return [...keep].sort((a,b)=>a-b).map(i=>sorted[i]);
}
export class ChartBuffer {
  constructor({max=2400,window=86400000}={}) { this.max=max;this.window=window;this.points=[];this.lastLive=null;this.wasLive=false; }
  merge(points,now=Date.now()) { this.points=mergePoints(this.points,points,{max:this.max,since:now-this.window}); }
  ingest(s,now=Date.now()) {
    const valid=status=>status==='live'||status==='idle';
    const live=!['offline','stale'].includes(s.status)&&(valid(s.status)||s.ports.some(p=>valid(p.status)));
    if(!live){
      if(this.wasLive)this.merge([{t:now,gap:true,v:Array(5).fill(null)}],now);
      this.wasLive=false;return;
    }
    const observations=new Map();
    const add=(i,t,value)=>{
      if(!Number.isFinite(t)||!Number.isFinite(value))return;
      let row=observations.get(t);if(!row){row={t,v:Array(5).fill(null),sampleTimes:Array(5).fill(null),history:false};observations.set(t,row);}
      row.v[i]=value;row.sampleTimes[i]=t;
    };
    if(valid(s.status))add(0,s.updated,s.total);
    s.ports.forEach((p,i)=>{if(valid(p.status))add(i+1,p.powerUpdated===undefined?s.updated:p.powerUpdated,p.power);});
    // Retain original observation times, including idle zero; no receipt-time vertices.
    this.merge([...observations.values()],now);this.lastLive=s.updated;this.wasLive=true;
  }
}
export function chartPaths(points,start,end,width=900,height=200) {
  const selected=points.filter(p=>p.t>=start && p.t<=end);
  // Carry the most recent historical reading into the selected window.
  const before=points.filter(p=>p.t<start).at(-1);
  if(before && !before.gap) selected.unshift({...before,t:start});
  const peak=Math.max(1,...selected.flatMap(p=>p.gap?[]:p.v.filter(Number.isFinite)));
  const max=Math.max(10,Math.ceil(peak/10)*10);
  const x=t=>((t-start)/Math.max(1,end-start)*width).toFixed(2);
  const y=n=>(height-Math.max(0,n)/max*height).toFixed(2);
  const paths=SERIES.map((_,i)=>{
    let d='',pen=false,last=null;
    for(const p of selected) {
      const value=p.v[i];
      if(p.gap || !Number.isFinite(value)) {pen=false;last=null;continue;}
      d+=pen?` H${x(p.t)} V${y(value)}`:` M${x(p.t)} ${y(value)}`;
      pen=true;last=p;
    }
    // Recorded history uses sample-and-hold; live data never extends to now.
    if(last?.history && pen) d+=` H${x(end)}`;
    return d.trim();
  });
  const dots=SERIES.map((_,i)=>{
    const p=selected.filter(p=>!p.gap&&Number.isFinite(p.v[i])).at(-1);
    return p?{x:Number(x(p.t)),y:Number(y(p.v[i])),value:p.v[i],t:p.t}:null;
  });
  // Close every original step segment independently; never fill through a gap.
  const areas=paths.map(path=>path.split(/(?=M)/).filter(s=>s.trim()).map(segment=>{
    const coords=segment.match(/-?\d+(?:\.\d+)?/g), first=coords[0];
    const horizontal=[...segment.matchAll(/H(-?\d+(?:\.\d+)?)/g)];
    const last=horizontal.at(-1)?.[1]||first;
    return `${segment} L${last} ${height} L${first} ${height} Z`;
  }).join(' '));
  return {paths,areas,dots,max,count:selected.filter(p=>!p.gap&&p.v.some(Number.isFinite)).length};
}