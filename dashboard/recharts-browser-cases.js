(async()=>{
const c=document.querySelector('cuktech-studio'),r=c.shadowRoot,q=s=>r.querySelector(s),checks=[];
const assert=(name,ok,detail)=>{checks.push({name,pass:!!ok,...(detail?{detail}: {})});if(!ok)throw Error(name+' '+JSON.stringify(detail));};
const wait=ms=>new Promise(a=>setTimeout(a,ms));
await wait(800);
const root=c._powerChart,mount=q('[data-recharts-mount]'),settings=q('[data-settings]'),range=q('[data-range="1"]');
range.focus();c._drawChart();await wait(80);
assert('stable root/mount/control focus on redraw',root===c._powerChart&&mount===q('[data-recharts-mount]')&&r.activeElement===range);
assert('no restart of animations on telemetry redraw',(c._motions?.size||0)===0,{motions:c._motions?.size});
assert('five real Recharts cubic areas',r.querySelectorAll('.recharts-area-curve').length===5&&[...r.querySelectorAll('.recharts-area-curve')].every(p=>p.getAttribute('d').includes('C')));
assert('measured sample markers rendered',r.querySelectorAll('.recharts-area-dots circle').length>10);
const plot=q('.chart-svg'),original=c._buffer.points,now=Date.now(),base=now-1200000;
const rows=Array.from({length:12},(_,i)=>({t:base+i*60000,v:[i===2?12.345:[10,80,12,70][i%4],20,20,5,0],history:true,sampleTimes:[base+i*60000-123,...Array(4).fill(base+i*60000)]}));
rows[5].gap=true;rows[8].v[0]=null;c._buffer.points=rows;c._drawChart();await wait(100);
const ps=[...r.querySelectorAll('.recharts-area-curve')];
assert('null and outage paths are segmented',(ps[0].getAttribute('d').match(/M/g)||[]).length===3&&(ps[1].getAttribute('d').match(/M/g)||[]).length===2);
assert('coincident traces share geometry',ps[1].getAttribute('d')===ps[2].getAttribute('d'));
const b=plot.getBoundingClientRect(),w=c._chartWindow,p=rows[2],x=b.left+(p.t-w.start)/(w.end-w.start)*b.width;
plot.dispatchEvent(new PointerEvent('pointermove',{clientX:x,clientY:b.top+10,pointerType:'mouse'}));
assert('hover tooltip exact value/time',!q('[data-chart-tooltip]').hidden&&q('[data-chart-tooltip]').textContent.includes('12.345 W')&&q('[data-chart-tooltip] small').title===new Date(p.sampleTimes[0]).toISOString());
plot.focus();plot.dispatchEvent(new KeyboardEvent('keydown',{key:'Home'}));plot.dispatchEvent(new KeyboardEvent('keydown',{key:'ArrowRight'}));plot.dispatchEvent(new KeyboardEvent('keydown',{key:'ArrowRight'}));
assert('keyboard selects original record',c._inspectionTime===p.t&&q('[data-chart-tooltip]').textContent.includes('12.345 W'));
plot.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape'}));
plot.dispatchEvent(new PointerEvent('pointerdown',{clientX:x,clientY:b.top+12,pointerType:'touch'}));
assert('touch tap selects original record',c._inspectionTime===p.t&&!q('[data-chart-tooltip]').hidden);
// SVG path coordinates use the renderer's viewport, not its transitioning CSS container.
const svg=ps[0].ownerSVGElement,svgWidth=svg.viewBox.baseVal.width||Number(svg.getAttribute('width')),svgHeight=svg.viewBox.baseVal.height||Number(svg.getAttribute('height'));
let within=true;
for(let i=0;i<5;i++){const path=ps[i],len=path.getTotalLength();for(let n=0;n<=1000;n++){const point=path.getPointAtLength(len*n/1000),t=w.start+point.x/svgWidth*(w.end-w.start),value=(1-point.y/svgHeight)*w.max;let j=rows.findIndex(row=>row.t>=t);if(j>0){const a=rows[j-1],z=rows[j];if(!a.gap&&!z.gap&&Number.isFinite(a.v[i])&&Number.isFinite(z.v[i]))within&&=value>=Math.min(a.v[i],z.v[i])-.15&&value<=Math.max(a.v[i],z.v[i])+.15;}}}
assert('monotone paths do not overshoot local measured extrema',within);
c._buffer.points=[rows[0]];c._inspectionTime=null;c._drawChart();await wait(60);
assert('sparse single point retains full selected hour',c._chartWindow.end-c._chartWindow.start===3600000&&r.querySelectorAll('.recharts-area-dots circle').length===5);
c._buffer.points=original;c._drawChart();await wait(60);
const oldRoot=c._powerChart,parent=c.parentNode,next=c.nextSibling;c.remove();
assert('disconnect unmounts renderer and clears timer',!c._powerChart&&!c._timer&&q('[data-recharts-mount]').childElementCount===0);
parent.insertBefore(c,next);await wait(150);
assert('reconnect creates one renderer',!!c._powerChart&&c._powerChart!==oldRoot&&r.querySelectorAll('.recharts-wrapper').length===1);
assert('no external runtime resources',performance.getEntriesByType('resource').every(e=>new URL(e.name).origin===location.origin));
return {checks,count:checks.length,failures:checks.filter(c=>!c.pass)};
})()