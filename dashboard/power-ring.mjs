// MiniWatts adaptation: web share dial, not the native battery/capacity gauge.
// Palette adapted from Theme.swift, Copyright 2026 ZhaoHe Studio, Apache-2.0.
// Local modifications: four measured output shares; no cell or capacity inference.
// See licenses/MiniWatts-LICENSE and licenses/MiniWatts-NOTICE.
export const PORT_COLORS=['#35dfff','#3fe08c','#b49bff','#ffb443'];
export function powerRing(snapshot={}) {
 const ports=snapshot.ports||[];
 const available=['live','idle'].includes(snapshot.status)&&ports.length===4&&ports.every(p=>['live','idle'].includes(p.status));
 const values=ports.map(p=>Number.isFinite(p.power)&&p.power>0?p.power:0);
 const sum=available?values.reduce((a,b)=>a+b,0):0;
 let offset=0;
 const segments=values.map((power,i)=>{
  const share=sum>0?power/sum:0;
  const segment={id:ports[i].id,power,share,offset,color:PORT_COLORS[i]};offset+=share;return segment;
 });
 return {total:Number.isFinite(snapshot.total)?snapshot.total:null,sum,available,segments};
}
