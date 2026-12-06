import React, {useId} from 'react';
import {createRoot} from 'react-dom/client';
import {flushSync} from 'react-dom';
import {AreaChart, Area, XAxis, YAxis, CartesianGrid, ResponsiveContainer} from 'recharts';

// Each series retains its own observations and explicit unavailable boundaries.
// Monotone interpolation is visual only: no added observations or overshoot of local extrema.
export function preparePowerChart(points,start,end) {
  const rows=points.filter(p=>p.t>=start&&p.t<=end).map(p=>({t:p.t,...Object.fromEntries(Array.from({length:5},(_,i)=>['s'+i,!p.gap&&Number.isFinite(p.v[i])?p.v[i]:null]))}));
  const max=Math.max(10,Math.ceil(Math.max(1,...rows.flatMap(r=>[0,1,2,3,4].map(i=>r['s'+i]??0)))/10)*10);
  const series=Array.from({length:5},(_,i)=>rows.filter((r,j)=>{const p=points.filter(p=>p.t>=start&&p.t<=end)[j];return p.gap||p.sampleTimes?.[i]===p.t||(!p.sampleTimes&&Number.isFinite(p.v?.[i]));}));
  return {rows,series,max,count:rows.filter(r=>[0,1,2,3,4].some(i=>r['s'+i]!==null)).length,dots:[0,1,2,3,4].map(i=>{const p=rows.findLast(r=>r['s'+i]!==null);return p?{x:(p.t-start)/(end-start)*900,y:190-p['s'+i]/max*190,value:p['s'+i],t:p.t}:null;})};
}
function PowerChart({rows,series,start,end,max,colors,hidden}) {
  const id=useId().replaceAll(':','');
  return <ResponsiveContainer width="100%" height="100%" minWidth={1} minHeight={1} debounce={30}>
    <AreaChart data={rows} margin={{top:0,right:0,bottom:0,left:0}} accessibilityLayer={false}>
      <defs>{colors.map((color,i)=><linearGradient key={i} id={`${id}-fill-${i}`} x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stopColor={color} stopOpacity={i===0?0.065:0.035}/><stop offset="100%" stopColor={color} stopOpacity={0.008}/></linearGradient>)}</defs>
      <CartesianGrid vertical={false} stroke="var(--line)" strokeWidth={1} horizontalPoints={undefined}/>
      <XAxis type="number" dataKey="t" domain={[start,end]} hide allowDataOverflow/>
      <YAxis type="number" domain={[0,max]} ticks={[0,max/4,max/2,max*3/4,max]} hide allowDataOverflow/>
      {colors.map((color,i)=><Area key={i} data={series[i]} type="monotoneX" dataKey={'s'+i} hide={hidden.has(i)} connectNulls={false} stroke={color} strokeWidth={i===0?3:1.8} strokeOpacity={i===0?0.9:1} strokeLinecap="round" strokeLinejoin="round" fill={`url(#${id}-fill-${i})`} fillOpacity={1} isAnimationActive={false} activeDot={false} dot={false} />)}
    </AreaChart>
  </ResponsiveContainer>;
}
// The dashboard owns inspection/focus, this isolated root owns only its plot.
// Recharts tweening is disabled: exact samples stay exact, and finite host WAAPI
// reveal/range/legend transitions never restart on periodic telemetry updates.
export function mountPowerChart(node) {
  const root=createRoot(node);let destroyed=false;
  return {render(props){if(!destroyed)flushSync(()=>root.render(<PowerChart {...props}/>));},destroy(){if(!destroyed){destroyed=true;root.unmount();}}};
}