// Run before the body paints. A blocked preference store never blocks the archive.
(() => {
  const root = document.documentElement;
  root.classList.add('menu-enabled');
  const key = 'pelican-theme';
  const query = new URLSearchParams(location.search).get('theme');
  const supported = value => value === 'paper' || value === 'gold';
  const narrow=matchMedia('(max-width:720px)').matches;
  let layout=new URLSearchParams(location.search).get('view');
  try{layout ||= localStorage.getItem(narrow?'pelican-card-view-mobile':'pelican-card-view');}catch{}
  root.dataset.layout=['standard','compact','images'].includes(layout) ? layout : narrow ? 'compact' : 'standard';
  if(/^\/(?:(?:en|pt-BR|ru)\/)?(?:play|timeline|derivatives|specimens)\/(?:(?:\d{4}|unknown)\/)?(?:page\/\d+\/)?$/.test(location.pathname)){
    if(root.dataset.layout==='compact')root.classList.add('compact-view');
    if(root.dataset.layout==='images')root.classList.add('image-view');
  }
  let saved;
  try {
    if(supported(query))sessionStorage.setItem('pelican-preview-palette',query);
    saved=sessionStorage.getItem('pelican-preview-palette')||localStorage.getItem(key);
  } catch {}
  const paint = value => {
    root.dataset.theme = supported(value) ? value : 'paper';
    const dark = root.dataset.theme === 'gold';
    for (const button of document.querySelectorAll('[data-theme-toggle]')) {
      button.title = dark ? button.dataset.light : button.dataset.dark;
      button.setAttribute('aria-label',button.title);
    }
    for(const img of document.querySelectorAll('img[data-gold-src]')){
      const next=dark?img.dataset.goldSrc:img.dataset.paperSrc;
      if(next&&img.getAttribute('src')!==next)img.src=next;
    }
    window.dispatchEvent(new CustomEvent('pelican-theme',{detail:root.dataset.theme}));
  };
  paint(supported(query) ? query : saved);
  window.addEventListener('storage',event => { if(event.key===key)paint(event.newValue); });
  document.addEventListener('DOMContentLoaded', () => {
    paint(root.dataset.theme);
    document.querySelector('[data-theme-toggle]')?.addEventListener('click',() => {
      const value = root.dataset.theme === 'gold' ? 'paper' : 'gold';
      paint(value);
      try { sessionStorage.removeItem('pelican-preview-palette'); localStorage.setItem(key,value); } catch {}
      const url = new URL(location.href);
      if(url.searchParams.has('theme')){
        url.searchParams.delete('theme');
        history.replaceState(history.state,'',url);
      }
    });
    const button=document.querySelector('.site-head .nav-toggle');
    const head=document.querySelector('.site-head');
    const menu=document.querySelector('.language-menu');
    if(!button || !head)return;
    const setMenu=open=>{
      button.setAttribute('aria-expanded',String(open));
      head.classList.toggle('nav-open',open);
      if(open && menu)menu.open=false;
    };
    button.addEventListener('click',event=>{
      const open=button.getAttribute('aria-expanded')!=='true';
      setMenu(open);
      if(open&&event.detail===0)head.querySelector('.nav a')?.focus();
    });
    menu?.addEventListener('toggle',()=>{if(menu.open)setMenu(false);});
    document.addEventListener('pointerdown',event=>{
      if(!event.target.closest('.site-head .nav,.nav-toggle'))setMenu(false);
      if(menu&&!menu.contains(event.target))menu.open=false;
    });
    document.addEventListener('keydown',e=>{
      if(e.key!=='Escape')return;
      if(head.classList.contains('nav-open')){setMenu(false);button.focus();}
      if(menu?.open){menu.open=false;menu.querySelector('summary').focus();}
    });
    head.addEventListener('focusout',event=>{if(event.relatedTarget&&!head.contains(event.relatedTarget))setMenu(false);});
    matchMedia('(max-width:1050px)').addEventListener('change',()=>setMenu(false));
  }, {once:true});
})();
