// One object per recorded work. The same ID, atlas crop and cell membership survive camera changes.
import {clamp} from './scene.js';
import {colors,band} from './model.js';
import {thumb,useSheet} from './widgets.js';
import {gpu} from './gpu.js';

const sheets=[];
export async function openSheet(specs,refresh){
  const stage=document.getElementById('stage');
  const original=specs.rows.map(r=>r.rect.slice());
  let level=0;
  const sheet=async (filename,tier)=>{
    const image=new Image();
    image.fetchPriority=level?'low':'high';
    image.src='/data/atlas/'+filename;
    await image.decode();
    if(!image.naturalWidth)throw Error('Unable to decode the atlas');
    if(tier<=level)return;
    const [width,height]=specs.sheetSize||[image.naturalWidth*(tier===2?2:1),image.naturalHeight*(tier===2?2:1)];
    const scale=[image.naturalWidth/width,image.naturalHeight/height];
    specs.rows.forEach((row,i)=>{
      for(let j=0;j<4;j++)row.rect[j]=original[i][j]*scale[j%2];
    });
    sheets[0]=image;
    useSheet(image);
    if(level)refresh();
    level=tier;
    stage.dataset.sheet=String(level);
  };
  if(specs.first)await sheet(specs.first,1).catch(()=>{});
  if(!level)await sheet(specs.images.preview,2).catch(()=>sheet(specs.images.sheet,3));
  let busy=false;
  // A short visit to a projection should not start a competing 3 MB download.
  function refine(explicit=false){
    if(level===3||busy||stage.dataset.mode==='points'||document.hidden)return;
    if(!explicit&&(navigator.connection?.saveData||/2g/.test(navigator.connection?.effectiveType||'')))return;
    busy=true;
    const next=level===1?2:3;
    sheet(next===2?specs.images.preview:specs.images.sheet,next).then(()=>{
      if(next===2)setTimeout(()=>refine(explicit),1300);
    }).catch(()=>{}).finally(()=>{busy=false});
  }
  stage.addEventListener('pointerdown',()=>refine(true),{passive:true});
  stage.addEventListener('wheel',()=>refine(true),{passive:true});
  document.addEventListener('visibilitychange',()=>refine());
  return ()=>refine();
}
function random(i){
  i=Math.imul(i^(i>>>16),0x7feb352d);
  i=Math.imul(i^(i>>>15),0x846ca68b);
  return ((i^(i>>>16))>>>0)/4294967296;
}
const frac=v=>v-Math.floor(v);
function bands(axis,exp){
  const mass=axis.shown.map(id=>Math.pow(Math.max(1,axis.count.get(id)||0),exp));
  const sum=mass.reduce((x,y)=>x+y,0);
  let start=0;
  return mass.map(m=>{
    const width=m/sum,lo=start;
    start+=width;
    return {lo,width};
  });
}
let spaceData;
function space(cube,w,h){
  const ar=w/h;
  const spread=cube.visible.length,steps=cube.axes.map((a,i)=>bands(a,[.68,.54,.55][i]));
  const items=[];
  const width=2.18*ar,depth=clamp(1.65*ar,2.05,3.95),height=2.12;
  for(const cell of cube.cells){
    const [x,y,z]=cell.coords;
    const a=steps[0][x],b=steps[1][y],c=steps[2][z];
    const row=cell.items.slice().sort((u,v)=>
      Number(v.id===cell.cover.id)-Number(u.id===cell.cover.id)||random(u.n+553)-random(v.n+553));
    const seed=x*573+y*793+z*198;
    const ox=random(seed+88),oz=random(seed+2255);
    for(let i=0;i<row.length;i++){
      const t=row[i];
      // A low-discrepancy distribution fills the real voxel without inventing extra cases.
      const fx=cell.len===1?.5:frac(.7548776662*i+ox);
      const fz=cell.len===1?.5:frac(.569840291*i+oz);
      const fy=cell.len===1?.45:Math.pow((i+.62)/cell.len,.74);
      const px=(a.lo+a.width*(.02+.96*fx)-.5)*width;
      const pz=(c.lo+c.width*(.02+.96*fz)-.5)*height;
      const py=(b.lo+b.width*(.03+.94*fy)-.5)*depth;
      const featured=i===0;
      const base=clamp((spread>1300?1.18:1.06)*Math.sqrt(4*ar/Math.max(1,spread)),.032,1.12);
      const extent=base*(featured?1.34:.79+.5*random(t.n+27107));
      items.push({item:t,cell,px,py,pz,extent,featured});
    }
  }
  return {cube,w,h,items,width,depth,height};
}
export function fieldScene(w,h,camera,cube){
  if(spaceData?.cube!==cube||spaceData.w!==w||spaceData.h!==h)spaceData=space(cube,w,h);
  const {width,depth,height,items}=spaceData;
  const {yaw,pitch,zoom,panX,panY}=camera;
  const ca=Math.cos(yaw),sa=Math.sin(yaw),cb=Math.cos(pitch),sb=Math.sin(pitch);
  const span=(Math.abs(width*sa)+Math.abs(depth*ca))*Math.abs(cb)+Math.abs(sb*height);
  const d=Math.max(1.02,span*.515+.24);
  const fit=clamp(Math.min(2*width/(width*Math.abs(ca)+depth*Math.abs(sa)),
              2*height/(height*Math.abs(cb)+(width*Math.abs(sa)+depth*Math.abs(ca))*Math.abs(sb)))*.52,.57,1.07);
  const unit=h*.5*zoom*fit;
  const drawn=[];
  for(const obj of items){
    const {px,py,pz,extent,item,cell}=obj;
    const x=px*ca+py*sa,y=-px*sa+py*ca;
    const z=-pz*cb-y*sb;
    const distance=y*cb-pz*sb;
    const perspective=d/Math.max(.12,d+distance-(camera.dolly||0)*d);
    const projected=unit*perspective;
    const u=w*.5+panX+x*projected, v=h*.5+panY+z*projected;
    const level=clamp(.5-distance/span,0,1);
    const wide=Math.min(extent*projected*(.51+.93*level)*Math.sqrt(item.aspect),Math.min(w,h*item.aspect)*.82*zoom);
    const tall=wide/item.aspect;
    const theta=.34*sa*cb+.085*z/(d+distance);
    const skew=.37*sb*ca-.15*x/(d+distance);
    drawn.push({x:u,y:v,w:wide,h:tall,item,cell,depth:distance,level,theta,skew,featured:obj.featured});
  }
  drawn.sort((a,b)=>b.depth-a.depth);
  return drawn;
}

