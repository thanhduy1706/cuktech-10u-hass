import {test} from 'node:test';
import assert from 'node:assert/strict';
import {ChartWindow,MIN_SPAN,MAX_SPAN,LOOKBACK} from './chart-window.mjs';
test('zoom bounds, clamped pan, fit and explicit Live follow',()=>{
 const now=1800000000000,w=new ChartWindow();
 assert.equal(w.domain(now).end,now);w.zoom(.5,now);assert.equal(w.follow,false);assert.equal(w.domain(now+10000).end,w.domain(now).end);
 for(let i=0;i<20;i++)w.zoom(.5,now);assert.equal(w.span,MIN_SPAN);
 for(let i=0;i<20;i++)w.zoom(2,now);assert.equal(w.span,MAX_SPAN);
 w.pan(-1000,now);assert.equal(w.domain(now).start,now-LOOKBACK);w.pan(1000,now);assert.equal(w.domain(now).end,now);assert.equal(w.follow,false);
 w.fit(6,now);assert.equal(w.span,6*3600000);assert.equal(w.follow,false);w.live();assert.equal(w.domain(now+5000).end,now+5000);
});
test('historical window is pinned across incoming samples; pan preserves duration',()=>{
 const now=1800000000000,w=new ChartWindow();w.pan(-1,now);const d=w.domain(now);assert.deepEqual(w.domain(now+10000),d);w.pan(-.5,now);assert.equal(w.domain(now).end,d.end-w.span/2);assert.equal(w.domain(now).end-w.domain(now).start,d.end-d.start);
});
