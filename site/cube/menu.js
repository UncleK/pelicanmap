import {dimensions,presets,presetAxes,setPreset,setYear,letters,setSlice,name,axisColor,selectPool,clearSlices} from './model.js';
import {t,num,language,LANGS,LANGUAGE_NAMES,changeLanguage} from './labels.js';
import {$,el,tool,control,icon} from './widgets.js';
const pop=$('pop');
let opener=null;
export function closeMenu(focus=false){
  pop.hidden=true;
  pop.replaceChildren();
  if(opener){
    opener.setAttribute('aria-expanded','false');
    if(focus)opener.focus({preventScroll:true});
  }
  opener=null;
}
function position(button,below){
  const r=button.getBoundingClientRect();
  pop.style.left=Math.min(innerWidth-pop.offsetWidth-10,Math.max(10,r.left))+'px';
  pop.style.top=below?r.bottom+7+'px':'auto';
  pop.style.bottom=below?'auto':innerHeight-r.top+7+'px';
}
export function openMenu(button,below,fill,force=false){
  if(opener===button&&!force){closeMenu(true);return}
  closeMenu();opener=button;
  opener.setAttribute('aria-expanded','true');
  pop.hidden=false;
  fill(pop);
  position(button,below);
  if(button.matches(':focus-visible'))pop.querySelector('input,button,select')?.focus({preventScroll:true});
}
document.addEventListener('pointerdown',e=>{if(opener&&!opener.contains(e.target)&&!pop.contains(e.target))closeMenu()});
document.addEventListener('keydown',e=>{if(e.key==='Escape'&&!pop.hidden){e.preventDefault();closeMenu(true)}});
window.addEventListener('resize',()=>closeMenu());
function item(label,checked,run,count){
  const b=control('item','',label,run,checked,'item',true);
  if(count!=null)b.append(el('small','',String(count)));
  const mark=el('i','mark');if(checked)mark.append(icon('check'));
  b.append(mark);
  return b;
}
export function chooseCube(button,state,render){
  openMenu(button,true,p=>{
    const custom=()=>{
      p.replaceChildren();
      const row=el('div','row');
      row.append(tool('prev','prev',()=>{closeMenu();chooseCube(button,state,render)}),el('h3','',t('custom')),tool('close','close',()=>closeMenu(true)));
      p.append(row);
      const axes=state.axes.slice(),selects=[];
      for(let i=0;i<3;i++){
        const group=el('div','row'),label=el('label','',letters[i]),s=el('select');
        label.htmlFor=s.id='axis-'+letters[i];
        for(const dim of dimensions){
          const opt=el('option','',t(dim));opt.value=dim;s.append(opt);
        }
        s.value=axes[i];
        s.onchange=()=>{
          const other=axes.indexOf(s.value);
          if(other!==-1){axes[other]=axes[i];selects[other].value=axes[i]}
          axes[i]=s.value;
        };
        selects.push(s);
        group.append(label,s);p.append(group);
      }
      p.append(control('apply','',t('apply'),()=>{closeMenu();setPreset(state,'custom',axes);render()},undefined,'apply',true));
    };
    for(const key of Object.keys(presets)){
      const axes=presetAxes(state,key);
      const b=item(t(key),state.preset===key,()=>{
        if(key!=='models'){
          closeMenu();setPreset(state,key);
          // A row for each exact source model prevents merging identically named effort levels.
          if(key==='settings')state.view='top';
          render();return;
        }
        const head=el('div','row');
        head.append(tool('prev','prev',()=>{closeMenu();chooseCube(button,state,render)}),el('h3','',t('family')),tool('close','close',()=>closeMenu(true)));
        p.replaceChildren(head);
        for(const f of state.members||[]){
          const option=item(t(f),state.family===f,()=>{
            const prior=state.family;
            closeMenu();setPreset(state,key);
            if(f!==prior&&state.picks[0].length){state.picks[0]=[];state.cleared.push('group')}
            state.family=f;render();
          });
          option.dataset.family=f;p.append(option);
        }
        p.append(el('p','help',t('modelNote')));
      });
      b.dataset.preset=key;
      const text=el('small','',axes.map(tkey=>t(tkey)).join(' · '));
      text.style.display='block';
      b.querySelector('span').append(text);
      p.append(b);
    }
    p.append(el('hr'));
    const b=item(t('custom'),state.preset==='custom',custom);
    b.dataset.preset='custom';p.append(b);
    p.append(el('p','help',t('settingNote')));
  });
}
export function summaryMenu(button,state,cube,total,seed,render){
  openMenu(button,true,p=>{
    const head=el('div','row');head.append(el('h3','',t('summary')),tool('close','close',()=>closeMenu(true)));p.append(head);
    for(const [key,data] of Object.entries(seed.sets)){
      const b=item(t(key),state.set===key,()=>{
        closeMenu();
        if(key==='collection')selectPool(state,'all');
        state.set=key;
        if(key==='collection'){
          setYear(state,'all');clearSlices(state);setPreset(state,'evolution');
        }else{
          if(state.year!=='all'&&!data.byYear[state.year]?.length)setYear(state,'all');
          if(state.preset==='settings'&&key==='derivative')setPreset(state,'evolution');
        }
        render();
      },num(data.total));
      b.dataset.set=key;p.append(b);
    }
    p.append(el('p','help',t('collectionNote')),el('hr'));
    const counts={cohort:total,included:cube.scope.length,selected:cube.selected.length,
      displayed:cube.visible.length,unknownAxis:cube.unknown,noPoints:cube.untraced};
    for(const [key,n] of Object.entries(counts)){
      const row=el('div','row stat');row.dataset.stat=key;
      row.append(el('span','',t(key)),el('strong','',num(n)));p.append(row);
    }
    const note={models:'modelNote',settings:'settingNote',technology:'reportedTech',deployment:'deploymentNote'};
    const hint=note[state.preset]||(state.set==='standard'?'allNote':null);
    if(hint)p.append(el('hr'),el('p','help',t(hint)));
    const row=el('div','row');
    for(let i=0;i<3;i++)row.append(el('small','',letters[i]+' · '+t(state.axes[i])));
    p.append(row);
  });
}
export function chooseYear(button,state,seed,enter){
  openMenu(button,true,p=>{
    const head=el('div','row');
    head.append(el('h3','',t('year')),tool('close','close',()=>closeMenu(true)));
    p.append(head);
    const forFamilies=state.pool==='custom'?state.include:null;
    for(const y of ['all',...seed.years.slice().reverse()]){
      const group=seed.sets[state.set];
      const byFamily=y==='all'?group.families:group.byYear[y];
      const count=byFamily.reduce((a,[f,n])=>a+(!forFamilies||forFamilies.includes(f)?n:0),0);
      const b=item(y==='all'?t('allYears'):y,state.year===y,()=>{
        closeMenu();enter(y);
      },num(count));
      b.dataset.year=y;b.disabled=!count;p.append(b);
    }
    p.append(el('hr'),el('p','help',t('yearNote')));
  });
}
export function chooseFamilies(button,state,seed,render){
  openMenu(button,true,p=>{
    const data=seed.sets[state.set];
    const counts=state.year==='all'?data.families:data.byYear[state.year];
    const head=el('div','row');
    head.append(el('h3','',t('family')),tool('close','close',()=>closeMenu(true)));
    p.append(head);
    const selected=new Set(state.pool==='custom'?state.include:[]);
    const apply=(kind,group=[])=>{
      closeMenu();
      selectPool(state,kind,group);
      render();
    };
    const all=item(t('allFamilies'),state.pool==='all',()=>apply('all'),num(counts.reduce((a,[,n])=>a+n,0)));
    all.dataset.pool='all';p.append(all);
    const other=counts.find(([f])=>f==='Other')?.[1]||0;
    p.append(el('p','help',t('poolNote',{n:counts.length-Number(other>0),m:other})),el('hr'));
    const search=el('input');search.type='search';search.placeholder=t('chooseSet')+' · '+t('search');search.setAttribute('aria-label',search.placeholder);
    const options=el('div','options');
    const use=control('apply','',t('apply'),()=>apply('custom',Array.from(selected)),undefined,'apply',true);
    const update=()=>{
      const works=counts.reduce((s,[k,n])=>s+(selected.has(k)?n:0),0);
      use.textContent=t('apply')+' · '+t('pickFamily',{n:selected.size})+' · '+num(works);
      use.disabled=!works;
    };
    const filter=()=>{
      const q=search.value.trim().toLowerCase();
      options.replaceChildren();
      for(const [family,n] of counts){
        const label=t(family);
        if(![family,label].join(' ').toLowerCase().includes(q))continue;
        const b=item(label,selected.has(family),()=>{
          if(selected.has(family))selected.delete(family);else selected.add(family);
          b.setAttribute('aria-pressed',String(selected.has(family)));
          const mark=b.querySelector('.mark');mark.replaceChildren();
          if(selected.has(family))mark.append(icon('check'));
          update();
        },num(n));
        b.dataset.pick=family;
        options.append(b);
      }
    };
    search.oninput=filter;
    filter();update();
    p.append(search,options,use);
  });
}
export function chooseLanguage(button,render){
  openMenu(button,true,p=>{
    LANGS.forEach((lang,i)=>{
      const b=item(LANGUAGE_NAMES[i],language()===lang,()=>{closeMenu();changeLanguage(lang);render()});
      b.dataset.lang=lang;p.append(b);
    });
  });
}
export function sliceMenu(i,state,getCube,render,enter,refresh=false,query='',scroll=0){
  const a=getCube().axes[i];
  const trigger=$('slice-'+i);
  openMenu(trigger,false,p=>{
    const update=()=>{
      const q=search.value,offset=opts.scrollTop,active=search===document.activeElement;
      render();
      sliceMenu(i,state,getCube,render,enter,true,q,offset);
      if(active)pop.querySelector('input')?.focus();
    };
    const head=el('div','row');
    head.append(el('h3','',letters[i]+'  ·  '+t(a.key)),el('small','',t('multi')),tool('close','close',()=>closeMenu(true)));
    p.append(head);
    if(a.pages>1){
      const pager=el('div','row');
      const go=d=>{state.pages[i]+=d;if(a.key==='group')state.pages=state.pages.map((v,j)=>j===i?v:0);update()};
      const prev=tool('prev','prev',()=>go(-1)),next=tool('next','next',()=>go(1));
      prev.disabled=a.page===0;next.disabled=a.page===a.pages-1;
      pager.append(prev,el('span','',t('page',{i:a.page+1,n:a.pages})),next);p.append(pager);
    }
    if(a.key==='group')p.append(el('p','help',t('groupNote')));
    if(a.key==='family'&&a.ids.some(x=>x.startsWith('tail-'))){
      const families=item(t('chooseSet'),false,()=>{closeMenu();$('pool').click()});
      families.dataset.openFamilies='true';
      p.append(families);
    }
    const time=i===2&&state.preset!=='custom'&&['year','q'].includes(a.key);
    if(time){
      if(a.key==='q'){
        const back=item(t('allYears'),false,()=>{closeMenu();enter('all')});
        back.dataset.year='all';p.append(back,el('hr'));
      }
      p.append(el('p','help',t('yearNote')));
    }
    if(state.preset==='settings'&&a.key==='effort')p.append(el('p','help',t('settingNote')));
    const search=el('input');search.type='search';search.placeholder=t('search');search.value=query;
    if(a.ids.length>8)p.append(search);
    const reset=item(t('all'),!a.picks.length,()=>{setSlice(state,i,null);update()},num(a.totalAvailable));
    reset.dataset.all='true';p.append(reset,el('hr'));
    const opts=el('div','options');p.append(opts);
    const fill=()=>{
      opts.replaceChildren();
      const needle=search.value.trim().toLowerCase();
      for(const id of a.ids){
        const title=name(a,id);
        if(needle&&!(title+' '+id).toLowerCase().includes(needle))continue;
        const b=item(title,a.picks.includes(id),e=>{
          const anchor=a.picks.at(-1);
          if(e.shiftKey&&anchor&&anchor!==id){
            const lo=a.ids.indexOf(anchor),hi=a.ids.indexOf(id);
            const range=a.ids.slice(Math.min(lo,hi),Math.max(lo,hi)+1);
            state.picks[i]=Array.from(new Set(a.picks.concat(hi<lo?range.reverse():range)));
            state.pages[i]=0;
          }else setSlice(state,i,id,true);
          update();
        },num(a.available.get(id)?.length||0));
        b.dataset.value=id;
        const color=axisColor(a,id);
        if(color)b.style.color=color;
        if(a.pages>1&&a.shown.includes(id))b.style.borderLeft='2px solid var(--gold)';
        opts.append(b);
      }
    };
    search.oninput=fill;fill();
    opts.scrollTop=scroll;
    const into=time&&a.key==='year'&&a.picks.length===1?a.picks[0]:null;
    const confirm=control('apply','',into?t('enterYear',{y:into}):t('apply'),()=>{
      closeMenu(true);if(into)enter(into);
    },undefined,'apply',true);
    p.append(confirm);
  },refresh);
}
export function optionsMenu(button,state,update){
  openMenu(button,false,p=>{
    const head=el('div','row');head.append(el('h3','',t('layer')),tool('close','close',()=>closeMenu(true)));p.append(head);
    for(const [key,yes,no] of [['align','register','raw'],['emphasis','highlight','equal']]){
      const row=el('div','row');
      const set=on=>{
        state[key]=on;left.setAttribute('aria-pressed',String(on));right.setAttribute('aria-pressed',String(!on));update();
      };
      const left=item(t(yes),state[key],()=>set(true)),right=item(t(no),!state[key],()=>set(false));
      for(const b of [left,right]){b.style.flex='1';b.querySelector('.mark').remove()}
      left.dataset.cmd=yes;right.dataset.cmd=no;
      row.append(left,right);p.append(row);
    }
    const row=el('div','row'),slider=el('input'),label=el('label','',t('light'));
    label.htmlFor=slider.id='exposure';
    slider.type='range';slider.min='.4';slider.max='2';slider.step='.1';slider.value=state.exposure;
    slider.addEventListener('input',()=>{state.exposure=Number(slider.value);update()});
    row.append(label,slider);p.append(el('hr'),row,el('p','help',t('weightNote')));
  });
}
