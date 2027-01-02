import {t,num,amount,changeLanguage,language} from './labels.js';
import {restoreState,serialize,buildCube,setSlice,clearSlices,setYear,selectPool,letters,views,name,periodLabels,band,inPool} from './model.js';
import {newCamera,angle,targets,nearest,homeView,halfPi,clamp,wireContext,projectScene,flatScene} from './scene.js';
import {loadPoints,drawParticles,ready,projectionPreview,previewMatches} from './particles.js';
import {entryData} from './entry.js';
import {openSheet,fieldScene,mosaicScene,renderAtlas,pick,sharpen} from './field.js';
import {$,el,control,tool,action,group,icon,offline,reduced,poster,startLive,stopLive} from './widgets.js';
import {allowAutoplay,transport,startProjection} from './motion.js';
import {orientation} from './orientation.js';
import {showGuide,openGallery} from './gallery.js';
import {closeMenu,chooseCube,chooseLanguage,sliceMenu,optionsMenu,summaryMenu,chooseFamilies,chooseYear} from './menu.js';

const stage=$('stage'),cells=$('cells'),labels=$('labels'),notice=$('notice');
const pageLanguage=document.documentElement.lang;
let state=restoreState(location.hash),specs,seed,cube,buttons=[],camera=newCamera();
let generation=0,dirty=false,zoomText,token=0,animating=false,toastTimer,transition=null;
let width=0,height=0,frame=0;
changeLanguage(pageLanguage);
const getCube=()=>cube;
const isFlat=()=>state.view!=='free';
const isParticles=()=>isFlat()&&state.points;
const isField=()=>!isFlat()&&state.field;
const isWall=()=>isFlat()&&!state.points&&state.mosaic;
const compass=orientation(stage,i=>$('slice-'+i).click(),changeView);
let tiles=[],allTiles=[],flight=null,projection=null,autofly=allowAutoplay();
let onScreen=true;
new IntersectionObserver(([entry])=>{onScreen=entry.isIntersecting;if(!onScreen)unhover()}).observe(stage);
const blocked=()=>!onScreen||popOpen()||!!drag||animating;
function stopClocks(){
  flight?.destroy();flight=null;
  projection?.destroy();projection=null;
}
function pauseFlight(){
  if(flight?.running)flight.set(false);
}
function orbit(){
  let phase=0;
  return transport('cruise',{auto:autofly,blocked:()=>blocked()||!isField()||!!active,
    change:on=>{
      autofly=on;unhover();
      if(flight){state.paused=!on;save()}
      if(!on)queueLayout();
    },
    move:(dt,time)=>{
      if(!dt||!cube.visible.length)return;
      camera.yaw=angle(camera.yaw+dt*.16);
      const rise=.10*Math.sin(time*.20);
      camera.pitch=clamp(camera.pitch+rise-phase,-halfPi+.055,halfPi-.055);
      phase=rise;
      camera.dolly=.022*(1-Math.cos(time*.31));
      layout();
    }});
}
function screen(){
  if(!isWall()||projection||!cube.visible.length)return;
  unhover();
  projection=startProjection(stage,cube,buttons,blocked,()=>{
    projection.destroy();projection=null;updateFooter();
  });
  updateFooter();
}
const popOpen=()=>!$('pop').hidden||$('details').open||$('info').open;
function save(){
  const hash=serialize(state,'zh-CN');
  if(location.hash!==hash){
    try{history.replaceState(null,'',location.pathname+location.search+hash)}
    catch{/* Some local file contexts disable History. All interactions are still available. */}
  }
}
function error(error,retry){
  console.error(error);
  notice.replaceChildren(el('span','',t('error')+'  '),action('retry','reset',retry));
  notice.hidden=false;stage.dataset.ready='error';
}
function enterYear(y){
  closeMenu();
  // Family rankings change between years. Keep the exact members of a
  // selected aggregate when drilling down instead of silently widening it.
  const a=cube.axes.find(axis=>axis.key==='family');
  const names=a?.picks.flatMap(id=>(a.groups.get(id)||[]).map(item=>item.family));
  setYear(state,y);
  if(names?.length)selectPool(state,'custom',Array.from(new Set(names)));
  fit(false);render();
}
function updateHeader(){
  const choose=$('choose');
  choose.replaceChildren(el('span','',t(state.preset)+(state.preset==='models'?' · '+state.family:'')),icon('angle'));
  choose.title=t('choose');
  choose.onclick=()=>chooseCube(choose,state,()=>{fit(false);render()});
  const pool=$('pool');
  pool.replaceChildren(el('span','',state.pool==='custom'?(state.include.length===1?t(state.include[0]):t('pickFamily',{n:state.include.length})):
    t(innerWidth<950?'compactFamilies':'allFamilies')),icon('angle'));
  pool.onclick=()=>chooseFamilies(pool,state,seed,()=>{fit(false);render()});
  const year=$('year'),back=$('back-years');
  const years=state.year==='all'?seed.years[0]+'–'+seed.years.at(-1):state.year;
  year.replaceChildren(el('span','',years),icon('angle'));
  year.title=t('yearNote');
  year.onclick=()=>chooseYear(year,state,seed,enterYear);
  back.hidden=state.year==='all';
  back.replaceChildren(icon('prev'),el('span','',t('allYears')));
  back.title=t('allYears');back.setAttribute('aria-label',t('allYears'));
  back.onclick=()=>enterYear('all');
  const scope=$('scope');
  scope.onclick=()=>summaryMenu(scope,state,cube,specs.total,seed,()=>{fit(false);render()});
  const n=cube.visible.length;
  scope.replaceChildren(el('em','',t(state.set)),el('span','',amount(n)));
  if(n!==cube.scope.length||cube.scope.length!==specs.total){
    const total=cube.visible.length!==cube.selected.length?cube.selected.length:cube.scope.length;
    const notes=el('small','','/ '+num(n===total?specs.total:total));
    scope.append(notes);
    scope.title=t('count',{n:num(cube.visible.length)})+' / '+t('count',{n:num(cube.selected.length)})+' / '+t('count',{n:num(specs.total)});
  }else scope.title=t(state.set==='standard'?'allNote':'collectionNote');
  scope.append(icon('angle'));
  scope.setAttribute('aria-label',t('summary')+'  '+scope.textContent);
  stage.setAttribute('aria-label',t('orientation')+' · '+t(state.view)+' · '+amount(n));
  const nav=$('views');
  nav.replaceChildren(...Object.keys(views).map(key=>action(key,key==='free'?'cube':key,()=>changeView(key),state.view===key)));
  nav.setAttribute('aria-label',t('views'));
  const read=tool('readAtlas','angle',()=>{
    const target=$('overview');target.tabIndex=-1;target.focus({preventScroll:true});
    target.scrollIntoView({behavior:reduced()?'instant':'smooth'});
  });
  if(document.fullscreenElement)read.hidden=true;
  $('utilities').replaceChildren(tool('guide','help',()=>{unhover();showGuide(specs)}),read);
}
function updateFooter(){
  const slices=$('slices');
  slices.replaceChildren();
  for(const a of cube.axes){
    const page=a.pages>1?' '+(a.page+1)+'/'+a.pages:'';
    const display=state.preset==='evolution'&&innerWidth<=1100?t(a.key==='year'?'shortYear':'short'+letters[a.i]):t(a.key);
    const chosen=a.picks.length===1?name(a,a.picks[0]):a.picks.length?display+' ×'+a.picks.length:display;
    const label=letters[a.i]+' · '+t(a.key);
    const b=control('slice',null,label,()=>sliceMenu(a.i,state,getCube,render,enterYear),undefined,a.picks.length?'filtered':'');
    b.id='slice-'+a.i;
    b.append(el('strong','',letters[a.i]),el('span','',chosen+page),icon('angle'));
    b.setAttribute('aria-haspopup','true');b.title=label+(a.picks.length?' · '+a.picks.map(k=>name(a,k)).join(', '):'');
    slices.append(b);
  }
  if(state.picks.some(x=>x.length)||state.pages.some(Boolean)){
    slices.append(tool('clear','reset',()=>{clearSlices(state);fit(false);render()}));
  }
  const context=$('context');
  context.replaceChildren();
  if(!isFlat()){
    const setSpace=on=>{state.field=on;fit(false);render()};
    context.append(group(action('field','field',()=>setSpace(true),state.field),action('grid','cube',()=>setSpace(false),!state.field)));
    if(state.field){
      if(!flight)flight=orbit();
      context.append(flight.node);
    }
    const hint=el('div','hint');hint.append(...['rotate','zoom'].map(k=>el('span','',t(k))));context.append(hint);
  }else{
    const switchMode=mode=>{state.points=mode==='points';state.mosaic=mode==='mosaic';render()};
    context.append(group(action('mosaic','wall',()=>switchMode('mosaic'),isWall()),
      action('single','photo',()=>switchMode('single'),!state.mosaic&&!state.points),
      action('points','points',()=>switchMode('points'),state.points)));
    if(isWall()&&cube.visible.length){
      if(projection)context.append(projection.clock.node);
      else context.append(action('screen','play',screen));
    }
    if(state.points){
      const align=action(state.align?'register':'raw','align',()=>{state.align=!state.align;updateFooter();schedulePoints();save()},state.align);
      const highlight=action('highlight','points',()=>{state.emphasis=!state.emphasis;updateFooter();schedulePoints();save()},state.emphasis);
      highlight.title=t('highlight')+' · '+t('weightNote');
      if(stage.clientWidth<420)highlight.querySelector('span').textContent=t('outline');
      const opts=tool('layer','set',e=>optionsMenu(e.currentTarget,state,()=>{
        align.setAttribute('aria-pressed',String(state.align));
        align.querySelector('span').textContent=t(state.align?'register':'raw');
        align.setAttribute('aria-label',t(state.align?'register':'raw'));
        highlight.setAttribute('aria-pressed',String(state.emphasis));
        schedulePoints();save();
      }));
      context.append(group(align,highlight),opts);
    }
  }
  zoomText=el('span','pct',Math.round(camera.zoom*100)+'%');
  const tools=$('tools');
  tools.replaceChildren(tool('zout','minus',()=>zoom(1/1.18)),zoomText,tool('zin','plus',()=>zoom(1.18)),
    el('i','divider'),tool('reset','fit',()=>fit(true)));
  if(document.fullscreenEnabled)tools.append(tool('fullscreen','full',async()=>{
    try{if(document.fullscreenElement)await document.exitFullscreen();else await $('atlas').requestFullscreen()}catch{}
  }));
}
let active=null,delay=0;
function unhover(){
  clearTimeout(delay);
  if(active?.el){active.el.classList.remove('active');stopLive(active.el)}
  active=null;
  $('hover').hidden=true;
  $('lens').hidden=true;stopLive($('lens'));$('lens').replaceChildren();
}
function hover(entry,e){
  if(e.pointerType!=='mouse'||animating||popOpen()||drag||entry===active)return;
  unhover();
  const {cell,el:node}=entry;
  const tip=$('hover');
  active=entry;
  delay=setTimeout(()=>{
    if(active!==entry||popOpen()||drag)return;
    const item=cell.cover;
    tip.replaceChildren(el('em','',cell.title),el('b','',amount(cell.len)));
    if(isParticles()){
      if(state.emphasis&&cell.traced>1&&item.points)tip.append(el('span','',t('highlight')+' #'+item.n));
      tip.append(el('span','',t('totalDots',{n:num(cell.items.reduce((sum,t)=>sum+t.points,0))})));
      if(entry.mix)tip.append(el('span','',entry.mix));
    }else{
      tip.append(el('span','','#'+item.n+' · '+item.model+' · '+item.date));
      if(item.motion&&!reduced()&&!offline){
        delay=setTimeout(()=>{if(active===entry&&!popOpen()&&!document.hidden)startLive(entry.art,item)},280);
      }
    }
    tip.hidden=false;node.classList.add('active');
  },135);
}
function createCell(cell){
  const button=el('button','cell '+(isFlat()?'flat':'free'));
  button.dataset.key=cell.key;button.dataset.count=cell.len;button.dataset.cover=cell.cover.n;
  button.setAttribute('aria-label',cell.title+' · '+amount(cell.len));
  const entry={cell,el:button};
  if(isField()||isWall()){
    button.classList.add(isWall()?'mosaic':'cloud');
    if(isField())button.append(el('span','',cell.title));
  }else if(isParticles()&&cell.traced){
    button.classList.add('particle');
    entry.canvas=el('canvas');entry.canvas.setAttribute('aria-hidden','true');button.append(entry.canvas);
    const parts=[1,2,3,4].map(q=>cell.items.filter(x=>band(x)===q).length);
    if(parts.filter(Boolean).length>1){
      entry.mix=parts.map((n,i)=>n?state.legend[i]+' '+n:'').filter(Boolean).join('  ·  ');
      const key=el('span','quarters');
      key.setAttribute('aria-label',t('quarters')+' '+entry.mix);
      for(let i=0;i<4;i++){
        if(!parts[i])continue;
        const segment=el('i');
        segment.dataset.q=i+1;segment.dataset.count=parts[i];
        segment.style.flex=parts[i];
        segment.style.background=periodLabels[i+1];
        key.append(segment);
      }
      button.append(key);
    }
  }else{
    const art=el('span','art'),still=el('span','still');
    const img=poster(cell.cover);
    img.alt='';
    still.append(img);art.append(still);button.append(art);
    entry.art=art;
  }
  const count=el('span','badge');
  count.append(el('span','','×'),document.createTextNode(isParticles()&&cell.traced<cell.len?
    num(cell.traced)+'/'+num(cell.len):num(cell.len)));
  button.append(count);
  if(!isField()&&!isWall()){
    button.onpointerenter=e=>hover(entry,e);
    button.onpointerleave=()=>{if(active===entry)unhover()};
  }
  button.onclick=e=>{
    if((e.detail>0&&performance.now()<blockClickUntil)||animating)return;
    const target=isWall()&&e.detail>0?clickedTile(e):null;
    if(projection&&!entry.slide)return;
    openCell(entry,entry.slide||(target?.cell===cell?target.item:cell.cover));
  };
  return entry;
}
let requestId=0;
async function openCell(entry,item){
    if(seed.hydrate&&!seed.hydrated){
      const ticket=++requestId;
      pauseFlight();
      notice.replaceChildren(el('span','loader'),document.createTextNode(t('loading')));
      notice.hidden=false;
      try{await seed.hydrate()}catch(err){
        if(ticket===requestId)error(err,()=>openCell(entry,item));
        return;
      }
      if(ticket!==requestId||!entry.el.isConnected)return;
      notice.hidden=true;
    }
    unhover();closeMenu();openGallery(entry.cell,state,specs,entry.el,(chosen,key)=>{
      state.chosen=chosen;
      render();
      requestAnimationFrame(()=>buttons.find(b=>b.cell.key===key)?.el.focus({preventScroll:true}));
    },item);
}
function render(){
  if(!seed)return;
  requestId++;
  delete stage.dataset.quality;
  stopClocks();
  if(transition)cancelMotion();
  unhover();
  state.years=seed.years;
  if(state.year!=='all'&&!seed.years.includes(state.year))setYear(state,'all');
  if(state.pool==='custom'){
    state.include=state.include.filter(k=>seed.sets.collection.families.some(([f])=>f===k));
    if(!state.include.length)state.pool='all';
  }
  const rows=inPool(seed.rows,state);
  const methods={wheels:0,bounds:0,frame:0,preview:0};
  let samples=0;
  for(const row of rows){methods[row.method]++;samples+=row.points}
  specs={...seed,primary:seed,rows,methods,samples,total:rows.length,set:state.set,legend:state.legend,extra:null};
  cube=buildCube(specs.rows,state);
  if(state.cleared?.length){
    const toast=$('toast');
    toast.textContent=t('cleared')+' · '+state.cleared.map(k=>t(k)).join(' / ');
    toast.hidden=false;clearTimeout(toastTimer);toastTimer=setTimeout(()=>{toast.hidden=true},3200);
    state.cleared=[];
  }
  updateHeader();updateFooter();save();
  const flat=isFlat(),particles=isParticles();
  stage.classList.toggle('plane',flat);
  stage.dataset.view=state.view;stage.dataset.mode=isField()?'field':isWall()?'mosaic':particles?'points':'photos';stage.dataset.scope=cube.scope.length;
  stage.dataset.total=cube.visible.length;stage.dataset.cells=cube.cells.length;
  stage.dataset.year=state.year;stage.dataset.axes=state.axes.join(',');
  stage.dataset.ready=particles?'loading':'true';
  buttons=cube.cells.map(createCell);
  cells.replaceChildren(...buttons.map(x=>x.el));labels.replaceChildren();
  notice.hidden=!!cube.visible.length;
  if(!notice.hidden){
    const restart=()=>{clearSlices(state);fit(false);render()};
    const full=()=>{state=restoreState('');fit(false);render()};
    notice.replaceChildren(el('span','',t('empty')+'  '),cube.scope.length?action('clear','reset',restart):action('collection','reset',full));
  }
  generation++;dirty=true;layout();
  if(!particles)resumeImages();
}
function drawLabels(data,flat){
  const frag=document.createDocumentFragment();
  let k=0;
  for(const lab of data){
    let b=labels.children[k++];
    const a=cube.axes[lab.i];
    const text=a.key==='family'&&lab.id==='Other'&&flat?t('compactOther'):lab.text;
    const maxLabelW=lab.width||Math.min(192,width*.168);
    if(!b||b.dataset.key!==a.key||b.dataset.id!==lab.id||b.dataset.text!==text){
      const nameText=el('em','',text);
      const btn=el('button','axis'+(text.length>13||['group','tech','quant','turn','state'].includes(a.key)?' long':''));
      btn.dataset.id=lab.id;btn.dataset.key=a.key;btn.dataset.text=text;
      btn.title=letters[lab.i]+'  ·  '+t(a.key)+'  ·  '+text+' · '+amount(a.count.get(lab.id)||0);
      const drill=lab.i===2&&a.key==='year'&&state.preset!=='custom';
      if(drill){
        btn.title=t('enterYear',{y:lab.id})+' · '+amount(a.count.get(lab.id)||0);
        btn.classList.add('drill');btn.setAttribute('aria-label',btn.title);
      }
      btn.setAttribute('aria-pressed',String(a.picks.includes(lab.id)));
      btn.append(nameText);
      if(lab.count)btn.append(el('small','',lab.count));
      btn.addEventListener('click',e=>{
        if((e.detail>0&&performance.now()<blockClickUntil)||animating)return;
        if(drill&&!e.shiftKey){enterYear(lab.id);return}
        setSlice(state,lab.i,lab.id,e.shiftKey);fit(false);render();
      });
      if(b)b.replaceWith(btn);else frag.append(btn);b=btn;
    }
    const left=lab.placement==='left',right=lab.placement==='right',top=lab.placement==='above';
    const gap=width<680?5:flat?17:14;
    const pad=width<680?17:flat?24:23;
    const x=lab.x+(left?-gap:right?gap:0),y=lab.y+(left||right?lab.offset||0:top?-pad:pad);
    const dx=left?'-100%':right?'0':'-50%';
    b.style.maxWidth=Math.max(21,left?Math.min(maxLabelW,x-3):right?Math.min(maxLabelW,width-x-3):maxLabelW)+'px';
    b.style.setProperty('--col',lab.color||'var(--ink)');
    b.classList.toggle('tilt',!!lab.tilt);
    if(flat&&a.key==='family'&&!lab.tilt){
      const units=Array.from(text).reduce((n,c)=>n+(/[^\u0000-\u04ff]/.test(c)?1.05:/[A-ZMW]/.test(c)?.78:.58),.26);
      b.style.fontSize='min('+Math.max(10,Math.floor((maxLabelW-6)/units))+'px,clamp(14px,1.58vw,32px))';
    }else b.style.removeProperty('font-size');
    b.style.transform=lab.tilt?'translate3d('+x+'px,'+(lab.y-6)+'px,0) translate(0,-50%) rotate(-76deg)':
      'translate3d('+x+'px,'+y+'px,0) translate('+dx+',-50%)';
    b.style.visibility=animating?'hidden':'visible';
  }
  if(frag.childNodes.length)labels.append(frag);
  while(labels.childElementCount>k)labels.lastChild.remove();
}
function layout(){
  frame=0;
  if(!cube)return;
  const w=stage.clientWidth,h=stage.clientHeight;
  if(!w||!h)return;
  const resized=w!==width||h!==height;
  if(resized&&width&&height&&!animating&&!drag){
    const oldHome=homeView(width,height);
    if(!isFlat()&&Math.abs(camera.yaw-oldHome[0])<.001&&Math.abs(camera.pitch-oldHome[1])<.001)
      [camera.yaw,camera.pitch]=homeView(w,h);
    if($('pop').hidden){updateHeader();updateFooter()}
    labels.replaceChildren();
  }
  width=w;height=h;
  stage.dataset.pose=[camera.yaw,camera.pitch,camera.zoom,camera.panX,camera.panY].map(v=>v.toFixed(5)).join(',');
  const dpr=Math.min(devicePixelRatio||1,2);
  const g=wireContext($('lines'),w,h,dpr);
  const flat=isFlat(),mix=!flat&&transition?transition.mix:0;
  compass(cube,camera,!flat&&!animating);
  const moving=!flat&&(animating||drag?.moved);
  g.globalAlpha=1-mix;
  if(isField()){
    allTiles=fieldScene(w,h,camera,cube);
    if(mix>0&&transition.fieldPlane){
      g.globalAlpha=mix;
      const target=transition.fieldPlane;
      const plane=flatScene(g,w,h,transition.camera,target,state.mosaic);
      if(!transition.destinations){
        transition.destinations=new Map(mosaicScene(plane,target).map(t=>[t.item.n,t]));
      }
      for(const t of allTiles){
        const end=transition.destinations.get(t.item.n);
        if(!end)continue;
        t.x+=(end.x-t.x)*mix;t.y+=(end.y-t.y)*mix;
        t.w+=(end.w-t.w)*mix;t.h+=(end.h-t.h)*mix;
        t.theta*=1-mix;t.skew*=1-mix;t.level+=(1-t.level)*mix;
      }
    }
    g.globalAlpha=1;
    tiles=renderAtlas(g,allTiles,w,h,true,!!(moving||flight?.running),queueLayout);
    if(!moving&&!flight?.running)sharpen(tiles,queueLayout);
    stage.dataset.rendered=tiles.length;
    labels.replaceChildren();
    zoomText.textContent=Math.round(100*camera.zoom)+'%';
    dirty=false;
    return;
  }
  $('space').hidden=true;
  stage.dataset.renderer='canvas2d';
  const scene=flat?flatScene(g,w,h,camera,cube,isWall()):projectScene(g,w,h,camera,cube,moving);
  if(isWall()){
    allTiles=mosaicScene(scene,cube);tiles=renderAtlas(g,allTiles,w,h,false);
    if(!moving&&!drag)sharpen(tiles,queueLayout);
    stage.dataset.rendered=tiles.length;
  }else{
    tiles=[];allTiles=[];delete stage.dataset.rendered;
  }
  if(mix>0){
    // Each specimen flies to the centre of its own projected cell. The originals
    // stay visible during the orbit and fade only as the projection settles.
    g.globalAlpha=mix;
    const plane=flatScene(g,w,h,transition.camera,transition.cube);
    for(let i=0;i<scene.positions.length;i++){
      const from=scene.positions[i],to=plane.positions[i];
      from.x+=(to.x-from.x)*mix;from.y+=(to.y-from.y)*mix;
    }
    cells.style.opacity=String(1-mix*mix*.98);
  }
  g.globalAlpha=1;
  let resizeCanvas=false;
  for(let i=0;i<buttons.length;i++){
    const entry=buttons[i],node=entry.el,pos=scene.positions[i];
    const iw=Math.round(pos.w*10)/10,ih=Math.round(pos.h*10)/10;
    if(moving&&entry.w&&entry.h&&!resized){
      // Reuse the composited thumbnail while moving. Reflow and relight once the
      // camera has settled instead of decoding and resizing 38 images per event.
      node.style.transform='translate3d('+(pos.x-entry.w/2)+'px,'+(pos.y-entry.h/2)+'px,0) scale('+(iw/entry.w)+','+(ih/entry.h)+')';
      node.style.zIndex=String(1+Math.round((1-pos.d)*1000));
      continue;
    }
    node.style.transform='translate3d('+(pos.x-iw/2)+'px,'+(pos.y-ih/2)+'px,0)';
    if(entry.w!==iw||entry.h!==ih){
      entry.w=iw;entry.h=ih;
      node.style.width=iw+'px';node.style.height=ih+'px';
      if(!flat){
        node.classList.toggle('small',iw<78||ih<47);
        node.style.setProperty('--lift',String(clamp(164/iw,1.18,1.73)));
      }
      if(entry.canvas){
        const size=Math.min(iw*.945,ih*.99);
        entry.canvas.style.width=size+'px';entry.canvas.style.height=size+'px';
        entry.pixelSize=size*Math.min(2.35,Math.max(1.35,dpr));
        resizeCanvas=true;
      }
    }
    if(!flat){
      node.style.zIndex=String(1+Math.round((1-pos.d)*1000));
      node.style.setProperty('--shade',String(.02+.32*pos.d));
    }
  }
  drawLabels(scene.labels,flat);
  zoomText.textContent=Math.round(100*camera.zoom)+'%';
  if(isParticles()&&(resized||resizeCanvas||dirty)){
    schedulePoints(dirty?0:120);
  }
  dirty=false;
}
let pendingTimer=0;
function schedulePoints(delay=0){
  clearTimeout(pendingTimer);
  if(!isParticles())return;
  const id=++generation;
  const entries=buttons,view=cube,activeSpecs=specs;
  stage.dataset.ready='loading';
  pendingTimer=setTimeout(async()=>{
    const paint=async preview=>{
      let start=performance.now();
      for(const entry of entries){
        if(id!==generation)return;
        if(entry.canvas)drawParticles(entry.canvas,entry.cell,state,entry.pixelSize,preview?.get(entry.cell.key));
        if(performance.now()-start>14){
          await new Promise(resolve=>requestAnimationFrame(resolve));start=performance.now();
        }
      }
      if(id===generation){
        stage.dataset.quality=preview?'preview':'full';
        stage.dataset.ready='true';
        if(view.visible.length)notice.hidden=true;
      }
    };
    if(!view.visible.length){await paint();return}
    let shown=false;
    try{
      if(!ready()){
        const request=projectionPreview(activeSpecs,state);
        if(!entries.some(e=>e.canvas?.dataset.render)){
          notice.replaceChildren(el('span','loader'),document.createTextNode(t('loading')));
          notice.hidden=false;
        }
        const preview=await request;
        if(id!==generation)return;
        if(!ready()&&preview&&entries.every(e=>!e.canvas||previewMatches(preview,e.cell))){
          await paint(preview);
          shown=true;
          // Preserve the preview if a slow transfer fails. Superseded views
          // never repaint the new canvas or start a redundant detail request.
          await new Promise(resolve=>setTimeout(resolve,1250));
          if(id!==generation)return;
        }
      }
      const priority=shown?'low':'auto';
      await Promise.all([seed.hydrate?.(priority),loadPoints(activeSpecs,priority)]);
      if(id===generation)await paint();
    }catch(err){
      if(id!==generation)return;
      if(!shown)error(err,schedulePoints.bind(null,0));
      else stage.dataset.quality='preview';
    }
  },delay);
}
function queueLayout(){if(!frame)frame=requestAnimationFrame(layout)}
function home(w,h){return state.field?[.14,.05]:homeView(w,h)}
function cancelMotion(){
  token++;animating=false;transition=null;stage.classList.remove('moving');cells.style.opacity='';
}
function fit(redraw=true){
  cancelMotion();
  camera=newCamera();
  [camera.yaw,camera.pitch]=state.view==='free'?home(stage.clientWidth,stage.clientHeight):targets[state.view];
  if(redraw)queueLayout();
}
function changeView(key,instant=false){
  if(!Object.hasOwn(views,key))return;
  unhover();closeMenu();cancelMotion();
  const old=state.view;
  const leaving={...camera};
  if(key!=='free'&&state.points&&!ready())projectionPreview(specs,{...state,view:key});
  if(key===old&&isFlat()){fit();return}
  const start=isFlat()?{...newCamera(),yaw:targets[old][0],pitch:targets[old][1]}:{...camera};
  const finish=()=>{
    cancelMotion();state.view=key;fit(false);render();
    if(key!=='free'&&!reduced())cells.animate([{opacity:.22},{opacity:1}],{duration:215,easing:'ease-out'});
  };
  if(instant||reduced()||(old!=='free'&&key!=='free')){finish();return}
  generation++;clearTimeout(pendingTimer);
  const [yaw,pitch]=key==='free'?home(stage.clientWidth,stage.clientHeight):targets[key];
  const dy=angle(yaw-start.yaw),dp=pitch-start.pitch;
  if(Math.abs(dy)+Math.abs(dp)<.015){finish();return}
  const id=++token;
  animating=true;stage.classList.add('moving');
  camera=start;state.view='free';
  if(old!=='free')render();
  const plane=key==='free'?old:key,axes=views[plane];
  if(plane!=='free'){
    transition={mix:0,camera:key==='free'?leaving:newCamera(),cube:{...cube,indexes:axes,
      cells:cube.cells.map(c=>({coords:c.coords,key:axes.map(i=>c.coords[i]).join('.')}))}};
    if(state.field)transition.fieldPlane=buildCube(specs.rows,{...state,view:plane,pages:state.pages.slice(),picks:state.picks.map(x=>x.slice())});
  }
  for(const b of $('views').children)b.setAttribute('aria-pressed',String(b.dataset.cmd===key));
  stage.dataset.ready='moving';
  const at=performance.now(),duration=state.field?620:clamp(210+130*(Math.abs(dy)+Math.abs(dp)),240,495);
  function move(time){
    if(id!==token)return;
    const k=clamp((time-at)/duration,0,1);
    const f=k*k*(3-2*k);
    if(transition)transition.mix=state.field?(key==='free'?1-f:f):clamp(((key==='free'?1-f:f)-.56)/.44,0,1);
    camera={yaw:start.yaw+dy*f,pitch:start.pitch+dp*f,zoom:1+(start.zoom-1)*(1-f),panX:start.panX*(1-f),panY:start.panY*(1-f)};
    if(k>=1){finish();return}
    layout();
    requestAnimationFrame(move);
  }
  requestAnimationFrame(move);
}
function panBound(){
  const x=width*Math.max(.28,(camera.zoom-.62)*.54),y=height*Math.max(.28,(camera.zoom-.62)*.54);
  camera.panX=clamp(camera.panX,-x,x);camera.panY=clamp(camera.panY,-y,y);
}
function zoom(ratio,x=width/2,y=height/2){
  if(animating)return;
  pauseFlight();
  unhover();
  const z=clamp(camera.zoom*ratio,isField()?.36:.65,isField()||isWall()?8:3.5),fac=z/camera.zoom;
  camera.panX=(camera.panX-(x-width/2))*fac+x-width/2;
  camera.panY=(camera.panY-(y-height/2))*fac+y-height/2;
  camera.zoom=z;panBound();queueLayout();
}
let drag=null,blockClickUntil=0,pressedTile=null;
function hit(e){
  const r=stage.getBoundingClientRect();
  return pick(tiles,e.clientX-r.left,e.clientY-r.top);
}
function clickedTile(e){
  const press=pressedTile;pressedTile=null;
  // Browsers can quantize click coordinates to integer pixels. At the edge
  // of a dense wall the item under that pixel may differ from the preview.
  if(press&&Math.hypot(press.x-e.clientX,press.y-e.clientY)<6)return press.tile;
  return hit(e);
}
stage.addEventListener('click',e=>{
  if(!isField()||animating||popOpen()||e.target.closest('button')||performance.now()<blockClickUntil)return;
  const tile=clickedTile(e);
  if(tile)openCell(buttons.find(b=>b.cell===tile.cell),tile.item);
});
function lens(e){
  if((!isField()&&!isWall())||animating||drag||flight?.running||projection||popOpen()||e.pointerType!=='mouse')return;
  const tile=e.target.closest('.axis')?null:hit(e);
  if(tile===active||(tile&&tile.item===active?.item&&tile.cell===active?.cell))return;
  unhover();
  if(!tile)return;
  active=tile;
  delay=setTimeout(()=>{
    if(active!==tile||animating||popOpen()||drag)return;
    const focus=$('lens'),item=tile.item;
    const w=Math.min(288,width*.36,Math.max(135,166*item.aspect)),h=w/item.aspect;
    const x=clamp(tile.x-w*.5,9,width-w-10),y=clamp(tile.y-h*.5,10,height-h-68);
    focus.dataset.n=item.n;
    focus.style.cssText='width:'+w+'px;transform:translate3d('+x+'px,'+y+'px,0)';
    const picture=el('div','picture'),caption=el('div','caption');
    picture.style.height=h+'px';picture.append(poster(item,true));
    caption.append(el('strong','','#'+item.n+' · '+item.model),el('small','',item.date+' · '+tile.cell.title));
    focus.replaceChildren(picture,caption);focus.hidden=false;
    if(item.motion&&!offline&&!reduced()){
      delay=setTimeout(()=>{if(active===tile&&!popOpen()&&!document.hidden)startLive(picture,item)},240);
    }
  },85);
}
stage.addEventListener('pointerleave',()=>{if(isField()||isWall())unhover()});
const pointers=new Map();
const pinch=()=>{const [a,b]=[...pointers.values()];return {dist:Math.hypot(b.x-a.x,b.y-a.y),x:(a.x+b.x)/2,y:(a.y+b.y)/2}};
stage.addEventListener('pointerdown',e=>{
  if(e.button>2||animating||e.target.closest('#notice'))return;
  pressedTile=null;
  if((isField()||isWall())&&!projection&&!e.target.closest('.axis')){
    const lensVisible=e.pointerType==='mouse'&&active?.item&&!$('lens').hidden;
    pressedTile={x:e.clientX,y:e.clientY,tile:lensVisible?active:hit(e)};
  }
  pointers.set(e.pointerId,{x:e.clientX,y:e.clientY});
  if(pointers.size===2&&drag){
    drag.pinch=pinch();drag.moved=true;unhover();stage.classList.add('dragging');
    stage.setPointerCapture(e.pointerId);return;
  }
  if(pointers.size>1)return;
  drag={x:e.clientX,y:e.clientY,moved:false,pan:e.shiftKey||e.button!==0||(isFlat()&&camera.zoom>1.01),pointer:e.pointerId};
});
stage.addEventListener('pointermove',e=>{
  if(!drag&&(isField()||isWall()))lens(e);
  if(!drag||!pointers.has(e.pointerId))return;
  pointers.set(e.pointerId,{x:e.clientX,y:e.clientY});
  if(drag.pinch&&pointers.size>=2){
    const p=pinch(),r=stage.getBoundingClientRect();
    if(drag.pinch.dist&&p.dist)zoom(p.dist/drag.pinch.dist,p.x-r.left,p.y-r.top);
    camera.panX+=p.x-drag.pinch.x;camera.panY+=p.y-drag.pinch.y;
    panBound();drag.pinch=p;queueLayout();return;
  }
  if(drag.pinch||e.pointerId!==drag.pointer)return;
  const dx=e.clientX-drag.x,dy=e.clientY-drag.y;
  if(!drag.moved&&Math.hypot(dx,dy)<5)return;
  if(!drag.moved){
    pauseFlight();unhover();drag.moved=true;stage.classList.add('dragging');stage.setPointerCapture(e.pointerId);
    if(isFlat()&&!drag.pan){
      const key=state.view;
      state.view='free';[camera.yaw,camera.pitch]=targets[key];render();
    }
  }
  if(drag.pan){camera.panX+=dx;camera.panY+=dy;panBound()}
  else{
    camera.yaw=angle(camera.yaw-dx*Math.PI/Math.min(width*.78,815));
    camera.pitch=clamp(camera.pitch+dy*Math.PI/Math.min(height*1.2,1020),-halfPi+.055,halfPi);
  }
  drag.x=e.clientX;drag.y=e.clientY;
  queueLayout();
});
function endDrag(e){
  pointers.delete(e.pointerId);
  if(!drag||pointers.size)return;
  const done=drag;drag=null;stage.classList.remove('dragging');
  if(done.moved){
    pressedTile=null;
    queueLayout();
    blockClickUntil=performance.now()+140;
    if(!done.pan&&!done.pinch&&!isFlat()&&e.type==='pointerup'){
      const snap=nearest(camera);
      if(snap)changeView(snap);
    }
  }
}
window.addEventListener('pointerup',endDrag);
window.addEventListener('pointercancel',endDrag);
window.addEventListener('blur',()=>{pointers.clear();drag=null;stage.classList.remove('dragging');unhover()});
stage.addEventListener('contextmenu',e=>e.preventDefault());
stage.addEventListener('wheel',e=>{
  if(popOpen()||(isFlat()&&camera.zoom===1&&!e.ctrlKey&&!e.metaKey)||(!e.ctrlKey&&camera.zoom<=.36&&e.deltaY>0))return;
  e.preventDefault();
  const r=stage.getBoundingClientRect();
  zoom(Math.exp(-e.deltaY*(e.deltaMode?.04:.0013)),e.clientX-r.left,e.clientY-r.top);
},{passive:false});
window.addEventListener('keydown',e=>{
  if(!cube||document.querySelector('.language-menu[open]')||!document.getElementById('exhibit').matches(':hover, :focus-within')||popOpen()||e.altKey||e.metaKey||e.ctrlKey||animating||e.target.matches('input,select'))return;
  if(e.code==='Space'&&!e.repeat&&!e.target.closest('button')){
    const clock=flight||projection?.clock;
    if(clock||isWall()){e.preventDefault();if(clock)clock.set(!clock.running);else screen()}
    return;
  }
  if('1234'.includes(e.key)&&e.key.length===1){changeView(Object.keys(views)[Number(e.key)-1]);return}
  if(e.key==='0'){fit();return}
  if(e.key==='+'||e.key==='='){zoom(1.18);return}
  if(e.key==='-'){zoom(1/1.18);return}
  if(!e.key.startsWith('Arrow'))return;
  e.preventDefault();unhover();
  pauseFlight();
  const dx=Number(e.key==='ArrowRight')-Number(e.key==='ArrowLeft');
  const dy=Number(e.key==='ArrowDown')-Number(e.key==='ArrowUp');
  if(e.shiftKey||isFlat()){
    camera.panX+=dx*24;camera.panY+=dy*24;panBound();
  }else{
    camera.yaw=angle(camera.yaw-.12*dx);camera.pitch=clamp(camera.pitch+.1*dy,-halfPi+.055,halfPi);
  }
  queueLayout();
});
document.addEventListener('visibilitychange',()=>{if(document.hidden)unhover()});
matchMedia('(prefers-reduced-motion: reduce)').addEventListener('change',e=>{
  if(e.matches){autofly=false;pauseFlight();projection?.clock.set(false)}
});
window.addEventListener('hashchange',()=>{
  if(!specs||['#main','#top','#overview'].includes(location.hash))return;
  if(scrollY)window.scrollTo({top:0,behavior:'instant'});
  closeMenu();$('info').close();$('details').close();
  state=restoreState(location.hash);autofly=allowAutoplay();changeLanguage(pageLanguage);
  fit(false);render();
});
window.addEventListener('pelican-theme',()=>{if(cube){dirty=true;queueLayout()}});
new ResizeObserver(queueLayout).observe(stage);
function familiesOf(rows){
  const frequencies=new Map();
  for(const row of rows)frequencies.set(row.family,(frequencies.get(row.family)||0)+1);
  return [...frequencies].sort(([a,x],[b,y])=>a==='Other'?1:b==='Other'?-1:y-x||a.localeCompare(b,'en'));
}
let imageTimer;
function resumeImages(){
  clearTimeout(imageTimer);
  imageTimer=setTimeout(()=>{
    if(!seed||isParticles())return;
    seed.refine();
    seed.hydrate?.('low').catch(()=>{});
  },350);
}
async function boot(){
  try{
    const launch=$('exhibit');
    const data=await entryData(launch,()=>specs?.rows,()=>{
      if(!isParticles()&&!isField()&&!isWall()&&!popOpen()&&!animating)render();
      else queueLayout();
    });
    if(data.schema!==1||!data.rows?.length||data.total!==data.rows.length||Number(launch.dataset.total)!==data.total)
      throw Error('The atlas does not match the published snapshot');
    data.rows=data.rows.map(r=>{
      r.bank=0;r.year=r.date.slice(0,4);r.q=Math.ceil(Number(r.date.slice(5,7))/3);
      return r;
    });
    data.years=[...new Set(data.rows.map(row=>row.year))].sort();
    data.sets={};
    for(const key of ['collection','standard','derivative']){
      const list=key==='collection'?data.rows:data.rows.filter(row=>row.scope===key);
      const byYear=Object.fromEntries(data.years.map(y=>[y,familiesOf(list.filter(r=>r.year===y))]));
      data.sets[key]={families:familiesOf(list),byYear,total:list.length};
    }
    data.refine=await openSheet(data,queueLayout);
    seed=data;fit(false);render();
    document.documentElement.classList.add('atlas-ready');
    launch.setAttribute('aria-busy','false');
  }catch(e){error(e,boot)}
}
boot();
