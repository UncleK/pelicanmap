// Z is up. An orbiting perspective camera projects a single lattice of real 3-D positions.
// Front looks along +Y, side along -X, top along -Z. Only those three views collapse a dimension.
import {axisColor,name} from './model.js';
import {num,language} from './labels.js';

export const halfPi=Math.PI/2;
export const targets={free:[.548,.223],front:[0,0],side:[halfPi,0],top:[0,halfPi]};
export function homeView(w,h){
  return w/h<.83?[.164,.36]:targets.free;
}
export const clamp=(a,lo,hi)=>Math.max(lo,Math.min(hi,a));
export const angle=t=>Math.atan2(Math.sin(t),Math.cos(t));
export function newCamera(){
  return {yaw:targets.free[0],pitch:targets.free[1],zoom:1,panX:0,panY:0};
}
export function nearest(camera){
  if(camera.pitch>halfPi-.102)return 'top';
  if(Math.abs(camera.pitch)>.084)return '';
  if(Math.abs(angle(camera.yaw))<.082)return 'front';
  if(Math.abs(angle(camera.yaw-halfPi))<.082)return 'side';
  return '';
}
export function wireContext(canvas,w,h,dpr){
  const ww=Math.round(w*dpr),hh=Math.round(h*dpr);
  if(canvas.width!==ww||canvas.height!==hh){canvas.width=ww;canvas.height=hh}
  const g=canvas.getContext('2d');
  g.setTransform(dpr,0,0,dpr,0,0);
  g.clearRect(0,0,w,h);
  return g;
}
function line(ctx,a,b,col,width=1){
  ctx.strokeStyle=col;ctx.lineWidth=width;ctx.beginPath();ctx.moveTo(a.x,a.y);ctx.lineTo(b.x,b.y);ctx.stroke();
}
function star(g,x,y,rad,alpha,arms=false){
  g.fillStyle='rgba(255,228,166,'+alpha+')';
  if(arms){
    g.fillRect(x-rad,y-.5,rad*2,1);
    g.fillRect(x-.5,y-rad,1,rad*2);
  }else{
    g.beginPath();g.arc(x,y,rad,0,Math.PI*2);g.fill();
  }
}
export function projectScene(g,w,h,camera,cube,moving=false){
  const [nx,ny,nz]=cube.shape;
  const {yaw,pitch,zoom,panX,panY}=camera;
  const ca=Math.cos(yaw),sa=Math.sin(yaw),cb=Math.cos(pitch),sb=Math.sin(pitch);
  const small=w<680, narrow=w/h<1.18,portrait=w/h<.83;
  const step=portrait?[clamp(w/h*.83,.38,.70),.854,1]:[narrow?1.72:2.48,narrow?1.04:1.36,1];
  const dx=nx*step[0],dy=ny*step[1],dz=nz;
  const far=11*Math.hypot(dx,dy,dz);
  function project(x,y,z){
    const a=(x-nx/2)*step[0],b=(y-ny/2)*step[1],c=z-nz/2;
    const depth=ca*b-sa*a;
    const dist=depth*cb-c*sb;
    const perspective=far/(far+dist);
    return {x:(ca*a+sa*b)*perspective,y:-(c*cb+depth*sb)*perspective,d:dist,s:perspective};
  }
  const corners=[0,nx].flatMap(i=>[0,ny].flatMap(j=>[0,nz].map(k=>project(i,j,k))));
  const range=key=>[Math.min(...corners.map(c=>c[key])),Math.max(...corners.map(c=>c[key]))];
  const [x0,x1]=range('x'),[y0,y1]=range('y'),[d0,d1]=range('d');
  const zn=cube.axes[2].key,yn=cube.axes[1].key;
  const left=small?(zn==='year'?44:32):(zn==='q'?Math.min(105,w*.082):132);
  const right=small?(portrait?35:22):(yn==='form'?Math.min(108,w*.082):126);
  const top=small?18:28,bottom=small?51:65;
  const scale=Math.max(2,Math.min((w-left-right)/(x1-x0),(h-top-bottom)/(y1-y0)))*zoom;
  const ox=(w+left-right-(x0+x1)*scale)/2+panX;
  const oy=(h+top-bottom-(y0+y1)*scale)/2+panY;
  function p(x,y,z){
    const a=project(x,y,z);
    return {x:a.x*scale+ox,y:a.y*scale+oy,d:(a.d-d0)/(d1-d0),s:a.s};
  }
  const edges=[],dots=[];
  for(let i=0;i<=nx;i++)for(let j=0;j<=ny;j++)for(let k=0;k<=nz;k++){
    const ex=i===0||i===nx,ey=j===0||j===ny,ez=k===0||k===nz;
    const n=Number(ex)+Number(ey)+Number(ez);
    const a=p(i,j,k);
    const add=(b,type)=>edges.push({a,b,type,depth:(a.d+b.d)/2});
    if(i===0)add(p(nx,j,k),Number(ey)+Number(ez));
    if(j===0)add(p(i,ny,k),Number(ex)+Number(ez));
    if(k===0)add(p(i,j,nz),Number(ex)+Number(ey));
    if(n>0)dots.push({a,n});
  }
  edges.sort((x,y)=>y.depth-x.depth);
  for(const {a,b,type,depth} of edges){
    const alpha=[.235,.56,.97][type]*(1-.5*depth);
    line(g,a,b,'rgba(221,168,92,'+alpha+')',type===2?1.16:.8);
  }
  for(const {a,n} of dots){
    if(n>=2&&!moving){
      g.shadowColor='rgba(255,162,64,.88)';g.shadowBlur=5;
    }
    star(g,a.x,a.y,n===3?2.2:n===2?1.55:1,(n===1?.58:.99)*(1-.42*a.d));
    g.shadowBlur=0;
  }
  const labels=[];
  const addLabel=(i,index,pos,placement,offset=0)=>{
    const axis=cube.axes[i],id=axis.shown[index];
    labels.push({i,index,id,text:small&&i===1&&axis.key==='form'&&id==='3d-game'?'3D':name(axis,id),color:axisColor(axis,id),
      count:w>=880&&i===2&&['q','year'].includes(zn)?num(axis.count.get(id)||0):'',
      x:pos.x,y:pos.y,placement,offset});
  };
  const sx=ca>=0,sy=sa>=0;
  const edgeZ=sb>=0?0:nz;
  const leftEdgeX=sx?0:nx, leftEdgeY=sy?0:ny;
  const yNear=sx?0:ny, xNear=sy?nx:0;
  const vertical=sb>=0?'below':'above';
  if(!small&&Math.abs(cb)>.22||small&&Math.abs(cb)>.47){
    for(let k=0;k<nz;k++)addLabel(2,k,p(leftEdgeX,leftEdgeY,k+.5),'left');
  }
  const crowded=Math.abs(ca)<.38;
  if(!crowded||Math.abs(sb)>.44){
    for(let i=0;i<nx;i++)addLabel(0,i,p(i+.5,yNear,edgeZ),vertical);
  }
  if((Math.abs(sa)>.19||Math.abs(sb)>.36||portrait)&&(!small||crowded||Math.abs(sb)>.58||portrait)){
    for(let j=0;j<ny;j++) {
      const placement=crowded?vertical:sy===sx?'right':'left';
      const pos=p(xNear,j+.5,edgeZ);
      addLabel(1,j,pos,placement,crowded?0:5);
    }
  }
  const tw=(portrait?step[0]*.8:narrow?.51:.659)*scale,th=(portrait?.252:narrow?.53:.642)*scale;
  return {labels,scale,unit:step,positions:cube.cells.map(cell=>{
    const [x,y,z]=cell.coords;
    const pos=p(x+.5,y+.5,z+.5);
    const ar=cell.cover.aspect;
    const width=Math.max(13,Math.min(tw,th*ar)*pos.s);
    return {...pos,w:width,h:width/ar};
  })};
}
export function flatScene(g,w,h,camera,cube,mosaic=false){
  const [xi,yi]=cube.indexes;
  const x=cube.axes[xi],y=cube.axes[yi];
  const narrow=w<680, small=w<410;
  const left=narrow?(y.key==='q'?34:y.key==='year'?48:language()==='zh-CN'?53:75):
    y.key==='year'?Math.min(123,w*.099):y.key==='q'?Math.min(94,w*.068):Math.min(w*.124,190);
  const tilt=x.key==='family'&&w/x.length<98;
  const right=narrow?(tilt?21:9):Math.max(30,w*.037);
  const top=tilt?75:narrow?39:50,bottom=narrow?19:22;
  const aw=Math.max(40,w-left-right),ah=Math.max(48,h-top-bottom);
  const ratio=aw/ah*Math.max(1,y.length)/Math.max(1,x.length);
  const gw=aw*(mosaic?1:Math.min(1,(narrow?1.68:2.34)/ratio))*camera.zoom;
  const gh=ah*(mosaic?1:Math.min(1,ratio/(narrow?.72:.84)))*camera.zoom;
  const x0=left+(aw-gw)/2+camera.panX,y0=top+(ah-gh)/2+camera.panY;
  const cw=gw/Math.max(1,x.length),ch=gh/Math.max(1,y.length);
  // Retain the same year boundaries across every column. A fixed minimum
  // keeps small years legible while dense years receive more thumbnail area.
  const mass=y.shown.slice().reverse().map(id=>Math.sqrt(y.count.get(id)||0));
  const sum=mass.reduce((a,b)=>a+b,0);
  const flexible=mosaic&&y.key==='year'&&sum;
  const dy=mass.map(n=>flexible?ch*.43+gh*.57*n/sum:ch);
  const boundaries=[y0];
  for(const height of dy)boundaries.push(boundaries.at(-1)+height);
  const middle=j=>boundaries[y.length-j-1]+dy[y.length-j-1]/2;
  for(let i=0;i<=x.length;i++){
    const u=x0+i*cw;
    line(g,{x:u,y:y0},{x:u,y:y0+gh},i===0||i===x.length?'#b4915e':'#806b49',.96);
  }
  for(let j=0;j<=y.length;j++){
    const v=boundaries[j];
    line(g,{x:x0,y:v},{x:x0+gw,y:v},j===0||j===y.length?'#b4915e':'#806b49',.96);
  }
  for(let i=0;i<=x.length;i++)for(let j=0;j<=y.length;j++)star(g,x0+i*cw,boundaries[j],narrow?2.4:4.2,.97,true);
  const labels=[];
  x.shown.forEach((id,index)=>labels.push({i:xi,index,id,text:name(x,id),color:axisColor(x,id),
    x:x0+(index+.5)*cw,y:y0,placement:'above',width:tilt?72:cw-4,tilt}));
  y.shown.forEach((id,index)=>labels.push({i:yi,index,id,text:name(y,id),color:axisColor(y,id),
    x:x0,y:middle(index),placement:'left',width:left-6,
    count:y.key==='year'&&!narrow?num(y.count.get(id)||0):''}));
  const occupied=new Set(cube.cells.map(c=>c.key));
  for(let i=0;i<x.length;i++)for(let j=0;j<y.length;j++)if(!occupied.has(i+'.'+j)){
    const cx=x0+(i+.5)*cw,cy=middle(j);
    line(g,{x:cx-7,y:cy},{x:cx+7,y:cy},'rgba(227,194,141,.32)');
  }
  return {labels,cw,ch,positions:cube.cells.map(cell=>({
    x:x0+(cell.coords[xi]+.5)*cw,y:middle(cell.coords[yi]),w:cw,h:dy[y.length-1-cell.coords[yi]],d:0,s:1
  }))};
}
