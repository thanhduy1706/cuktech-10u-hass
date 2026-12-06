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
export function snapshot(states = {}, connected = false, now = Date.now(), prefix = PREFIX) {
  const sensor = states[`sensor.${prefix}total_power`];
  let status = freshness(sensor, connected, now);
  if (connected && numberState(sensor) === null) status = 'missing';
  return {
    status, updated: updateTime(sensor), total: numberState(sensor),
    energy: numberState(states[`sensor.${prefix}total_energy`]),
    energyUnit: states[`sensor.${prefix}total_energy`]?.attributes?.unit_of_measurement || 'Wh',
    lowCurrent: booleanState(states[`switch.${prefix}usb_a_low_current`]),
    ports: PORTS.map(id => {
      const binary = states[`binary_sensor.${prefix}${id}_supplying_power`];
      const attr = binary?.attributes || {};
      const value = type => numberState(states[`sensor.${prefix}${id}_${type}`]);
      return {id, power: value('power'), powerUpdated: updateTime(states[`sensor.${prefix}${id}_power`]), voltage: value('voltage'), current: value('current'), energy: value('energy'),
        energyUnit: states[`sensor.${prefix}${id}_energy`]?.attributes?.unit_of_measurement || 'Wh',
        supplying: booleanState(binary),
        // Integration connected is the charger BLE link, not an attached USB device.
        connected: typeof attr.connected === 'boolean' ? attr.connected : null,
        deviceConnected: null,
        output: booleanState(states[`switch.${prefix}${id}_output`]),
        status: freshness(binary, connected, now), updated: updateTime(binary)};
    })
  };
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
    const i = SERIES.findIndex(key => id === `sensor.${prefix}${key === 'total' ? 'total' : key}_power`);
    if (i < 0) continue;
    for (const row of group) {
      const t = Date.parse(row.last_updated || row.last_changed);
      if (Number.isFinite(t)) events.push({t, i, n:numberState(row)});
    }
  }
  events.sort((a,b) => a.t-b.t);
  const held = Array(5).fill(null), sampleTimes = Array(5).fill(null), points = [];
  for (let i=0;i<events.length;) {
    const t=events[i].t;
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
    if(s.status !== 'live') {
      if(this.wasLive) this.merge([{t:now,gap:true,v:Array(5).fill(null)}],now);
      this.wasLive=false;
      return;
    }
    if(s.updated == null || s.updated===this.lastLive) return;
    if(this.lastLive != null && s.updated < this.lastLive) return;
    this.merge([{t:s.updated,v:[s.total,...s.ports.map(p=>p.status==='live'?p.power:null)],sampleTimes:[s.updated,...s.ports.map(p=>p.powerUpdated??null)],history:false}],now);
    this.lastLive=s.updated; this.wasLive=true;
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