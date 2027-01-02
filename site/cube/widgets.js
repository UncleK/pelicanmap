import {t} from './labels.js';
export const $=id=>document.getElementById(id);
export function el(tag,cls,text){
  const node=document.createElement(tag);
  if(cls)node.className=cls;
  if(text!==undefined)node.textContent=text;
  return node;
}
export function icon(name){
  const svg=document.createElementNS('http://www.w3.org/2000/svg','svg');
  const ref=document.createElementNS(svg.namespaceURI,'use');
  ref.setAttribute('href','#i-'+name);
  svg.setAttribute('aria-hidden','true');
  svg.append(ref);
  return svg;
}
export function control(cmd,glyph,label,run,pressed,cls='icon',visible=false){
  const button=el('button',cls);
  button.type='button';button.dataset.cmd=cmd;
  if(glyph)button.append(icon(glyph));
  if(visible)button.append(el('span','',label)); else button.title=label;
  button.setAttribute('aria-label',label);
  if(pressed!==undefined)button.setAttribute('aria-pressed',String(pressed));
  if(run)button.addEventListener('click',run);
  return button;
}
export const action=(id,glyph,run,active)=>control(id,glyph,t(id),run,active,'',true);
export const tool=(id,glyph,run,active)=>control(id,glyph,t(id),run,active);
export function link(title,href){
  let url;
  try{url=new URL(href)}catch{return el('span')}
  if(url.protocol!=='https:'||url.username||url.password)return el('span');
  const a=el('a','',t(title));a.href=url.href;a.rel='noreferrer noopener';a.target='_blank';a.append(icon('source'));
  return a;
}
export function group(...items){const g=el('div','group');g.append(...items);return g}
export const reduced=()=>matchMedia('(prefers-reduced-motion: reduce)').matches;
export const offline=false;
let sheet,small=new Map();
export function useSheet(next){sheet=next;small.clear()}
export function thumb(item){
  if(small.has(item.n))return small.get(item.n);
  const [x,y,w,h]=item.rect;
  const c=document.createElement('canvas');
  c.width=Math.max(1,Math.round(w));c.height=Math.max(1,Math.round(h));
  c.getContext('2d').drawImage(sheet,x,y,w,h,0,0,c.width,c.height);
  const url=c.toDataURL('image/png');
  if(small.size>=180)small.delete(small.keys().next().value);
  small.set(item.n,url);
  return url;
}
export function filmTile(item){
  const [x,y,w,h]=item.rect;
  const tile=el('i','film-tile');
  tile.setAttribute('aria-hidden','true');
  tile.style.aspectRatio=w+'/'+h;
  const aspect=w/h;
  tile.style.width=Math.min(100,100*aspect/1.3)+'%';
  tile.style.backgroundImage='url("'+sheet.src+'")';
  tile.style.backgroundSize=sheet.naturalWidth*100/w+'% '+sheet.naturalHeight*100/h+'%';
  tile.style.backgroundPosition=x*100/(sheet.naturalWidth-w)+'% '+y*100/(sheet.naturalHeight-h)+'%';
  return tile;
}
export function poster(item,large=false,pinned=false){
  const image=el('img','poster');
  image.draggable=false;image.alt='#'+item.n+' · '+item.model;image.decoding='async';
  image.src=thumb(item);
  // Never auto-play a moving image as a poster. The viewer can still start
  // the reviewed original independently with its own playback controls.
  const still=item.image&&!(item.motion==='image'&&item.link===item.image)?item.image:null;
  const small=item.lite||still;
  let displayed=0;
  const upgrade=async src=>{
    if(!src||!image.isConnected)return;
    const original=new Image();
    original.decoding='async';original.fetchPriority=large===true?'auto':'low';
    original.src=src;
    try{
      await original.decode();
      const quality=src===still?2:1;
      if(image.isConnected&&quality>displayed){displayed=quality;image.src=original.src}
    }catch{}
  };
  if(large===true){
    // On a fast carousel don't fetch an 8 MB original on every tick.
    setTimeout(()=>upgrade(small),0);
    if(still&&still!==small&&!navigator.connection?.saveData)
      setTimeout(()=>upgrade(still),pinned?0:640);
  }else if(!navigator.connection?.saveData&&small){
    setTimeout(()=>{
      if(!image.isConnected)return;
      const rect=image.parentElement.getBoundingClientRect();
      if(rect.width*devicePixelRatio>94&&rect.height*devicePixelRatio>68&&
        rect.right>0&&rect.left<innerWidth&&rect.bottom>0&&rect.top<innerHeight)upgrade(small);
    },large==='wall'?190:140);
  }
  return image;
}
export function stopLive(host){
  for(const node of host.querySelectorAll('.live')){
    if(node.tagName==='VIDEO'){node.pause();node.removeAttribute('src');node.load()}
    node.remove();
  }
}
export function startLive(host,item,{fail,detail=false}={}){
  if(!item.motion||item.stillOnly||offline)return;
  stopLive(host);
  const kind=item.motion==='image'?'img':item.motion;
  const node=el(kind,'live');
  node.setAttribute('aria-label',item.model);
  node.title=item.model;
  const ready=()=>{if(node.isConnected)node.classList.add('playing')};
  const error=()=>{if(node.isConnected){node.remove();fail?.()}};
  node.addEventListener('error',error,{once:true});
  if(kind==='video'){
    node.autoplay=true;node.muted=true;node.loop=true;node.playsInline=true;
    node.disablePictureInPicture=true;
    node.addEventListener('playing',ready,{once:true});
  }else{
    node.addEventListener('load',ready,{once:true});
    if(kind==='iframe'){
      node.sandbox='allow-scripts';
      node.referrerPolicy='no-referrer';
      node.allow="autoplay 'none'; camera 'none'; microphone 'none'; fullscreen 'none'";
    }
  }
  if(detail&&kind!=='iframe'){
    node.style.width='100%';node.style.height='100%';
  }
  const local=/^\/(?:assets|media)\//.test(item.link);
  const demo=item.link?.startsWith('https://pelicanmap-demos.aveniqa.com/demos/');
  if(!demo&&(!local||kind==='iframe')){fail?.();return}
  node.src=item.link;
  if(kind==='iframe'){
    // Keep the complete demo viewport when a 3-D cell is much smaller than its artwork.
    const fit=()=>{
      const w=host.clientWidth,h=host.clientHeight;
      const [vw,vh]=({
        'wallaby-a-cycling-pelican-2026-10-24':[900,700],
        'wallaby-b-cycling-pelican-2026-10-24':[900,700],
        'x-aidad-kimi-k3-1-pro-max-2026-10-24':[1600,900],
        'x-aidad-kimi-k3-1-pro-standard-2026-10-24':[1200,1100],
        'linuxdo-hkebei-qwen4-35b-pelican-chronicle-2026-12-07':[1024,700],
        'github-olgaiv39-gpt6-mechanical-pelican-2026-12-23':[920,1060]
      })[item.id]||[800,800/item.aspect];
      const scale=Math.min(w/vw,h/vh);
      node.style.width=vw+'px';node.style.height=vh+'px';
      node.style.maxWidth='none';node.style.maxHeight='none';
      node.style.transformOrigin='top left';node.style.transform='scale('+scale+')';
      node.style.left=((w-scale*vw)/2)+'px';node.style.top=((h-scale*vh)/2)+'px';
      node.style.margin='0';node.style.right='auto';node.style.bottom='auto';
    };
    fit();
    node.addEventListener('load',fit,{once:true});
  }
  host.append(node);
  if(kind==='video')node.play().catch(error);
  return node;
}
export function backdrop(dialog){
  dialog.addEventListener('click',e=>{
    if(e.target!==dialog)return;
    const r=dialog.getBoundingClientRect();
    if(e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom)dialog.close();
  });
}
