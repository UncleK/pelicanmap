// Each dot is a measured edge pixel. Coordinates come from a row-major pixel grid,
// then optional *isotropic* registration in source pixels. No vector template.
import {colors,band} from './model.js';
const inks=[[],[174,66,30],[12,96,123],[14,99,56],[118,72,16]];
const lights=colors.map(c=>c?c.slice(1).match(/../g).map(x=>parseInt(x,16)):[]);
const streams=[],pending=[];
export const ready=(extra=false)=>!!streams[0]&&(!extra||!!streams[1]);
function readBank(specs,priority){
  const bank=specs.bank;
  if(streams[bank])return streams[bank];
  if(!pending[bank]) pending[bank]=(async()=>{
    let data;
    const res=await fetch('/data/atlas/points.bin?v='+specs.pointsHash.slice(0,12),{priority});
    if(!res.ok)throw Error('Point data unavailable');
    data=new Uint8Array(await res.arrayBuffer());
    if(specs.encoding!=='edge-gap-v1')throw Error('Unsupported contour data');
    if(globalThis.crypto?.subtle){
      const digest=await crypto.subtle.digest('SHA-256',data);
      if(Array.from(new Uint8Array(digest),x=>x.toString(16).padStart(2,'0')).join('')!==specs.pointsHash)
        throw Error('Point data checksum mismatch');
    }
    const stream=new Blob([data]).stream().pipeThrough(new DecompressionStream('gzip'));
    const raw=new Uint8Array(await new Response(stream).arrayBuffer());
    if(raw.length!==specs.rawBytes||raw.length<specs.samples)throw Error('Point count mismatch');
    streams[bank]=raw;
    return raw;
  })().catch(e=>{pending[bank]=null;throw e});
  return pending[bank];
}
export async function loadPoints(specs,priority='auto'){
  await Promise.all([readBank(specs.primary||specs,priority),specs.extra&&readBank(specs.extra,priority)]);
}
export function sampleGrid(cell,options,side,input){
  const weights=new Float32Array(side*side*4);
  const pad=side*.037;
  const scale=side-2*pad;
  const focus=options.emphasis||cell.traced===1?cell.cover.n:null;
  const reference=focus?[]:null;
  let samples=0,hits=0;
  for (const item of cell.items){
    if(!item.points)continue;
    const raw=(Array.isArray(input)?input[item.bank]:input)??streams[item.bank];
    const tint=band(item)-1;
    const ar=item.aspect,w=Math.min(1,ar),h=Math.min(1,1/ar);
    const [a,b,c,d]=options.align?item.align:[w,h,(1-w)/2,(1-h)/2];
    const flip=options.align&&item.flip;
    const weight=1/item.points;
    let cursor=item.byteStart,pos=-1;
    const [cols,rows]=item.grid;
    const sx=a*scale/cols,sy=b*scale/rows;
    const ox=pad+c*scale+.5*sx,oy=pad+d*scale+.5*sy;
    samples+=item.points;
    for (let k=0;k<item.points;k++){
      let delta=raw[cursor++];
      if(delta===255){
        delta=raw[cursor]|(raw[cursor+1]<<8)|(raw[cursor+2]<<16);cursor+=3;
      }
      pos+=delta;
      const row=Math.floor(pos/cols);
      const px=ox+(pos-row*cols)*sx;
      const x=flip?side-px:px,y=oy+row*sy;
      const u=Math.floor(x),j=Math.floor(y);
      if(u<1||u>=side-1||j<1||j>=side-1)continue;
      weights[(j*side+u)*4+tint]+=weight;
      if(item.n===focus)reference.push(x,y);
      hits++;
    }
  }
  return {weights,samples,hits,reference};
}
function mix32(i){
  i=Math.imul(i^(i>>>16),0x7feb352d);
  i=Math.imul(i^(i>>>15),0x846ca68b);
  return ((i^(i>>>16))>>>0)/4294967296;
}
const densityGain=mean=>.222+Math.min(.06,.012/Math.max(.02,mean));
function period(i,a,b,c,val){
  const draw=mix32(i+73541)*val;
  return draw<a?1:draw<a+b?2:draw<a+b+c?3:4;
}
// Two bits select the contributing year, six store a tone-mapped density.
// Palette, exposure, grain and the bright reference contour stay live.
export function encodeDensity({weights,hits},side,traced){
  const out=new Uint8Array(side*side);
  const gain=densityGain(hits/out.length)*out.length/Math.max(1,traced);
  for(let i=0;i<weights.length;i+=4){
    const a=weights[i],b=weights[i+1],c=weights[i+2],val=a+b+c+weights[i+3];
    if(!val)continue;
    out[i/4]=((period(i,a,b,c,val)-1)<<6)|Math.max(1,Math.round(63*(1-Math.exp(-val*gain))));
  }
  return out;
}
export function decodeProjection(raw,view){
  const newline=raw.indexOf(10);
  if(newline<0)throw Error('Missing projection header');
  const head=JSON.parse(new TextDecoder().decode(raw.subarray(0,newline)));
  const {side}=head;
  if(head.version!==1||head.view!==view||!Number.isInteger(side)||side<64||side>512)throw Error('Bad projection');
  let off=newline+1;
  const result=new Map();
  for(const cell of head.cells){
    const density=raw.subarray(off,off+side*side);off+=side*side;
    const ref=raw.subarray(off,off+cell.bytes);off+=cell.bytes;
    result.set(cell.key,{...cell,side,density,ref});
  }
  if(off!==raw.length||result.size!==head.cells.length)throw Error('Bad projection length');
  return result;
}
const previews=new Map();
export function previewMatches(preview,cell){
  const row=preview?.get(cell.key);
  return row&&row.n===cell.cover.n&&row.stamp===cell.stamp&&row.traced===cell.traced;
}
export function projectionPreview(specs,state){
  const view=state.view,hash=specs.projections?.[view];
  if(!hash||!state.align||state.preset!=='evolution'||state.pool!=='all'||state.set!=='collection'||
    state.year!=='all'||state.picks.some(p=>p.length)||state.chosen.length)return null;
  if(!previews.has(hash))previews.set(hash,(async()=>{
    const response=await fetch('/data/atlas/'+view+'.bin?v='+hash.slice(0,12),{priority:'high'});
    if(!response.ok)throw Error('Projection unavailable');
    const data=await response.arrayBuffer();
    if(globalThis.crypto?.subtle){
      const digest=await crypto.subtle.digest('SHA-256',data);
      if(Array.from(new Uint8Array(digest),x=>x.toString(16).padStart(2,'0')).join('')!==hash)
        throw Error('Projection checksum mismatch');
    }
    const stream=new Blob([data]).stream().pipeThrough(new DecompressionStream('gzip'));
    return decodeProjection(new Uint8Array(await new Response(stream).arrayBuffer()),view);
  })().catch(()=>{previews.delete(hash);return null}));
  return previews.get(hash);
}
export function drawParticles(canvas,cell,options,pixels,preview=null){
  const size=preview?.side||Math.max(100,Math.min(1000,Math.round(pixels)));
  const paper=document.documentElement.dataset.theme!=='gold',palette=paper?inks:lights;
  const key=[paper,cell.stamp,cell.cover.n,options.align,options.emphasis,options.exposure,size,!!preview].join('/');
  if(canvas.dataset.render===key)return;
  const {weights,samples,hits,reference:fullReference}=preview||sampleGrid(cell,options,size);
  let reference=fullReference;
  if(preview?.bytes&&(options.emphasis||cell.traced===1)){
    const cover={...cell.cover,byteStart:0,grid:preview.grid,flip:preview.flip,align:preview.align};
    reference=sampleGrid({cover,items:[cover],traced:1},options,size,preview.ref).reference;
  }
  canvas.width=canvas.height=size;
  const ctx=canvas.getContext('2d');
  const image=ctx.createImageData(size,size),out=image.data;
  const normal=(size*size)/Math.max(1,cell.traced);
  const mean=hits/(size*size);
  const strength=options.exposure;
  // Use local density to control intensity. Grain modulates light only on occupied pixels.
  const gain=densityGain(mean);
  for(let i=0;i<out.length;i+=4){
    let q,brightness;
    if(preview){
      const code=preview.density[i/4];
      if(!code)continue;
      q=1+(code>>6);
      brightness=Math.pow(1-Math.pow(1-(code&63)/63,strength),1.18);
    }else{
      const a=weights[i],b=weights[i+1],c=weights[i+2],val=a+b+c+weights[i+3];
      if(!val)continue;
      q=period(i,a,b,c,val);
      brightness=Math.pow(1-Math.exp(-val*normal*gain*strength),1.18);
    }
    const noise=mix32(i+4037);
    const grain=mean>.45?(.13+2.55*noise**4):(.35+1.14*noise);
    const v=Math.min(1,brightness*grain*(reference?.78:1.28));
    const hot=Math.max(0,(v-.77)*2.5);
    for(let channel=0;channel<3;channel++){
      const rgb=palette[q][channel];
      out[i+channel]=paper?Math.round(rgb*(1-hot*.62)):Math.min(255,(rgb*1.23-56)*(1-hot)+255*hot);
    }
    out[i+3]=Math.round(255*Math.min(1,v*(paper?1.48:1)));
  }
  ctx.putImageData(image,0,0);
  // A very small bloom around the real points. Nothing is drawn into an empty cell.
  ctx.save();
  ctx.globalCompositeOperation=paper?'source-over':'lighter';
  ctx.globalAlpha=paper?.1:.3;
  ctx.filter='blur('+Math.max(1,size/130)+'px)';
  ctx.drawImage(canvas,0,0);
  ctx.restore();
  if(reference?.length){
    ctx.save();
    const base=palette[band(cell.cover)];
    const r=Math.max(.72,Math.min(2.35,size/248));
    const boost=cell.cover.points>3000?.81:1.13;
    ctx.fillStyle='rgb('+base.join(',')+')';
    ctx.globalCompositeOperation='source-over';
    for(let i=0;i<reference.length;i+=2){
      const length=boost*r*(.68+.94*mix32(i+2019));
      ctx.globalAlpha=Math.min(1,(.38+.60*mix32(i+3981))*Math.sqrt(strength));
      ctx.fillRect(reference[i]-length/2,reference[i+1]-length/2,length,length);
    }
    ctx.globalCompositeOperation=paper?'source-over':'lighter';
    ctx.globalAlpha=paper?.13:.32;
    ctx.filter='blur('+Math.max(1,size/145)+'px)';
    ctx.drawImage(canvas,0,0);
    ctx.restore();
  }
  canvas.dataset.render=key;
  canvas.dataset.quality=preview?'preview':'full';
  canvas.dataset.samples=String(samples);
  canvas.dataset.hits=String(hits);
  canvas.dataset.works=String(cell.traced);
}
