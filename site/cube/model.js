import {t} from './labels.js';
export const presets={
  evolution:['family','form','year'],
  formats:['family','medium','year'],
  models:['group','medium','month'],
  settings:['effort','group','year'],
  technology:['family','tech','year'],
  workflow:['family','turn','year'],
  deployment:['group','quant','year']
};
export const dimensions=['family','form','year','q','medium','month','group','effort','state','turn','tech','quant','method','motionType','scope'];
export const views={free:[0,1,2],front:[0,2],side:[1,2],top:[0,1]};
export const letters='XYZ';
export const periodLabels=['',1,2,3,4].map(i=>i?'var(--period-'+i+')':'');
export const colors=['','#ff9b52','#56e0e4','#a7e6a1','#ffd58b'];
const fixed={
  form:['static','motion','3d-game'],
  q:['1','2','3','4'],medium:['svg','image','animation','video','3d','game'],
  state:['source-level','archived-level','mode-only','requested-only','interface-only','default','ambiguous','unknown'],
  effort:['minimal','low','medium','high','xhigh','max','ultra','extra','extra high','极高','unreported'],
  method:['wheels','bounds','frame','preview'],turn:['single-prompt-protocol','single-turn','multi-turn','unknown'],
  motionType:['still','image','video','iframe']
};
export const makeState=()=>({
  view:'free',preset:'evolution',axes:presets.evolution.slice(),picks:[[],[],[]],pages:[0,0,0],
  align:true,emphasis:true,points:false,exposure:1,family:'',chosen:[],field:true,mosaic:true,
  pool:'all',include:[],year:'all',set:'collection'
});
export function presetAxes(state,key){
  return presets[key].map(k=>k==='year'&&state.year!=='all'?'q':k);
}
export const band=item=>item.tone||item.q;
export const monthOf=item=>item.date.slice(0,7);
export function setYear(state,year){
  state.year=year;
  if(state.preset!=='custom')state.axes=presetAxes(state,state.preset);
  state.pages=[0,0,0];
  state.axes.forEach((k,i)=>{if(['year','q','month'].includes(k))state.picks[i]=[]});
}
export function selectPool(state,kind,group=[]){
  if(!['all','custom'].includes(kind))return;
  state.pool=kind;state.include=group;state.pages=[0,0,0];
  const i=state.axes.indexOf('family');
  if(i!==-1)state.picks[i]=[];
  if(state.preset==='models'&&group.length)state.family=group[0];
}
export function inPool(rows,state){
  const selected=state.pool==='custom'?state.include:null;
  const universe=rows.filter(r=>(state.set==='collection'||state.set===r.scope)&&(state.year==='all'||state.year===r.year)&&
    (!selected||selected.includes(r.family)));
  const freq=groupItems(universe,'family');
  const names=Array.from(freq.keys()).filter(x=>x!=='Other').sort((a,b)=>freq.get(b).length-freq.get(a).length||a.localeCompare(b,'en'));
  // The overview fits all works on screen. Explicit choices get their own columns.
  const tail=!selected&&names.length>9?names.slice(7):[];
  state.members=names.concat(freq.has('Other')?['Other']:[]);
  if(!state.members.includes(state.family))state.family=state.members[0]||'';
  const years=state.years||[...new Set(rows.map(row=>row.year))].sort();
  const wide=state.year==='all';
  const tones=new Map(years.map((y,i)=>[y,1+Math.floor(4*i/years.length)]));
  state.legend=wide?[1,2,3,4].map(i=>years.filter(y=>tones.get(y)===i).join('–')):['Q1','Q2','Q3','Q4'];
  return universe.map(item=>{
    const bin=tail.includes(item.family)?'tail-'+tail.length:undefined;
    return wide||bin?{...item,bin,wide,tone:wide?tones.get(item.year):item.q}:item;
  });
}
export function value(item,key){
  if(key==='family'&&item.bin)return item.bin;
  if(key==='q')return item.wide?item.year+'Q'+item.q:String(item.q);
  if(key==='month')return item.wide?monthOf(item):item.date.slice(5,7);
  if(key==='effort')return item.state==='source-level'&&item.effort?item.effort:'unreported';
  if(key==='motionType')return item.motion||'still';
  return String(item[key]||'unknown');
}
export function name(axis,id) {
  if(axis.key==='group')return axis.labels.get(id);
  if(axis.key==='family'&&id.startsWith('tail-'))return t('tail',{n:id.slice(5)});
  if((axis.key==='effort'&&id!=='unreported')||(axis.key==='quant'&&id!=='unknown'))return id;
  if(axis.key==='q')return id.includes('Q')?id.replace('Q',' Q'):'Q'+id;
  if(axis.key==='month')return id.includes('-')?id.replace('-','·'):axis.groups.get(id)[0].year+'·'+id;
  return t(id);
}
export function axisColor(axis,id){
  return ['year','q','month'].includes(axis.key)?periodLabels[band(axis.groups.get(id)[0])]:null;
}
export function validateAxes(axes){
  return axes?.length===3&&new Set(axes).size===3&&axes.every(k=>dimensions.includes(k));
}
export function setPreset(state,key,axes=presetAxes(state,key)){
  if(!validateAxes(axes))throw Error('Invalid axes');
  const byKey=Object.fromEntries(state.axes.map((k,i)=>[k,state.picks[i]]));
  if(key==='models'&&byKey.family?.length===1)state.family=byKey.family[0];
  const lost=state.axes.filter(k=>byKey[k]?.length&&!axes.includes(k)&&!(key==='models'&&k==='family'&&byKey[k].length===1));
  state.preset=key;
  state.axes=axes.slice();
  clearSlices(state);
  state.picks=axes.map(k=>byKey[k]?.slice()||[]);
  state.cleared=lost;
  return lost;
}
export function clearSlices(state){
  state.picks=[[],[],[]];state.pages=[0,0,0];
}
export function setSlice(state,i,v,extend=false){
  const prev=state.picks[i];
  if(v==null)state.picks[i]=[];
  else if(extend)state.picks[i]=prev.includes(v)?prev.filter(x=>x!==v):[...prev,v];
  else state.picks[i]=prev.length===1&&prev[0]===v?[]:[v];
  state.pages[i]=0;
}
export function groupItems(items,key){
  const groups=new Map();
  for (const item of items){
    const id=value(item,key);
    if(!groups.has(id))groups.set(id,[]);
    groups.get(id).push(item);
  }
  return groups;
}
function axisFor(items,state,key,i){
  const groups=groupItems(items,key);
  const keys=Array.from(groups.keys());
  const ids=keys.sort((a,b)=>{
    if(['month','year','q'].includes(key))return a.localeCompare(b);
    if(key==='family'){
      const rank=k=>k==='Other'?2:k.startsWith('tail-')?1:0;
      if(rank(a)!==rank(b))return rank(a)-rank(b);
    }
    const order=fixed[key]||[];
    const ai=order.indexOf(a),bi=order.indexOf(b);
    if(ai>=0||bi>=0)return (ai<0?999:ai)-(bi<0?999:bi);
    if(a==='unknown'||b==='unknown')return a==='unknown'?1:-1;
    return groups.get(b).length-groups.get(a).length||a.localeCompare(b,'en');
  });
  const labels=new Map();
  if(key==='group'){
    const seen=new Map();
    for (const id of ids){
      const label=groups.get(id)[0].model||id;
      seen.set(label,(seen.get(label)||0)+1);
    }
    for(const id of ids){
      const item=groups.get(id)[0],label=item.model||id;
      labels.set(id,seen.get(label)>1?label+' · #'+item.n:label);
    }
  }
  if(state.picks[i].some(id=>!groups.has(id)))state.cleared=[...new Set([...(state.cleared||[]),key])];
  state.picks[i]=state.picks[i].filter(id=>groups.has(id));
  const picks=state.picks[i];
  const filtered=picks.length?ids.filter(x=>picks.includes(x)):ids;
  const size=key==='family'?10:key==='q'?12:key==='group'?4:key==='effort'||key==='tech'||key==='state'?8:6;
  const pages=Math.ceil(filtered.length/size)||1;
  const page=Math.min(pages-1,Math.max(0,Math.floor(state.pages[i])||0));
  state.pages[i]=page;
  const shown=filtered.slice(page*size,(page+1)*size);
  return {key,i,ids,groups,labels,page,pages,size,picks,shown,count:new Map(),length:shown.length};
}
const coverOrder=x=>Number(x.cover)*10000+Number(x.method==='wheels')*100+x.q*10+
  Number(x.form==='static')*3+Number(x.form==='motion')*2-Number(x.previewOnly);
