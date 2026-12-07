// Local preview only. Import in a real Chromium tab after preview.html is ready.
// This never uses an HA connection: the preview's service boundary is replaced by a mock.
export async function checkMobileLayout({interaction=false}={}) {
  if (!window.fixtureHass || !document.title.includes('Local test fixture')) throw Error('Local fixture required');
  const card=document.querySelector('cuktech-studio'), root=card.shadowRoot;
  const q=s=>root.querySelector(s), rect=e=>e.getBoundingClientRect();
  const failures=[], check=(ok,message)=>{if(!ok)failures.push(message);};
  const within=(child,parent,label)=>{const a=rect(child),b=rect(parent);check(a.left>=b.left-1&&a.right<=b.right+1&&a.top>=b.top-1&&a.bottom<=b.bottom+1,label);};
  const overlap=(a,b)=>{a=rect(a);b=rect(b);return Math.min(a.right,b.right)-Math.max(a.left,b.left)>1&&Math.min(a.bottom,b.bottom)-Math.max(a.top,b.top)>1;};
  check(document.documentElement.scrollWidth<=innerWidth,'document horizontal overflow');
  for(const selector of ['.brand','.power','.summary-metrics','.fresh-block','.scene'])within(q(selector),q('.summary'),`${selector} outside header`);
  const parts=[...root.querySelectorAll('.summary>.brand,.summary>.power,.summary>.summary-metrics,.summary>.fresh-block,.summary>.scene')];
  for(let i=0;i<parts.length;i++)for(let j=i+1;j<parts.length;j++)check(!overlap(parts[i],parts[j]),`header collision ${parts[i].className}/${parts[j].className}`);
  for(const port of root.querySelectorAll('.port-card')){
    within(port,q('.port-grid'),'port outside grid');
    for(const child of port.querySelectorAll('.port-top,.port-watt,.port-status,.metrics,[data-output-toggle]'))within(child,port,`port child outside ${child.className}`);
  }
  within(q('.plot'),q('.chart-panel'),'plot outside panel');
  check(rect(q('.plot')).height>=139,'plot too short');
  for(const button of root.querySelectorAll('.summary button,.port-grid button,.chart-panel button,.foot button')){
    const r=rect(button);if(!r.width||!r.height)continue;
    check(r.width>=43.9&&r.height>=43.9,`small control ${button.getAttribute('aria-label')||button.textContent}`);
    check(r.left>=-1&&r.right<=innerWidth+1,'control outside viewport');
  }
  const arrow=q('.scene-chevron'),button=q('[data-scene]');
  check(arrow.tagName.toLowerCase()==='svg','chevron must be SVG');
  check(Math.abs(rect(arrow).width-16)<.1&&Math.abs(rect(arrow).height-16)<.1,'chevron dimensions');
  check(Math.abs((rect(arrow).top+rect(arrow).bottom)-(rect(button).top+rect(button).bottom))<1,'chevron not centered');
  let keyboard=null;
  if(interaction){
    const hass=window.fixtureHass, scene=Object.values(hass.states).find(x=>Array.isArray(x.attributes?.options));
    for(const e of Object.values(hass.states))e.attributes={...e.attributes,last_update:new Date().toISOString()};
    const calls=[];hass.callService=async(...args)=>{calls.push(args);scene.state=args[2].option;card.hass=hass;};card.hass=hass;
    check(!button.disabled,'fresh fixture mode disabled');
    button.focus();const key=k=>root.activeElement.dispatchEvent(new KeyboardEvent('keydown',{key:k,bubbles:true,cancelable:true}));
    key('ArrowDown');const list=q('[data-scene-list]');check(!list.hidden,'ArrowDown did not open popup');
    within(list,document.documentElement,'popup outside document');
    check([...list.children].every(x=>rect(x).height>=44),'option target too small');
    key('End');check(root.activeElement===list.lastElementChild,'End focus');key('Home');check(root.activeElement===list.firstElementChild,'Home focus');
    key('Escape');check(list.hidden&&root.activeElement===button,'Escape focus restore');
    button.click();key('ArrowDown');key('Enter');await Promise.resolve();check(calls.length===1&&calls[0][0]==='select'&&calls[0][1]==='select_option'&&calls[0][2].entity_id===Object.keys(hass.states).find(id=>hass.states[id]===scene)&&scene.attributes.options.includes(calls[0][2].option),'exact mocked scene write');
    button.click();document.body.dispatchEvent(new PointerEvent('pointerdown',{bubbles:true,composed:true}));check(list.hidden,'outside dismissal');
    scene.state='Ultra-fast Single Charging';card.hass=hass;
    within(q('[data-scene-value]'),button,'long label outside button');
    check(Math.abs((rect(arrow).top+rect(arrow).bottom)-(rect(button).top+rect(button).bottom))<1,'long label chevron baseline');
    scene.state='unavailable';card.hass=hass;check(button.disabled&&list.hidden,'unavailable not disabled/closed');
    within(q('[data-scene-value]'),button,'unavailable label outside button');
    scene.state='AI Smart';card.hass=hass;button.click();
    keyboard={mockCalls:calls.length,popupOpen:!list.hidden,longLabel:true,unavailable:true};
  }
  const geometry=Object.fromEntries(['.summary','.port-grid','.chart-panel','.plot','.foot'].map(s=>[s,rect(q(s)).toJSON()]));
  return {viewport:[innerWidth,innerHeight],failures,geometry,keyboard,scrollHeight:document.documentElement.scrollHeight};
}
