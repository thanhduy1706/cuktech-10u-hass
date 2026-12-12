// Synthetic local fixture only. No authenticated HA or hardware access.
export async function checkPowerHistory() {
  if(!window.fixtureHass || !document.title.includes('Local test fixture'))throw Error('Local synthetic fixture required');
  const c=document.querySelector('cuktech-studio'),r=c.shadowRoot,q=s=>r.querySelector(s),wait=ms=>new Promise(a=>setTimeout(a,ms)),checks=[];
  const check=(name,ok,detail)=>{checks.push({name,pass:!!ok,detail});if(!ok)throw Error(name+': '+JSON.stringify(detail));};
  clearInterval(c._timer);c._timer=null;c._stopMotion();
  // Freeze fixture history and disable network-free fixture refresh during gestures.
  c._queueHistory=()=>{};c._recordedWindow=[];c._historyState='ready';
  const end=Date.now()-1000,start=end-3600000;c._navigation.follow=false;c._navigation.end=end;c._navigation.span=3600000;
  const show=async rows=>{c._buffer.points=rows;c._inspectionTime=null;c._drawChart();await wait(100);};
  const point=(t,v)=>({t,v,sampleTimes:Array(5).fill(t),history:true});
  const sparse=Array.from({length:12},(_,i)=>point(start+100000+i*240000,[12.345+i,20,20,5,0]));
  sparse[5].gap=true;sparse[8].v[0]=null;
  await show(sparse);
  let paths=[...r.querySelectorAll('.recharts-area-curve')];
  check('null and outage gaps retained',(paths[0].getAttribute('d').match(/M/g)||[]).length===3&&(paths[1].getAttribute('d').match(/M/g)||[]).length===2);
  check('coincident port traces retain same geometry',paths[1].getAttribute('d')===paths[2].getAttribute('d'));
  check('Total solid slate with distinct coincident port strokes',!paths[0].getAttribute('stroke-dasharray')&&paths[0].getAttribute('stroke-width')==='3'&&paths[0].getAttribute('stroke')==='#94a3b8'&&paths[1].getAttribute('stroke-dasharray')==='7 4'&&paths[2].getAttribute('stroke-dasharray')==='2 4');
  const p=q('.chart-svg'),b=p.getBoundingClientRect(),row=sparse[2],x=b.left+(row.t-start)/3600000*b.width;
  const move=()=>p.dispatchEvent(new PointerEvent('pointermove',{clientX:x,clientY:b.top+15,pointerType:'touch'}));
  move();check('touch inspect exact original reading',c._inspectionTime===row.t&&q('[data-chart-tooltip]').textContent.includes('14.345 W'));
  check('independent exact tooltip timestamp',q('[data-chart-tooltip] small').title===new Date(row.t).toISOString());
  const before=c._navigation.end;move();check('inspection does not pan',c._navigation.end===before);
  p.focus();p.dispatchEvent(new KeyboardEvent('keydown',{key:'Home'}));check('keyboard Home',c._inspectionTime===sparse[0].t);
  p.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape'}));check('Escape dismisses',q('[data-chart-tooltip]').hidden);
  const root=c._powerChart,mount=q('[data-recharts-mount]');let draws=0,originalDraw=c._drawChart.bind(c);c._drawChart=()=>{draws++;originalDraw();};
  for(let i=0;i<24;i++)p.dispatchEvent(new WheelEvent('wheel',{deltaX:1,shiftKey:true,cancelable:true}));
  await wait(150);c._drawChart=originalDraw;check('wheel burst coalesced to one chart redraw',draws===1,{events:24,draws});
  check('renderer root and mount stable',root===c._powerChart&&mount===q('[data-recharts-mount]'));
  q('[data-chart-pan]').click();check('Pan explicit pressed mode',c._panMode&&q('[data-chart-pan]').getAttribute('aria-pressed')==='true');q('[data-chart-pan]').click();
  c._navigation.end=end;c._navigation.span=3600000;
  await show([point(start+100000,[10,10,null,null,null])]);check('single sample full domain',c._chartWindow.end-c._chartWindow.start===3600000&&q('[data-chart-empty]').hidden);
  await show([point(start+100000,[null,null,null,null,null])]);check('all-null honest empty',!q('[data-chart-empty]').hidden&&q('[data-export-chart]').disabled);
  const dense=Array.from({length:3600},(_,i)=>point(start+i*1000,[40+20*Math.sin(i/80),20+10*Math.sin(i/80),20+10*Math.sin(i/80),null,null]));
  await show(dense);
  const samples=[];for(let n=0;n<50;n++){const t=performance.now();move();samples.push(performance.now()-t);}samples.sort((a,b)=>a-b);
  check('dense fixture retains all original observations',c._chartSamples().length===3600);
  check('no unbounded chart animations',q('[data-recharts-mount]').getAnimations({subtree:true}).length===0);
  const asyncRows=[point(start+100000,[5,null,null,null,null]),point(start+100123,[5,6,null,null,null])];asyncRows[1].sampleTimes=[start+100000,start+100123,null,null,null];
  await show(asyncRows);c._inspectionTime=asyncRows[1].t;c._inspectChart();
  check('independent series observation time not receipt time',q('[data-chart-tooltip] small').title===new Date(start+100000).toISOString());
  await show(sparse);
  const oldClick=HTMLAnchorElement.prototype.click;let download=null;HTMLAnchorElement.prototype.click=function(){download={name:this.download,url:this.href};};
  try{await c._downloadChart();}finally{HTMLAnchorElement.prototype.click=oldClick;}
  check('PNG export creates actual local blob',download?.name.endsWith('.png')&&download.url.startsWith('blob:'));
  const image=new Image();image.src=download.url;await image.decode();
  const canvas=document.createElement('canvas');canvas.width=image.width;canvas.height=image.height;const context=canvas.getContext('2d');context.drawImage(image,0,0);
  const pixelA=context.getImageData(0,0,1,1).data,pixelB=context.getImageData(200,200,1,1).data;
  check('PNG decoded at export resolution with opaque background',image.width===1800&&image.height===1050&&pixelA[3]===255&&pixelB[3]===255);
  check('only local runtime resources',performance.getEntriesByType('resource').every(e=>new URL(e.name).origin===location.origin));
  return {checks,failures:checks.filter(x=>!x.pass),denseInspectionMs:{p50:samples[25],p95:samples[47],max:samples[49]},synthetic:true};
}