// Balanced rows with widths proportional to the original aspect ratio.
// No cropping, blank copies or repetitions to fill a short row.
function rowLayout(items,w,h){
  const n=items.length,ratios=items.map(x=>x.aspect);
  const total=ratios.reduce((a,b)=>a+b,0);
  const ideal=Math.sqrt(total*h/w);
  let best=null;
  const lo=Math.max(1,Math.floor(ideal)-1),hi=Math.min(n,Math.ceil(ideal)+1);
  for(let r=Math.min(n,lo);r<=hi;r++){
    const breaks=[],rows=[];
    let start=0,remaining=total;
    for(let j=0;j<r;j++){
      const goal=remaining/(r-j),max=n-(r-j-1);
      let i=start,s=0;
      while(i<max&&(j===r-1||i===start||s+ratios[i]*.5<goal))s+=ratios[i++];
      remaining-=s;
      breaks.push(start);rows.push({start,end:i,ratio:s});
      start=i;
    }
    const aim=rows.map(row=>w/row.ratio),height=aim.reduce((a,b)=>a+b,0);
    const cost=Math.abs(Math.log(height/h))+.14*Math.max(...aim)/Math.min(...aim);
    if(!best||best.cost>cost)best={cost,rows,height};
  }
  const boxes=[];
  let y=0;
  for(const row of best.rows){
    const rh=h*(w/row.ratio)/best.height;
    let x=0;
    for(let i=row.start;i<row.end;i++){
      const rw=w*ratios[i]/row.ratio;
      boxes.push({item:items[i],x:x+rw/2,y:y+rh/2,w:rw,h:rh});
      x+=rw;
    }
    y+=rh;
  }
  return boxes;
}
let rowCache=new WeakMap();
export function mosaicScene(scene,cube){
  const tiles=[];
  for(const [i,cell] of cube.cells.entries()){
    const pos=scene.positions[i];
    const gap=clamp(Math.min(pos.w,pos.h)*.027,1.5,7);
    const w=Math.max(1,pos.w-2*gap),h=Math.max(1,pos.h-2*gap);
    let cache=rowCache.get(cell);
    if(!cache||Math.abs(cache.r-w/h)>.001){
      const ordered=cell.items;
      cache={r:w/h,boxes:rowLayout(ordered,w/h,1)};
      rowCache.set(cell,cache);
    }
    for(const box of cache.boxes){
      const gutter=clamp(Math.min(box.w*h,box.h*h)*.05,.5,3.5);
      const bw=Math.max(.6,box.w*h-gutter),bh=Math.max(.6,box.h*h-gutter);
      const item=box.item;
      const iw=Math.max(.5,Math.min(bw,bh*item.aspect));
      tiles.push({x:pos.x-w/2+box.x*h,y:pos.y-h/2+box.y*h,w:iw,h:iw/item.aspect,
        coverW:bw,coverH:bh,item,cell,theta:0,skew:0,depth:0,level:1});
    }
  }
  return tiles;
}
const enhanced=new Map(),pendingArt=new Set();
let sharpTimer=0;
export function sharpen(tiles,callback){
  clearTimeout(sharpTimer);
  if(navigator.connection?.saveData)return;
  const ratio=Math.min(1.65,devicePixelRatio||1);
  const desired=tiles.filter(t=>t.w*ratio>Math.max(112,t.item.rect[2]*1.09)&&t.level>.42)
    .sort((a,b)=>b.w*b.h-a.w*a.h).slice(0,8)
    .filter(({item})=>!enhanced.has(item.n)&&!pendingArt.has(item.n)&&
      (item.lite || (item.image && !(item.motion==='image'&&item.link===item.image))));
  if(!desired.length)return;
  sharpTimer=setTimeout(async()=>{
    const batch=desired.map(async ({item})=>{
      const img=new Image();
      pendingArt.add(item.n);
      img.decoding='async';img.fetchPriority='low';img.src=item.lite||item.image;
      try{
        await img.decode();
        const art=document.createElement('canvas');
        const scale=Math.min(1,560/Math.max(1,img.naturalWidth,img.naturalHeight));
        art.width=Math.max(1,Math.round(img.naturalWidth*scale));
        art.height=Math.max(1,Math.round(img.naturalHeight*scale));
        const g=art.getContext('2d',{alpha:false});
        g.fillStyle='#fcfbf6';g.fillRect(0,0,art.width,art.height);
        g.drawImage(img,0,0,art.width,art.height);
        enhanced.set(item.n,art);
      }catch{enhanced.set(item.n,null)}
      finally{
        pendingArt.delete(item.n);
        if(enhanced.size>48)enhanced.delete(enhanced.keys().next().value);
      }
    });
    await Promise.all(batch);
    callback();
  },150);
}
export function stamp(g,tile,field,moving=false){
  const {x,y,w,h,theta,skew,level,item}=tile;
  const detailed=enhanced.get(item.n);
  const sheet=detailed||sheets[item.bank];
  const [sx,sy,sw,sh]=detailed?[0,0,detailed.width,detailed.height]:item.rect;
  if(field){
    g.save();
    g.translate(x,y);g.transform(1,theta,skew,1,0,0);
    const brightness=clamp(.085+Math.pow(level,2.1)*1.26,.07,1);
    g.globalAlpha=.98;
    g.fillStyle=document.documentElement.dataset.theme==='gold'?'#010707':'#e9e4d4';
    if(!moving&&level>.74){g.shadowColor='rgba(0,7,7,.8)';g.shadowBlur=Math.min(28,w*.14);g.shadowOffsetY=3}
    g.fillRect(-w/2-1.1,-h/2-1.1,w+2.2,h+2.2);
    g.shadowBlur=0;g.shadowOffsetY=0;
    if(level>.65){
      g.globalAlpha=.42*(level-.40);g.fillStyle=colors[band(item)];
      g.fillRect(-w/2-.7,-h/2-.7,w+1.4,h+1.4);
    }
    g.globalAlpha=brightness;
    g.drawImage(sheet,sx,sy,sw,sh,-w/2,-h/2,w,h);
    g.restore();
  }else{
    if(tile.coverW-w>.65||tile.coverH-h>.65){
      g.fillStyle=document.documentElement.dataset.theme==='gold'?'#25312e':'#dedad0';
      g.fillRect(x-tile.coverW/2,y-tile.coverH/2,tile.coverW,tile.coverH);
    }
    g.drawImage(sheet,sx,sy,sw,sh,x-w/2,y-h/2,w,h);
  }
}
let software=new WeakMap();
window.addEventListener('pelican-theme',()=>{software=new WeakMap()});
function levels(image){
  if(!software.has(image)){
    // Map the same atlas once into small opaque surfaces. Some software
    // backends otherwise resample the 4k WebP thousands of times per tick.
    const strips=[];
    for(const [scale,light] of [[.25,.21],[.25,.38],[.5,.59],[.5,.79],[.5,1]]){
      const canvas=document.createElement('canvas');
      canvas.width=image.naturalWidth*scale;canvas.height=image.naturalHeight*scale;
      const g=canvas.getContext('2d',{alpha:false,willReadFrequently:true});
      g.fillStyle=document.documentElement.dataset.theme==='gold'?'#010707':'#e9e4d4';g.fillRect(0,0,canvas.width,canvas.height);
      g.globalAlpha=light;
      g.drawImage(image,0,0,canvas.width,canvas.height);
      strips.push({canvas,scale});
    }
    software.set(image,strips);
  }
  return software.get(image);
}
function softwareDraw(g,active){
  const images=sheets.map(levels);
  g.save();
  g.imageSmoothingEnabled=false;
  for(const t of active){
    const item=t.item,uv=item.rect;
    const {canvas,scale}=images[item.bank][Math.min(4,Math.floor(t.level*t.level*6.25))];
    // Face the camera on the lightest path. Match pointer hit tests to that
    // billboard. Keep every ID and full perspective, even without WebGL.
    t.theta=0;t.skew=0;
    g.drawImage(canvas,uv[0]*scale,uv[1]*scale,uv[2]*scale,uv[3]*scale,
      Math.round(t.x-t.w*.5),Math.round(t.y-t.h*.5),Math.max(1,Math.round(t.w)),Math.max(1,Math.round(t.h)));
  }
  g.restore();
}
export function renderAtlas(g,tiles,w,h,field,accelerate=false,refresh=null){
  const active=[];
  for(const tile of tiles){
    const rx=(tile.w+tile.h*Math.abs(tile.skew))*.5,ry=(tile.h+tile.w*Math.abs(tile.theta))*.5;
    if(tile.x+rx<0||tile.x-rx>w||tile.y+ry<0||tile.y-ry>h)continue;
    active.push(tile);
  }
  const space=document.getElementById('space');
  const batched=field&&accelerate&&gpu(space,active,sheets,w,h,Math.min(2,devicePixelRatio||1),refresh);
  if(space.hidden===batched)space.hidden=!batched;
  const stage=space.parentElement;
  const label=batched?'webgl2':'canvas2d';
  if(stage.dataset.renderer!==label)stage.dataset.renderer=label;
  if(!batched){
    if(field&&accelerate)softwareDraw(g,active);
    else for(const tile of active)stamp(g,tile,field);
  }
  return active;
}
export function pick(tiles,x,y){
  for(let i=tiles.length-1;i>=0;i--){
    const a=tiles[i],u=x-a.x,v=y-a.y;
    const det=1-a.skew*a.theta;
    if(Math.abs(u-v*a.skew)<=det*(a.coverW||a.w)/2&&Math.abs(v-u*a.theta)<=det*(a.coverH||a.h)/2)return a;
  }
  return null;
}
