import {t} from './labels.js';
import {name,letters} from './model.js';
import {el,icon} from './widgets.js';

// Same right-handed camera basis as fieldScene. The negative half of each
// axis is dashed. A long label is never positioned on a foreshortened axis.
export function directions(yaw,pitch){
  const c=Math.cos(yaw),s=Math.sin(yaw),v=Math.sin(pitch),u=Math.cos(pitch);
  return [[c,s*v,-s*u],[s,-c*v,c*u],[0,-u,-v]];
}
const ns='http://www.w3.org/2000/svg';
function svg(tag,attrs={}){
  const n=document.createElementNS(ns,tag);
  for(const [key,value] of Object.entries(attrs))n.setAttribute(key,value);
  return n;
}
export function orientation(stage,select,view){
  const box=el('aside','axis-guide');
  box.setAttribute('aria-label',t('orientation'));
  const toggle=el('button','axis-widget'),plot=svg('svg',{viewBox:'-55 -55 110 110','aria-hidden':'true'});
  plot.append(svg('circle',{r:46,class:'guide-ring'}),svg('circle',{r:30,class:'guide-ring faint'}));
  for(let i=0;i<24;i++){
    const a=i*Math.PI/12,r=i%6?43:41;
    plot.append(svg('line',{x1:Math.cos(a)*r,y1:Math.sin(a)*r,x2:Math.cos(a)*46,y2:Math.sin(a)*46,class:'guide-ring'}));
  }
  const axes=Array.from(letters,(letter,i)=>{
    const group=svg('g',{class:'guide-'+letter});
    const negative=svg('line',{class:'negative'}),line=svg('line'),tip=svg('circle',{r:2.8}),label=svg('text',{'text-anchor':'middle',dy:4});
    label.textContent=letter;
    group.append(negative,line,tip,label);plot.append(group);
    return {group,negative,line,tip,label};
  });
  plot.append(svg('circle',{r:3.2,class:'guide-origin'}));
  toggle.append(plot);
  const legend=el('div','axis-legend');
  box.append(toggle,legend);stage.append(box);
  box.hidden=true;
  const small=matchMedia('(max-width: 720px), (max-height: 510px)');
  let expanded=!small.matches;
  function sync(){
    legend.hidden=!expanded;
    toggle.setAttribute('aria-expanded',String(expanded));
    toggle.title=t('orientation');toggle.setAttribute('aria-label',toggle.title);
  }
  small.addEventListener('change',()=>{expanded=!small.matches;sync()});
  toggle.onclick=()=>{expanded=!expanded;sync()};
  for(const event of ['pointerdown','pointermove','wheel','click'])box.addEventListener(event,e=>e.stopPropagation());
  let last,previous=0;
  return (cube,camera,visible)=>{
    box.hidden=!visible||!cube.visible.length;
    if(box.hidden)return;
    if(last!==cube){
      last=cube;
      sync();
      box.setAttribute('aria-label',t('orientation'));
      legend.replaceChildren(...cube.axes.map((axis,i)=>{
        const row=el('button','guide-'+letters[i]);
        const first=name(axis,axis.shown[0]),end=name(axis,axis.shown.at(-1));
        const range=axis.shown.length>1?first+' → '+end:first;
        row.append(el('strong','',letters[i]),el('span','',t(axis.key)),el('small','',range));
        row.title=t(axis.key)+' · '+range+' · '+t('sliceAction');
        row.setAttribute('aria-label',row.title);
        row.onclick=()=>select(i);
        return row;
      }));
      const quick=el('div','axis-quick');
      for(const k of ['front','side','top']){
        const b=el('button','',t(k));b.prepend(icon(k));
        b.onclick=()=>view(k);quick.append(b);
      }
      legend.append(quick);
    }
    const now=performance.now();
    if(now-previous<24&&lastPoseSame(camera))return;
    previous=now;
    const pos=directions(camera.yaw,camera.pitch);
    // Spread only the letters at near-end-on bearings, leaving the arrows exact.
    const captions=[];
    for(const i of [2,0,1]){
      const [x,y,z]=pos[i],a=axes[i],ux=x*29,uy=y*29;
      const angle=Math.atan2(y,x);
      let u,v;
      for(const delta of [0,.55,-.55,1,-1,1.6,-1.6]){
        u=37*Math.cos(angle+delta);v=37*Math.sin(angle+delta);
        if(!captions.some(([cx,cy])=>Math.hypot(cx-u,cy-v)<18))break;
      }
      captions.push([u,v]);
      a.negative.setAttribute('x2',-ux);a.negative.setAttribute('y2',-uy);
      a.line.setAttribute('x2',ux);a.line.setAttribute('y2',uy);
      a.tip.setAttribute('cx',ux);a.tip.setAttribute('cy',uy);
      a.tip.setAttribute('r',3-z*.62);
      a.label.setAttribute('x',u);a.label.setAttribute('y',v);
    }
    box.dataset.pose=camera.yaw.toFixed(3)+','+camera.pitch.toFixed(3);
    function lastPoseSame(cam){return box.dataset.pose===cam.yaw.toFixed(3)+','+cam.pitch.toFixed(3)}
  };
}
