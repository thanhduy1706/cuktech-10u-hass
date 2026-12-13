// Real Chromium, synthetic fixture only: no HA connection or hardware writes.
import {createRequire} from 'node:module';
const {chromium}=createRequire(import.meta.url)('playwright');
import {createServer} from 'node:http';
import {readFile,mkdir,writeFile} from 'node:fs/promises';
import {fileURLToPath} from 'node:url';
import assert from 'node:assert/strict';
const root=fileURLToPath(new URL('./',import.meta.url));
const evidence=fileURLToPath(new URL('./node_modules/.cache/responsive/',import.meta.url));
await mkdir(evidence,{recursive:true});
const server=createServer(async(req,res)=>{try{const path=decodeURIComponent(req.url.split('?')[0]);if(path.includes('..'))throw Error();res.setHeader('Content-Type',path.endsWith('.html')?'text/html':path.endsWith('.png')?'image/png':'text/javascript');res.end(await readFile(root+path));}catch{res.statusCode=404;res.end();}});
await new Promise(r=>server.listen(0,'127.0.0.1',r));
const browser=await chromium.launch({headless:true,executablePath:process.env.CHROMIUM_PATH});
const results=[];
try{
for(const colorScheme of ['light','dark'])for(const [width,height,cardWidth] of [[320,740],[375,667],[390,844],[1440,900],[844,390],[1440,900,320]]){
 const label=`${width}-${height}-${colorScheme}${cardWidth?`-card${cardWidth}`:''}`;
 const page=await browser.newPage({viewport:{width,height},colorScheme,timezoneId:'UTC',reducedMotion:'reduce'});
 const errors=[];page.on('pageerror',e=>errors.push(e.message));
 await page.route('**/*',route=>route.request().url().startsWith(`http://127.0.0.1:${server.address().port}/`)?route.continue():route.abort());
 await page.goto(`http://127.0.0.1:${server.address().port}/preview.html?scenario=live`,{waitUntil:'domcontentloaded',timeout:60000});
 await page.bringToFront();
 // Synthetic HA toolbar: the warning occupies this 56px, not extra page height.
 await page.locator('.fixture').evaluate(e=>{e.style.cssText='box-sizing:border-box;height:56px;display:flex;align-items:center;justify-content:center;padding:6px 16px';e.dataset.shell='synthetic-ha-toolbar';});
 await page.evaluate(()=>window.dispatchEvent(new Event('resize')));
 await page.locator('cuktech-studio [data-total]').waitFor();
 if(cardWidth)await page.locator('cuktech-studio').evaluate((e,w)=>{e.style.cssText=`display:block;width:${w}px;margin:auto`;},cardWidth);
 await page.waitForTimeout(300);
 if(!cardWidth && [375,390,1440].includes(width)){
  const settings=page.locator('cuktech-studio [data-settings]');
  await settings.hover();await page.mouse.down();
  assert.equal(await settings.evaluate(el=>getComputedStyle(el).transform),'none',label);
  await page.mouse.move(0,0);await page.mouse.up();
  const positions=await page.locator('cuktech-studio').evaluate(c=>{
   const sensors=Object.entries(c._hass.states).filter(([id])=>id.startsWith('sensor.')&&id.endsWith('_power')).map(([,v])=>v);
   const saved=sensors.map(v=>v.state);
   try{return [0,9.8,108.5].map(w=>{
    sensors.forEach(v=>v.state=String(w));c._tick();
    return [...c.shadowRoot.querySelectorAll('[data-settings],.power .unit,.port-watt small,.chart-panel')].map(el=>{
     const {x,y}=el.getBoundingClientRect();return [x,y];
    });
   });}finally{sensors.forEach((v,i)=>v.state=saved[i]);c._tick();}
  });
  for(const pos of positions)assert.deepEqual(pos,positions[0],label+' power layout shift');
 }
 const closed=await page.evaluate(()=>{
  const c=document.querySelector('cuktech-studio'),s=c.shadowRoot,rect=e=>{const r=e.getBoundingClientRect();return {x:r.x,y:r.y,right:r.right,bottom:r.bottom,width:r.width,height:r.height};};
  return {available:innerHeight-c.getBoundingClientRect().top,card:rect(c),scrollHeight:document.documentElement.scrollHeight,sections:['.studio','.wrap','.summary','.port-grid','.chart-panel','.section-head','.history-actions','.history-tools','[data-view-range]','.plot','.axis-x','.chart-meta'].map(q=>({name:q,...rect(s.querySelector(q)),css:getComputedStyle(s.querySelector(q)).cssText,padding:getComputedStyle(s.querySelector(q)).padding,rows:getComputedStyle(s.querySelector(q)).gridTemplateRows})),ports:[...s.querySelectorAll('[data-port]')].map(e=>({port:e.dataset.port,...rect(e)}))};
 });
 await writeFile(`${evidence}/${label}-closed-geometry.json`,JSON.stringify(closed,null,2));
 await page.screenshot({animations:'disabled',timeout:60000,path:`${evidence}/${label}-viewport.png`});
 await page.screenshot({animations:'disabled',timeout:60000,path:`${evidence}/${label}-closed.png`,fullPage:true});
 await page.evaluate(()=>{const c=document.querySelector('cuktech-studio'),h=window.fixtureHass;const scene=Object.keys(h.states).find(x=>x.startsWith('select.'));h.states[scene].state='Ultra-fast Single Charging';c.hass=h;});
 await page.locator('[data-scene]').click();
 await page.screenshot({animations:'disabled',timeout:60000,path:`${evidence}/${label}-scene.png`,fullPage:true});
 const report=await page.evaluate(()=>{
  const s=document.querySelector('cuktech-studio').shadowRoot,q=x=>s.querySelector(x),rect=e=>{const r=e.getBoundingClientRect();return {x:r.x,y:r.y,right:r.right,bottom:r.bottom,width:r.width,height:r.height};},intersect=(a,b)=>Math.min(a.right,b.right)-Math.max(a.x,b.x)>.5&&Math.min(a.bottom,b.bottom)-Math.max(a.y,b.y)>.5;
  const header=['.brand','.power','.summary-metrics','.fresh-block','.scene'].map(x=>({name:x,...rect(q(x))})),collisions=[];
  for(let i=0;i<header.length;i++)for(let j=i+1;j<header.length;j++)if(intersect(header[i],header[j]))collisions.push([header[i].name,header[j].name]);
  const controls=[...s.querySelectorAll('button,summary')].filter(e=>e.getClientRects().length&&getComputedStyle(e).visibility!=='hidden').map(e=>({name:e.getAttribute('aria-label')||e.textContent.trim(),...rect(e)}));
  return {card:rect(document.querySelector('cuktech-studio')),height:innerHeight,scrollHeight:document.documentElement.scrollHeight,width:innerWidth,scrollWidth:document.documentElement.scrollWidth,header,collisions,controls,range:q('[data-view-range]').textContent,list:rect(q('[data-scene-list]')),scene:rect(q('[data-scene]'))};
 });
 results.push({width,height,colorScheme,closed,...report,errors});
 await writeFile(`${evidence}/results.json`,JSON.stringify(results,null,2));
 if((width===375||width===390)&&!cardWidth){
  assert.equal(closed.scrollHeight,height,`closed mobile must fit synthetic HA shell: ${label}, available ${closed.available}, card ${closed.card.height}`);
  assert(closed.card.bottom<=height+.5,'card outside viewport');
 }
 assert.equal(closed.ports.length,4,'all four ports');
 assert(closed.sections.find(s=>s.name==='.plot').height>=80,'meaningful history plot');
 assert.equal(report.scrollWidth,width,'horizontal overflow');
 assert.deepEqual(report.collisions,[],`header overlap ${width} ${colorScheme}`);
 assert(report.list.x>=report.card.x&&report.list.right<=report.card.right,'popup outside card');
 for(const c of report.controls)assert(c.width>=43.9&&c.height>=43.9,`small control ${c.name}: ${c.width} × ${c.height}`);
 assert(!/UTC|GMT/.test(report.range),'timezone suffix');
 assert.equal(errors.length,0,errors.join('\n'));
 await page.keyboard.press('Escape');
 await page.locator('.history-tools summary').click();
 await page.screenshot({animations:'disabled',timeout:60000,path:`${evidence}/${label}-tools.png`,fullPage:true});
 const tools=await page.locator('.history-tools').evaluate(e=>[...e.querySelectorAll('button')].map(b=>({label:b.textContent.trim(),width:b.clientWidth,scroll:b.scrollWidth,height:b.getBoundingClientRect().height})));
 assert(tools.every(b=>b.scroll<=b.width&&b.height>=43.9),`tools content overflow: ${JSON.stringify(tools)}`);
 await page.close();
}
console.log(`PASS ${results.length} viewport/theme cases; screenshots and geometry: ${evidence}`);
}finally{await browser.close();server.close();}