export function buildCube(rows,state){
  const scope=rows.filter(x=>state.preset==='settings'?x.eligible:
    state.preset==='models'?x.family===state.family&&x.claim==='source-label'&&!x.sourceUnverified:
    state.preset==='technology'?!!x.tech:state.preset==='deployment'?!!x.quant:true);
  const axes=state.axes.map((k,i)=>axisFor(scope,state,k,i));
  const model=axes.find(a=>a.key==='group');
  // Page high-cardinality dependent fields inside the selected model window.
  // Keep the picker itself global so cross-page and custom selections remain possible.
  if(model&&['models','deployment'].includes(state.preset)){
    for(const a of axes)if(['month','quant'].includes(a.key)&&!a.picks.length){
      const relevant=scope.filter(row=>model.shown.includes(row.group));
      const present=new Set(relevant.map(row=>value(row,a.key)));
      const subset=a.ids.filter(id=>present.has(id));
      if(subset.length){
        a.pages=Math.ceil(subset.length/a.size);
        a.page=Math.min(a.page,a.pages-1);state.pages[a.i]=a.page;
        a.shown=subset.slice(a.page*a.size,(a.page+1)*a.size);a.length=a.shown.length;
      }
    }
  }
  const selected=scope.filter(row=>axes.every(a=>!a.picks.length||a.picks.includes(value(row,a.key))));
  const visible=selected.filter(row=>axes.every(a=>a.shown.includes(value(row,a.key))));
  for(const a of axes){
    // In a picker show what each option would select under the other two filters.
    // Keep zeroes and pool pages, since selecting an option can change the page.
    const available=scope.filter(row=>axes.every(b=>a===b||!b.picks.length||b.picks.includes(value(row,b.key))));
    a.available=groupItems(available,a.key);
    a.totalAvailable=available.length;
    for(const row of visible){
      const id=value(row,a.key);
      a.count.set(id,(a.count.get(id)||0)+1);
    }
  }
  const indexes=views[state.view];
  const cells=new Map();
  for(const row of visible){
    const coords=axes.map(a=>a.shown.indexOf(value(row,a.key)));
    const key=indexes.map(i=>coords[i]).join('.');
    if(!cells.has(key))cells.set(key,{key,coords,items:[]});
    cells.get(key).items.push(row);
  }
  for(const cell of cells.values()){
    cell.items.sort((a,b)=>a.date.localeCompare(b.date)||a.n-b.n);
    const marked=state.chosen.find(id=>cell.items.some(x=>x.id===id));
    cell.cover=cell.items.find(x=>x.id===marked)||cell.items.reduce((best,x)=>coverOrder(x)>coverOrder(best)?x:best);
    cell.len=cell.items.length;
    cell.title=indexes.map(i=>name(axes[i],axes[i].shown[cell.coords[i]])).join('  ·  ');
    cell.traced=cell.items.filter(x=>x.points>0).length;
    cell.stamp=cell.items.map(x=>x.n).join('-');
  }
  const unknown=selected.filter(row=>axes.some(a=>['unknown','unreported','Other'].includes(value(row,a.key)))).length;
  const untraced=selected.filter(x=>!x.points).length;
  return {axes,cells:Array.from(cells.values()),scope,selected,visible,indexes,unknown,untraced,shape:axes.map(a=>a.length)};
}
export function restoreState(hash){
  const p=new URLSearchParams(hash.replace(/^#/,''));
  const state=makeState();
  state.paused=p.get('play')==='0';
  // Legacy private sample links open the full public archive.
  if(p.get('pool')==='custom'){
    state.include=Array.from(new Set(p.getAll('f')));
    if(state.include.length)state.pool='custom';
  }
  if(/^\d{4}$/.test(p.get('year')))state.year=p.get('year');
  if(['standard','derivative'].includes(p.get('set')))state.set=p.get('set');
  state.axes=presetAxes(state,state.preset);
  const preset=p.get('cube');
  if(Object.hasOwn(presets,preset))setPreset(state,preset);
  if(p.has('family'))state.family=p.get('family');
  const axes=p.get('axes')?.split(',');
  if(preset==='custom'&&validateAxes(axes))setPreset(state,preset,axes);
  if(Object.hasOwn(views,p.get('view')))state.view=p.get('view');
  else if(state.preset==='settings')state.view='top';
  for(let i=0;i<3;i++){
    state.picks[i]=[...new Set(p.getAll(letters[i]))];
    state.pages[i]=Number(p.get('p'+letters[i]))||0;
  }
  state.points=p.get('show')==='points'||(!p.has('show')&&p.get('highlight')==='0');
  state.field=p.get('space')!=='grid';
  state.mosaic=p.get('show')!=='single'&&!state.points;
  state.align=p.get('align')!=='off';
  state.emphasis=p.get('highlight')!=='0';
  state.chosen=p.getAll('sample').filter(v=>/^[a-zA-Z0-9._-]+$/.test(v));
  state.exposure=Math.max(.4,Math.min(2,Number(p.get('light'))||1));
  return state;
}
export function serialize(state,lang){
  const p=new URLSearchParams();
  if(state.paused)p.set('play','0');
  if(state.pool!=='all')p.set('pool',state.pool);
  if(state.set!=='collection')p.set('set',state.set);
  if(state.year!=='all')p.set('year',state.year);
  if(state.pool==='custom')for(const f of state.include)p.append('f',f);
  if(state.preset!=='evolution')p.set('cube',state.preset);
  if(state.preset==='custom')p.set('axes',state.axes.join(','));
  if(state.preset==='models')p.set('family',state.family);
  for(const id of state.chosen)p.append('sample',id);
  if(state.view!=='free'||state.preset==='settings')p.set('view',state.view);
  if(!state.field)p.set('space','grid');
  if(state.points)p.set('show','points');
  else if(!state.mosaic)p.set('show','single');
  if(!state.align)p.set('align','off');
  if(!state.emphasis)p.set('highlight','0');
  if(state.exposure!==1)p.set('light',state.exposure);
  if(lang!=='zh-CN')p.set('lang',lang);
  for(let i=0;i<3;i++){
    for(const id of state.picks[i])p.append(letters[i],id);
    if(state.pages[i])p.set('p'+letters[i],state.pages[i]);
  }
  return p.size?'#'+p:'';
}
