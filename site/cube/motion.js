// Playback clocks belong to the viewer. They never change an original's media rate.
import {t} from './labels.js';
import {el,control,icon,tool,poster,reduced} from './widgets.js';

export const allowAutoplay=()=>!reduced()&&new URLSearchParams(location.hash.slice(1)).get('play')!=='0';
const rates=[.5,1,2,4,8];
const memory={cruise:1,projection:1,slides:1};
for(const key of Object.keys(memory)){
  try{
    const value=Number(sessionStorage.getItem('atlas-speed-'+key));
    if(rates.includes(value))memory[key]=value;
  }catch{}
}
export function transport(key,{auto=false,advance,move,blocked,change,interval=3800}={}){
  const node=el('div','transport '+key);
  const button=control(key,'',t(key),()=>set(!running),false,'toggle',true);
  const select=el('select','rate');
  select.title=t('rate');
  select.setAttribute('aria-label',t('rate'));
  for(const rate of rates){
    const option=el('option','',String(rate)+'×');option.value=rate;
    select.append(option);
  }
  select.value=memory[key];
  select.onchange=()=>{
    memory[key]=Number(select.value);node.dataset.speed=select.value;
    try{sessionStorage.setItem('atlas-speed-'+key,select.value)}catch{}
  };
  select.onchange();
  const meter=el('i','progress');
  meter.append(el('i'));
  node.append(button,select);
  if(advance)node.append(meter);
  let running=false,time=0,last=0,frame=0,closed=false;
  function next(now){
    if(closed||!running)return;
    if(!node.isConnected){destroy();return}
    // A slow, unattended orbit needs fewer repaints than direct manipulation.
    if(move&&last&&now-last<12){frame=requestAnimationFrame(next);return}
    const dt=last?Math.min(100,now-last):0;
    last=now;
    if(!document.hidden&&!blocked?.()){
      const step=dt*memory[key];
      time+=step;
      if(move)move(step/1000,time/1000);
      if(advance){
        if(time>=interval){time%=interval;advance()}
        meter.firstChild.style.transform='scaleX('+(time/interval)+')';
      }
    }
    if(!closed&&running)frame=requestAnimationFrame(next);
  }
  function set(on){
    if(closed)return;
    cancelAnimationFrame(frame);last=0;
    running=on;
    node.dataset.running=String(running);
    button.setAttribute('aria-pressed',String(running));
    const label=t(running?'freeze':key);
    button.setAttribute('aria-label',label);
    button.title=label+' · '+t('spaceKey');
    button.replaceChildren(icon(running?'pause':'play'),el('span','',label));
    change?.(on);
    if(on)frame=requestAnimationFrame(next);
  }
  function reset(){time=last=0;if(advance)meter.firstChild.style.transform='scaleX(0)'}
  function destroy(){cancelAnimationFrame(frame);running=false;closed=true}
  set(auto);
  return {node,set,reset,destroy,get running(){return running},get speed(){return memory[key]}};
}

// A single calendar unit advances across the wall. Gaps stay dim. A work
// from a different period must never stand in for a missing comparison.
export function timeline(cube){
  const keys=cube.indexes.map(i=>cube.axes[i].key);
  const byYear=keys.includes('year'),byQuarter=keys.includes('q');
  const oneYear=new Set(cube.visible.map(x=>x.year)).size===1;
  const unit=work=>{
    const month=Number(work.date.slice(5,7));
    if(byQuarter)return t('monthIndex',{i:(month-1)%3+1});
    if(byYear)return 'Q'+work.q;
    if(oneYear)return work.date.slice(0,7);
    return work.year+' Q'+work.q;
  };
  const phases=Array.from(new Set(cube.visible.map(unit)));
  if(byQuarter)phases.sort((a,b)=>a.localeCompare(b,undefined,{numeric:true}));
  else phases.sort();
  const groups=cube.cells.map(cell=>{
    const slots=new Map();
    for(const work of cell.items){
      const id=unit(work);
      if(!slots.has(id))slots.set(id,[]);
      slots.get(id).push(work);
    }
    for(const works of slots.values())works.sort((a,b)=>a.date.localeCompare(b.date)||a.n-b.n);
    return slots;
  });
  return {phases,groups,unit};
}

export function startProjection(stage,cube,buttons,blocked,close){
  const {phases,groups}=timeline(cube);
  if(!phases.length)return;
  let index=0,cycle=0;
  const label=el('select','period-select');
  label.setAttribute('aria-label',t('period'));
  for(const [n,text] of phases.entries()){
    const opt=el('option','',text);opt.value=n;label.append(opt);
  }
  const clock=transport('projection',{auto:true,blocked,interval:3200,advance:()=>step(1)});
  const back=tool('prev','prev',()=>{clock.set(false);step(-1);clock.reset()});
  const forward=tool('next','next',()=>{clock.set(false);step(1);clock.reset()});
  clock.node.append(back,label,forward,tool('close','close',close));
  label.onchange=()=>{index=+label.value;clock.set(false);clock.reset();paint()};
  stage.classList.add('presenting');
  function paint(){
    const id=phases[index];
    stage.dataset.period=id;label.value=index;
    for(const [i,entry] of buttons.entries()){
      const list=groups[i].get(id)||[];
      const work=list[cycle%Math.max(1,list.length)];
      entry.slide=work;
      entry.spot?.remove();entry.spot=null;delete entry.el.dataset.slide;
      entry.el.disabled=!work;
      if(!work)continue;
      const picture=el('span','spotlight');
      const img=poster(work,'wall');img.alt='';
      const stamp=el('small','',work.date+'  ·  #'+work.n);
      picture.append(img,stamp);
      entry.el.append(picture);entry.spot=picture;entry.el.dataset.slide=work.n;
      if(!reduced())picture.animate([{opacity:0,transform:'translateY(4%) scale(.96)'},{opacity:1,transform:'none'}],
        {duration:Math.min(390,450/clock.speed),easing:'cubic-bezier(.23,.68,.15,1)'});
    }
  }
  function step(dir){
    index+=dir;
    if(index===phases.length){index=0;cycle++}
    if(index<0){index=phases.length-1;cycle=Math.max(0,cycle-1)}
    paint();
  }
  function destroy(){
    clock.destroy();
    stage.classList.remove('presenting');delete stage.dataset.period;
    for(const entry of buttons){
      entry.spot?.remove();entry.spot=entry.slide=null;entry.el.disabled=false;delete entry.el.dataset.slide;
    }
  }
  paint();return {clock,destroy};
}
