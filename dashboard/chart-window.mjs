// UI navigation limits, not a claim about recorder retention. Every selected
// window is requested from HA; empty/error responses remain explicit.
export const MIN_SPAN=5*60000,MAX_SPAN=24*3600000,LOOKBACK=30*86400000;
export class ChartWindow {
 constructor(){this.span=3600000;this.follow=true;this.end=null;}
 domain(now=Date.now()){const end=this.follow?now:this.end;return {start:end-this.span,end};}
 clamp(end,now){return Math.max(now-LOOKBACK+this.span,Math.min(now,end));}
 zoom(factor,now=Date.now()) {const d=this.domain(now),center=(d.start+d.end)/2;this.span=Math.max(MIN_SPAN,Math.min(MAX_SPAN,this.span*factor));this.end=this.clamp(center+this.span/2,now);this.follow=false;}
 pan(windows,now=Date.now()){this.end=this.clamp(this.domain(now).end+windows*this.span,now);this.follow=false;}
 fit(hours=1,now=Date.now()){const end=this.domain(now).end;this.span=Math.max(MIN_SPAN,Math.min(MAX_SPAN,hours*3600000));this.end=this.clamp(end,now);this.follow=false;}
 live(){this.follow=true;this.end=null;}
}
