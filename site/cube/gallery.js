import {t,num,amount,language} from './labels.js';
import {periodLabels,band} from './model.js';
import {drawParticles,loadPoints,ready} from './particles.js';
import {allowAutoplay,transport} from './motion.js';
import {$,el,icon,action,tool,link,group,reduced,offline,filmTile,poster,stopLive,startLive,backdrop} from './widgets.js';

const info=$('info'),dialog=$('details');
backdrop(info);backdrop(dialog);
let current=null;
export function showGuide(specs){
  const head=el('div','bar'),body=el('div','body');
  head.append(el('h2','',t('title')),tool('close','close',()=>info.close()));
  const legend=el('div','legend');
  for(let i=1;i<=4;i++){
    if(!specs.legend[i-1])continue;
    const b=el('span','',specs.legend[i-1]+' · '+num(specs.rows.filter(x=>band(x)===i).length));
    b.style.setProperty('--col',periodLabels[i]);legend.append(b);
  }
  body.append(el('p','',t(specs.set==='standard'?'allNote':'collectionNote')),legend,el('p','',t('yearNote')),el('p','',t('fieldNote')),el('p','',t('viewNote')),el('p','',t('dotNote')),
    el('p','',t('weightNote')),el('p','',t('screenNote')),el('p','',t('settingNote')));
  body.append(el('p','',t('wheels')+' '+num(specs.methods.wheels)+'  ·  '+t('bounds')+' '+num(specs.methods.bounds)+(specs.methods.frame?' · '+t('frame')+' '+num(specs.methods.frame):'')+'  ·  '+t('totalDots',{n:num(specs.samples)})+(specs.methods.preview?'  ·  '+t('preview')+' '+specs.methods.preview:'')));
  if(offline)body.append(el('p','',t('offline')));
  body.append(el('small','',t('owner')));
  info.replaceChildren(head,body);info.setAttribute('aria-label',t('guide'));info.showModal();
}
function drawDetail(){
  const s=current;if(!s||!dialog.open||!s.overlay||!ready(!!s.specs.extra))return;
  const side=Math.min(s.picture.clientWidth||s.view.clientWidth,s.view.clientHeight);
  drawParticles(s.canvas,s.cell,s.state,Math.min(1000,Math.round(side*Math.max(devicePixelRatio,1.45))));
}
window.addEventListener('pelican-theme',drawDetail);
function updateControls(){
  const s=current;
  const tools=el('div','tools'),item=s.cell.items[s.index];
  const mode=group(action('photos','photo',()=>setMode(false),!s.overlay),action('points','points',()=>setMode(true),s.overlay));
  if(!s.overlay)tools.append(el('span','pos',(s.index+1)+' / '+s.cell.len));
  if(s.state.view!=='free'&&s.cell.traced)tools.append(mode);
  if(item.motion&&!item.stillOnly&&!s.overlay&&!offline){
    tools.append(tool(s.playing?'pause':'play',s.playing?'pause':'play',()=>{
      s.clock?.set(false);
      if(s.playing)pause();else play();
    }));
  }
  if(s.overlay){
    tools.append(tool('register','align',()=>{s.state.align=!s.state.align;drawDetail();updateControls();updateCaption()},s.state.align));
  }
  tools.append(tool('close','close',()=>dialog.close()));
  s.head.replaceChildren(el('h2','',s.cell.title),tools);
}
function setMode(on){
  if(!current||current.overlay===on)return;
  current.clock?.set(false);
  current.overlay=on;
  showItem();
}
function play(){
  const s=current,item=s?.cell.items[s.index];
  if(!s||!item.motion||item.stillOnly||s.overlay||offline||document.hidden)return;
  s.playing=true;updateControls();
  const live=startLive(s.picture,item,{detail:true,fail:()=>{
    if(s!==current||s.cell.items[s.index]!==item)return;
    s.playing=false;s.flag.textContent=t('unavailable');s.flag.hidden=false;updateControls();
  }});
  if(live?.tagName==='IFRAME')live.addEventListener('focus',()=>s.clock?.set(false));
}
function pause(){
  const s=current;if(!s)return;
  s.playing=false;stopLive(s.picture);updateControls();
}
function updateCaption(){
  const s=current,cell=s.cell,item=cell.items[s.index];
  const meta=el('div','meta'),links=el('div','links');
  if(s.overlay){
    const methods=['wheels','bounds','frame','preview'].map(k=>[k,cell.items.filter(x=>x.method===k).length]).filter(x=>x[1]);
    meta.append(el('strong','',t('covered',{n:num(cell.traced)})+'  ·  '+t('totalDots',{n:num(cell.items.reduce((sum,x)=>sum+x.points,0))})),
      el('small','',methods.map(([k,n])=>t(k)+' '+n).join('  ·  ')+'  /  '+t(s.state.align?'register':'raw')));
    const quarters=[1,2,3,4].map(q=>cell.items.filter(x=>band(x)===q).length);
    if(quarters.filter(Boolean).length>1){
      const legend=el('small','legend');
      for(let i=0;i<4;i++)if(quarters[i]){
        const key=el('span','',s.specs.legend[i]+' · '+num(quarters[i]));
        key.style.setProperty('--col',periodLabels[i+1]);legend.append(key);
      }
      meta.append(legend);
    }
    links.append(action(s.state.emphasis?'highlight':'equal','points',()=>{
      s.state.emphasis=!s.state.emphasis;drawDetail();updateCaption();
    },s.state.emphasis));
    s.flag.textContent=s.state.emphasis&&cell.traced>1?t('highlight')+'  #'+cell.cover.n:'';
  }else{
    const title=el('strong','','#'+item.n+'  ·  '+item.model+'  ·  '+item.date);
    title.title=item.model+' · '+item.date;
    const setting=t('setting')+' · '+t(item.state)+(item.effort?' / '+item.effort:'');
    const parts=[t(item.scope),t(item.family),item.author||t('unknown'),t(item.medium),setting];
    if(item.claim!=='source-label')parts.unshift(t(item.claim));
    if(item.sourceUnverified)parts.unshift(t('sourceUnverified'));
    if(item.warning)parts.push(item.warning);
    if(item.quant)parts.push(t('quant')+' '+item.quant);
    if(item.level&&item.level!==item.effort)parts.push(t('history')+' '+item.level);
    const caption=el('small','',parts.join('   ·   '));
    caption.title=parts.join('\n');
    meta.append(title,caption);
    if(cell.len>1){
      const active=s.state.chosen.includes(item.id);
      const pin=action(active?'restore':'keep',active?'reset':'align',()=>{
        s.state.chosen=s.state.chosen.filter(id=>!cell.items.some(x=>x.id===id));
        if(!active)s.state.chosen.unshift(item.id);
        s.onChoose(s.state.chosen,cell.key);
        dialog.close();
      },active);
      links.append(pin);
    }
    if(item.source)links.append(link('source',item.source));
    const slug=({'zh-CN':'','en':'en/','ru':'ru/','pt-BR':'pt-BR/'})[language()];
    links.append(link('archive','https://pelicanmap.aveniqa.com/'+slug+'specimens/'+encodeURIComponent(item.id)+'/'));
    s.flag.textContent=item.stillOnly?t('staticSource'):offline&&item.motion?t('offline'):'';
  }
  s.flag.hidden=!s.flag.textContent;
  s.caption.replaceChildren(meta,links);
}
function showItem(){
  const s=current,item=s.cell.items[s.index];
  dialog.dataset.active=item.n;
  if(s.controls)s.controls.hidden=s.overlay;
  if(s.compare){
    s.compare.hidden=s.overlay||!s.reference;
    s.toggle.setAttribute('aria-pressed',String(!!s.reference));
    s.toggle.querySelector('span').textContent=t(s.reference?'releaseRef':'lockRef');
    s.toggle.setAttribute('aria-label',s.toggle.textContent);
    s.time.textContent=item.date+' · #'+item.n;
    if(s.reference&&s.compare.lastChild)s.compare.lastChild.textContent='B  ·  #'+item.n+'  ·  '+item.date;
    s.progress.value=s.index;
    s.progress.setAttribute('aria-valuetext',s.time.textContent);
  }
  stopLive(s.picture);s.playing=false;
  s.picture.replaceChildren();
  s.picture.style.aspectRatio=s.overlay?'1':String(item.aspect);
  const hasArrows=!s.overlay&&s.cell.len>1;
  s.prev.hidden=s.next.hidden=!hasArrows;
  updateControls();updateCaption();
  if(s.focus)s.focus.setAttribute('aria-pressed','false');
  const focus=s.strip.children[s.index];
  if(focus){
    focus.setAttribute('aria-pressed',String(!s.overlay));
    s.strip.scrollTo({left:focus.offsetLeft-s.strip.offsetLeft-(s.strip.clientWidth-focus.offsetWidth)/2,
      behavior:s.focus&&!reduced()?'smooth':'instant'});
    s.focus=focus;
  }
  if(!s.overlay){
    s.picture.append(poster(item,true));
    if(!reduced())s.picture.animate([{opacity:.45,transform:'translateX(9px)'},{opacity:1,transform:'none'}],
      {duration:Math.min(240,540/(s.clock?.speed||1)),easing:'ease-out'});
    if(item.motion&&!item.stillOnly&&!offline&&!reduced())play();
  }else{
    s.picture.append(s.canvas);
    if(ready(!!s.specs.extra))drawDetail();
    else{
      s.flag.textContent=t('loading');s.flag.hidden=false;
      loadPoints(s.specs).then(()=>{if(current===s&&s.overlay){drawDetail();updateCaption()}})
        .catch(()=>{if(current===s&&s.overlay)s.flag.textContent=t('error')});
    }
  }
}
function navigate(dir,manual=true){
  const s=current;
  if(!s)return;
  if(manual){s.clock?.set(false);s.clock?.reset()}
  s.overlay=false;s.index=(s.index+dir+s.cell.len)%s.cell.len;
  if(s.reference===s.cell.items[s.index]&&s.cell.len>1)s.index=(s.index+dir+s.cell.len)%s.cell.len;
  showItem();
}
function compareWithCurrent(s){
  s.clock.reset();
  if(s.reference){
    s.reference=null;
    s.compare.replaceChildren();s.compare.hidden=true;
    s.strip.querySelector('.held')?.classList.remove('held');
    showItem();return;
  }
  const ref=s.reference=s.cell.items[s.index];
  s.focus.classList.add('held');
  const fixed=el('div','reference');
  fixed.append(poster(ref,true,true),el('b','','A  ·  #'+ref.n+'  ·  '+ref.date));
  const handle=el('input','splitter');
  handle.type='range';handle.min=0;handle.max=100;handle.value=50;
  handle.setAttribute('aria-label',t('split'));
  handle.title=t('split');
  handle.oninput=()=>s.compare.style.setProperty('--split',handle.value+'%');
  handle.onpointerdown=()=>s.clock.set(false);
  handle.oninput();
  s.compare.replaceChildren(fixed,handle,el('b','counterpart'));
  if(s.cell.len===2)s.clock.set(false);
  navigate(1,false);
}
function initSlides(s){
  s.controls=el('div','slide-controls');
  if(s.cell.len<2){s.controls.hidden=true;return}
  s.compare=el('div','compare');s.compare.hidden=true;s.view.append(s.compare);
  s.clock=transport('slides',{
    auto:allowAutoplay(),advance:()=>navigate(1,false),interval:3200,
    blocked:()=>current!==s||s.overlay||!dialog.open,
    change:on=>{if(on&&s.reference&&s.cell.len===2)compareWithCurrent(s)}
  });
  s.time=el('span','stamp');
  s.progress=el('input','scrub');
  s.progress.type='range';s.progress.min=0;s.progress.max=s.cell.len-1;
  s.progress.setAttribute('aria-label',t('scrub'));
  s.progress.onpointerdown=()=>s.clock.set(false);
  s.progress.oninput=()=>{s.clock.set(false);s.clock.reset();s.index=+s.progress.value;showItem()};
  s.toggle=action('lockRef','compare',()=>compareWithCurrent(s),false);
  s.controls.append(s.clock.node,s.time,s.progress,s.toggle);
  // Do not move the target while someone is interacting with a game, link or strip.
  for(const target of [s.picture,s.strip,s.caption]){
    target.addEventListener('pointerdown',()=>s.clock.set(false));
    target.addEventListener('wheel',()=>s.clock.set(false),{passive:true});
    target.addEventListener('focusin',()=>s.clock.set(false));
  }
}
export function openGallery(cell,state,specs,opener,onChoose,initial=cell.cover){
  const s={cell,state:{...state},specs,index:cell.items.indexOf(initial),overlay:false,opener,onChoose};
  current=s;
  s.head=el('div','bar');s.view=el('div','viewer');s.picture=el('div','picture');
  s.caption=el('div','caption');s.strip=el('div','strip');
  s.strip.setAttribute('aria-label',t('photos'));
  s.canvas=el('canvas');s.flag=el('span','flag');
  s.prev=tool('prev','prev',()=>navigate(-1));s.prev.classList.add('arr');
  s.next=tool('next','next',()=>navigate(1));s.next.classList.add('arr','next');
  s.view.append(s.picture,s.prev,s.next,s.flag);
  for(const [i,row] of cell.items.entries()){
    const slot=el('button');slot.title='#'+row.n+' · '+row.model+' · '+row.date;
    slot.dataset.n=row.n;
    const img=filmTile(row);
    slot.append(img,el('small','','#'+row.n));
    slot.addEventListener('click',()=>{s.clock?.set(false);s.clock?.reset();s.index=i;s.overlay=false;showItem()});
    s.strip.append(slot);
  }
  s.strip.hidden=cell.len<=1;
  initSlides(s);
  dialog.replaceChildren(s.head,s.view,s.controls,s.caption,s.strip);
  dialog.setAttribute('aria-label',cell.title+' · '+amount(cell.len));
  dialog.showModal();showItem();
  dialog.querySelector('[data-cmd="close"]')?.focus({preventScroll:true});
  s.observer=new ResizeObserver(()=>{if(s===current&&s.overlay)drawDetail()});
  s.observer.observe(s.view);
}
dialog.addEventListener('keydown',e=>{
  if(e.target.matches('input,select'))return;
  if(e.code==='Space'&&current?.clock&&!current.overlay&&!e.repeat){
    e.preventDefault();current.clock.set(!current.clock.running);return;
  }
  if(e.key==='ArrowLeft'||e.key==='ArrowRight'){e.preventDefault();navigate(e.key==='ArrowLeft'?-1:1)}
});
dialog.addEventListener('cancel',()=>stopLive(dialog));
dialog.addEventListener('beforetoggle',e=>{if(e.newState==='closed')stopLive(dialog)});
dialog.addEventListener('close',()=>{
  if(!current||dialog.open)return;
  const s=current;
  current=null;
  s.clock?.destroy();delete dialog.dataset.active;
  s.observer?.disconnect();stopLive(dialog);dialog.replaceChildren();
  if(s.opener?.isConnected)s.opener.focus({preventScroll:true});
});
document.addEventListener('visibilitychange',()=>{
  if(document.hidden){current?.clock?.set(false);if(current?.playing)pause()}
});
window.addEventListener('blur',()=>requestAnimationFrame(()=>{
  if(dialog.open&&document.activeElement?.matches('#details iframe'))current?.clock?.set(false);
}));
matchMedia('(prefers-reduced-motion: reduce)').addEventListener('change',e=>{
  if(e.matches){current?.clock?.set(false);if(current?.playing)pause()}
});
