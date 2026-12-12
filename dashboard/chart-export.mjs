// Rasterize the current local Recharts SVG. No network, resampling or telemetry writes.
import {localStamp} from './chart-time.mjs';
const NS='http://www.w3.org/2000/svg';
const styleProperties=['fill','fill-opacity','stroke','stroke-width','stroke-opacity','stroke-dasharray','opacity','font-family','font-size','font-weight','text-anchor','dominant-baseline'];
export function chartImageSVG({svg,start,end,max=100,visible,colors,labels,theme,points}){
 if(!svg||!svg.querySelector('.recharts-area-curve'))throw Error('No rendered chart to export');
 const doc=svg.ownerDocument,root=doc.createElementNS(NS,'svg');
 root.setAttribute('xmlns',NS);root.setAttribute('width','1800');root.setAttribute('height','1050');root.setAttribute('viewBox','0 0 1800 1050');
 const add=(tag,attrs,text)=>{const n=doc.createElementNS(NS,tag);for(const [k,v]of Object.entries(attrs))n.setAttribute(k,String(v));if(text!==undefined)n.textContent=text;root.append(n);return n;};
 const dark=theme==='dark',ink=dark?'#e5eef6':'#132a41',muted=dark?'#a3b6c7':'#52667a';
 add('rect',{width:1800,height:1050,fill:dark?'#101c29':'#f6f8fb'});
 add('text',{x:70,y:76,fill:ink,'font-family':'sans-serif','font-size':32,'font-weight':700},'Power History');
 add('text',{x:70,y:118,fill:muted,'font-family':'sans-serif','font-size':20},`${localStamp(start)} — ${localStamp(end)} · Watts`);
 const clone=svg.cloneNode(true),originals=[svg,...svg.querySelectorAll('*')],copies=[clone,...clone.querySelectorAll('*')];
 originals.forEach((node,i)=>{const style=doc.defaultView.getComputedStyle(node);for(const p of styleProperties){const v=style.getPropertyValue(p);if(v)copies[i].style.setProperty(p,v);}copies[i].style.animation='none';copies[i].style.transition='none';});
 const box=svg.getBoundingClientRect();clone.setAttribute('viewBox',svg.getAttribute('viewBox')||`0 0 ${box.width} ${box.height}`);clone.setAttribute('x','150');clone.setAttribute('y','180');clone.setAttribute('width','1580');clone.setAttribute('height','690');clone.setAttribute('preserveAspectRatio','none');clone.querySelectorAll('path,line').forEach(n=>n.setAttribute('vector-effect','non-scaling-stroke'));root.append(clone);
 for(let i=0;i<=4;i++){const y=180+i*690/4;add('text',{x:125,y:y+7,fill:muted,'font-family':'sans-serif','font-size':20,'text-anchor':'end'},`${Number((max*(1-i/4)).toFixed(2))} W`);const t=start+(end-start)*i/4;add('text',{x:150+i*1580/4,y:918,fill:muted,'font-family':'sans-serif','font-size':20,'text-anchor':i===0?'start':i===4?'end':'middle'},localStamp(t,{date:false,seconds:true}));}
 add('text',{x:1730,y:945,fill:muted,'font-family':'sans-serif','font-size':16,'text-anchor':'end'},'Original observations; breaks indicate missing readings');
 let x=70;visible.forEach((on,i)=>{if(!on)return;add('line',{x1:x,y1:965,x2:x+32,y2:965,stroke:colors[i],'stroke-width':4});add('text',{x:x+44,y:972,fill:ink,'font-family':'sans-serif','font-size':22},labels[i]);x+=i===0?240:205;});
 // Exact source timestamps/nulls retained as metadata, not invented display samples.
 add('metadata',{},JSON.stringify({start,end,theme,visible,points:points.filter(p=>p.t>=start&&p.t<=end).map(p=>({t:p.t,v:visible.flatMap((on,i)=>on?[{series:i,value:p.v[i],timestamp:p.sampleTimes?.[i]??null}]:[]),gap:!!p.gap}))}));
 return new XMLSerializer().serializeToString(root);
}
export async function downloadChartPNG(snapshot){
 const source=chartImageSVG(snapshot),url=URL.createObjectURL(new Blob([source],{type:'image/svg+xml;charset=utf-8'}));
 let imageURL;
 try{
  const image=new Image();image.src=url;await image.decode();
  const canvas=document.createElement('canvas');canvas.width=1800;canvas.height=1050;
  const context=canvas.getContext('2d');if(!context)throw Error('Canvas unavailable');context.drawImage(image,0,0);
  const blob=await new Promise((resolve,reject)=>canvas.toBlob(b=>b?resolve(b):reject(Error('PNG encoding failed')),'image/png'));
  imageURL=URL.createObjectURL(blob);const a=document.createElement('a');a.href=imageURL;a.download=`power-history-${new Date(snapshot.end).toISOString().replaceAll(':','-')}.png`;document.body.append(a);a.click();a.remove();
 }finally{URL.revokeObjectURL(url);if(imageURL)setTimeout(()=>URL.revokeObjectURL(imageURL),30000);}
}
