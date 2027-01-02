"""Additional interface editions; archival text and original media stay intact."""
import copy
import hashlib
import html
import json
import re
from collections import Counter
from pathlib import Path
from xml.etree import ElementTree as ET
from bs4 import BeautifulSoup, NavigableString

ROOT=Path(__file__).resolve().parents[1]
BASE='https://pelicanmap.aveniqa.com'
LOCALES=json.loads((ROOT/'site/i18n/locales.json').read_text(encoding='utf8'))

def artwork_year_range(items):
    from case_policy import is_case
    years=sorted({x.get('date','')[:4] for x in items if is_case(x) and re.match(r'^\d{4}',x.get('date',''))})
    return years[0]+('—'+years[-1] if years[-1]!=years[0] else '') if years else ''

def write_runtime():
    """The browser dictionary is generated from the same reviewed locale registry."""
    browser_locales={lang:{key:value for key,value in locale.items() if key!='serverStrings'} for lang,locale in LOCALES.items()}
    data=json.dumps(browser_locales,ensure_ascii=False,separators=(',',':')).replace('<','\\u003c')
    runtime=r'''
(() => {
  const locales=__DATA__;
  const lang=document.documentElement.lang;
  const locale=locales[lang];
  const ru=lang==='ru';
  function text(value){
    if(!locale?.strings)return value;
    const key=value.trim(),mapped=locale.strings[key];
    if(mapped)return value.replace(key,mapped);
    let m;
    if((m=/^View all (\d+) works of this version$/.exec(key)))return ru?`Показать все работы этой версии (${m[1]})`:`Ver todas as ${m[1]} obras desta versão`;
    if((m=/^(\d+) works of this version$/.exec(key)))return ru?`Работы этой версии: ${m[1]}`:`${m[1]} obras desta versão`;
    if((m=/^(\d+) cases · (\d+) model versions · Page (\d+) \/ (\d+)$/.exec(key)))return ru?`${m[1]} работ · ${m[2]} версий моделей · Страница ${m[3]} / ${m[4]}`:`${m[1]} obras · ${m[2]} versões de modelos · Página ${m[3]} / ${m[4]}`;
    if((m=/^(\d+) (?:cases|matching samples) · Page (\d+) \/ (\d+)$/.exec(key)))return ru?`${m[1]} работ · Страница ${m[2]} / ${m[3]}`:`${m[1]} obras · Página ${m[2]} / ${m[3]}`;
    if((m=/^Page (\d+) \/ (\d+)$/.exec(key)))return ru?`Страница ${m[1]} / ${m[2]}`:`Página ${m[1]} / ${m[2]}`;
    if((m=/^Show (\d+) more works (of this version|from this group)$/.exec(key)))return ru?`Ещё ${m[1]} работ ${m[2].startsWith('of')?'этой версии':'этой группы'}`:`Mostrar mais ${m[1]} obras ${m[2].startsWith('of')?'desta versão':'deste grupo'}`;
    if((m=/^Current: (.*); switch to (.*) · (\d+) per page$/.exec(key)))return ru?`Сейчас: ${text(m[1])}; переключить: ${text(m[2])} · ${m[3]} на странице`:`Atual: ${text(m[1])}; mudar para ${text(m[2])} · ${m[3]} por página`;
    if((m=/^(\d+) entries$/.exec(key)))return ru?'Записей · '+m[1]:m[1]+' registros';
    if((m=/^(↑ |↓ |← )(.*)$/.exec(key)))return m[1]+text(m[2]);
    if((m=/^(.*) →$/.exec(key)))return text(m[1])+' →';
    return value;
  }
  globalThis.PelicanI18n={lang,text,locales};
  if(!locale?.strings)return;
  const translate=root=>{
    const walker=document.createTreeWalker(root,NodeFilter.SHOW_TEXT);
    const nodes=[];while(walker.nextNode())nodes.push(walker.currentNode);
    for(const node of nodes){
      if(node.parentElement?.closest('script,style,code,pre,[data-preserve-source],.note'))continue;
      const next=text(node.nodeValue);if(next!==node.nodeValue)node.nodeValue=next;
    }
    for(const element of root.querySelectorAll?.('[title],[aria-label],[placeholder]')||[]){
      for(const attr of ['title','aria-label','placeholder'])if(element.hasAttribute(attr)){const old=element.getAttribute(attr),next=text(old);if(old!==next)element.setAttribute(attr,next);}
    }
    for(const a of root.querySelectorAll?.('a[href^="/en/"]')||[])if(!a.hasAttribute('data-language'))a.setAttribute('href',locale.prefix+a.getAttribute('href').slice(3));
  };
  addEventListener('DOMContentLoaded',()=>{
    if(document.getElementById('atlas'))return;
    translate(document.body);
    let scheduled=false;
    new MutationObserver(()=>{if(!scheduled){scheduled=true;queueMicrotask(()=>{scheduled=false;translate(document.querySelector('main'));});}}).observe(document.querySelector('main'),{childList:true,subtree:true,characterData:true});
  },{once:true});
})();
'''.replace('__DATA__',data)
    target=ROOT/'site/assets/locale-data.js'
    if not target.exists() or target.read_text(encoding='utf8')!=runtime:target.write_text(runtime,encoding='utf8',newline='\n')

def translate(text,lang):
    strings=LOCALES[lang].get('strings',{})
    core=text.strip()
    server_strings=LOCALES[lang].get('serverStrings',{})
    if core in server_strings:return text.replace(core,server_strings[core])
    if core in strings:return text.replace(core,strings[core])
    # Prefixes on detail pages may contain a counter or an unmodified source value.
    for separator in (' #',': ',' (',' · '):
        if separator in core:
            label=core.partition(separator)[0]
            if label in server_strings:return text.replace(label,server_strings[label],1)
    ru=lang=='ru'
    if match:=re.fullmatch(r'(Original experiment|Community record|Pelican Zoo|pelicans\.wtf) · ([0-9-]+)',core):
        return text.replace(match[1],translate(match[1],lang),1)
    if match:=re.fullmatch(r'([\d-]+) · exact day unknown',core):
        return text.replace('exact day unknown',translate('exact day unknown',lang))
    if match:=re.fullmatch(r'(\d+) rows? · (\d+) images?',core):
        return text.replace(core,f'Записей {match[1]} · изображений {match[2]}' if ru else f'{match[1]} registros · {match[2]} imagens')
    if match:=re.fullmatch(r'(\d+) originals?',core):
        return text.replace(core,('Оригиналы · ' if ru else 'Originais · ')+match[1])
    if core.startswith('Pelican bicycle archive #'):
        return text.replace('Pelican bicycle archive',strings['Pelican Bicycle Archive'],1)
    if core.startswith('Tihu · Pelican SVG benchmark · '):
        return text.replace('Tihu · Pelican SVG benchmark', translate('Tihu · Pelican SVG benchmark', lang), 1)
    match = re.fullmatch(r'Explore (\d+) Tihu pelican SVG samples from ([\d-]+(?: / [\d-]+)*) by model and effort, excluded from the main collection and timeline\.', core)
    if match:
        return text.replace(core, (f'Образцы Tihu за {match[2]} ({match[1]}) по моделям и настройкам. Не входят в основную коллекцию и хронологию.' if ru else
            f'Explore {match[1]} amostras SVG de pelicanos do Tihu de {match[2]} por modelo e esforço, fora da coleção principal e da linha do tempo.'))
    match = re.fullmatch(r'OpenEnv pelican results for (.+) with (\d+) records and (\d+) viewable images\. Scores come from the upstream judge\.', core)
    if match:
        return text.replace(core, (f'Оценка рисунков пеликана в OpenEnv для {match[1]}. Записей {match[2]}, доступных изображений {match[3]}. Оценки взяты из источника.' if ru else
            f'Resultados de pelicanos do OpenEnv para {match[1]} com {match[2]} registros e {match[3]} imagens disponíveis. As notas vêm da fonte original.'))
    if core.startswith('LAST UPDATED / '):return text.replace('LAST UPDATED / ','ОБНОВЛЕНО / ' if ru else 'ATUALIZADO EM / ')
    if core.endswith(' →'):return text.replace(core,translate(core[:-2],lang)+' →')
    if core.startswith('← '):return text.replace(core,'← '+translate(core[2:],lang))
    if core.startswith('VOL. 01 / '):return text.replace('VOL. 01 / ','ВЫП. 01 / ' if ru else 'VOL. 01 / ')
    if match:=re.match(r'^(\d+) independent works; the (\d+) classic works on the timeline are a subset',core):
        return (f'В архиве {match[1]} самостоятельных работ. Из них {match[2]} входят в классическую хронологию. Включены работы, созданные с помощью кода, в том числе записи анимации. Прямая генерация видео по тексту исключена. Авторы и модели указаны по источникам без независимой проверки.' if ru else
                f'O acervo reúne {match[1]} obras independentes, das quais {match[2]} integram a linha do tempo clássica. Inclui obras geradas por código e gravações de animações feitas por código. Vídeos gerados diretamente de texto ficam de fora. Os modelos e créditos seguem as fontes, sem verificação independente.')
    patterns=[
      (r'^(\d+) entry points$',lambda m:f'Источников · {m[1]}' if ru else f'{m[1]} fontes'),
      (r'^(\d+) entries$',lambda m:f'Записей · {m[1]}' if ru else f'{m[1]} registros'),
      (r'^(\d+) runs? \((.*)\)$',lambda m:f'Запусков · {m[1]} ({m[2]})' if ru else f'{m[1]} '+('execução' if m[1]=='1' else 'execuções')+f' ({m[2]})'),
      (r'^(\d+) main-task \(\+ (\d+) prompt-coverage\)$',lambda m:f'{m[1]} основных (+ {m[2]} по запросам)' if ru else f'{m[1]} principais (+ {m[2]} de cobertura de prompts)'),
      (r'^([\d-]+) · (\d+) model labels · (\d+) main-task rows$',lambda m:f'{m[1]} · Моделей {m[2]} · Записей основного задания {m[3]}' if ru else f'{m[1]} · {m[2]} modelos · {m[3]} registros principais'),
      (r'^Current: (.+); switch to (.+) · (\d+) per page$',lambda m:f'Сейчас {translate(m[1],lang)} · Переключить на {translate(m[2],lang)} · {m[3]} на странице' if ru else f'Atual {translate(m[1],lang)} · Mudar para {translate(m[2],lang)} · {m[3]} por página'),
      (r'^(\d+) cases · Page (\d+) / (\d+)$',lambda m:f'{m[1]} работ · Страница {m[2]} / {m[3]}' if ru else f'{m[1]} obras · Página {m[2]} / {m[3]}'),
      (r'^(\d+) model labels · (\d+) effort groups · (\d+) samples$',lambda m:f'Моделей: {m[1]} · Групп настроек: {m[2]} · Образцов: {m[3]}' if ru else f'Modelos: {m[1]} · Grupos de esforço: {m[2]} · Amostras: {m[3]}'),
      (r'^(\d+) samples · excluded from case count$',lambda m:f'{m[1]} образцов · вне общего числа работ' if ru else f'{m[1]} amostras · fora do total de obras'),
      (r'^(\d+) samples$',lambda m:f'Образцов: {m[1]}' if ru else f'Amostras: {m[1]}'),
      (r'^([a-z]+) · Sample (\d+)/(\d+)$',lambda m:f'{m[1]} · Образец {m[2]}/{m[3]}' if ru else f'{m[1]} · Amostra {m[2]}/{m[3]}'),
      (r'^Page (\d+) / (\d+)$',lambda m:f'Страница {m[1]} / {m[2]}' if ru else f'Página {m[1]} / {m[2]}'),
      (r'^(.*) · Page (\d+)$',lambda m:translate(m[1],lang)+(f' · Страница {m[2]}' if ru else f' · Página {m[2]}'))]
    for pattern,render in patterns:
        match=re.fullmatch(pattern,core)
        if match:return text.replace(core,render(match))
    for prefix in ('↓ ','↑ '):
        if core.startswith(prefix):return text.replace(core,prefix+translate(core[len(prefix):],lang))
    return text

def locale_path(path,lang):
    return LOCALES[lang]['prefix']+path

def rewrite_url(value,lang):
    if value.startswith(BASE+'/en/'):
        return BASE+locale_path(value[len(BASE+'/en'):],lang)
    if value.startswith('/en/'):return locale_path(value[3:],lang)
    return value

def localized_catalog(english,lang):
    value=copy.deepcopy(english)
    value.update(language=lang,recordTextLanguage='en',translationScope='interface; archival descriptions retain their existing English translation or source language',translationNotice=LOCALES[lang]['notice'])
    value['benchmarkUrl']=locale_path('/tags/benchmark/',lang)
    for item in value['items']:
        for key in ('path','url','markdown'):
            if item.get(key):item[key]=rewrite_url(item[key],lang)
        for key in ('sourceLabel','formatLabel'):
            item[key]=translate(item.get(key,''),lang)
        if item.get('batch'):
            item['batch']['path']=rewrite_url(item['batch']['path'],lang)
    return value

def statistics(catalog):
    from case_policy import is_case
    works=[x for x in catalog['items'] if is_case(x)]
    years=Counter(x.get('date','')[:4] or 'unknown' for x in works)
    sources=Counter(x['source'] for x in works)
    counts=catalog['counts']
    assert len(works)==counts['cases']
    return {'version':catalog['version'],'collectionVersion':catalog.get('collectionVersion'), 'updated':catalog['updated'],
        'counts':counts,'works':counts['cases'],'timeline':counts['timeline'],
        'derivatives':sum('derivative' in x.get('topicTags',[]) for x in works),
        'years':[{'key':k,'total':v} for k,v in sorted(years.items())],
        'sources':[{'key':k,'total':v} for k,v in sorted(sources.items())]}

def language_links(path,lang):
    def anchor(key):
        item=LOCALES[key]
        current=' aria-current="true"' if key==lang else ''
        check='<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m5 12 4 4L19 6"/></svg>' if key==lang else ''
        return f'<a data-language href="{locale_path(path,key)}" hreflang="{item["tag"]}" lang="{item["tag"]}"{current}><span>{html.escape(item["name"])}</span>{check}</a>'
    label={'zh':'语言','en':'Languages','ru':'Языки','pt-BR':'Idiomas'}[lang]
    globe='<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="9"/><ellipse cx="12" cy="12" rx="4" ry="9"/><path d="M3 12h18"/></svg>'
    chevron='<svg class="language-chevron" width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m6 9 6 6 6-6"/></svg>'
    return f'<details class="language-menu"><summary aria-label="{label}" title="{label}">{globe}{chevron}</summary><div>'+''.join(anchor(key) for key in LOCALES)+'</div></details>'

def is_specimen_subpath(path):
    return path.startswith('/specimens/') and path != '/specimens/'

def alternates(path):
    en_url=BASE+locale_path(path,'en')
    if is_specimen_subpath(path):
        return (f'<link rel="alternate" hreflang="zh-CN" href="{BASE+path}">'
                f'<link rel="alternate" hreflang="en" href="{en_url}">'
                f'<link rel="alternate" hreflang="x-default" href="{en_url}">')
    return ''.join(f'<link rel="alternate" hreflang="{item["tag"]}" href="{BASE+locale_path(path,key)}">' for key,item in LOCALES.items())+f'<link rel="alternate" hreflang="x-default" href="{en_url}">'

def shared_head(text,path,lang,version):
    text=re.sub(r'<link\b[^>]*\bhreflang=[^>]+>','',text)
    text=text.replace('</head>',alternates(path)+'</head>')
    text=re.sub(r'<details class="language-menu">.*?</details>','',text,flags=re.S)
    text=re.sub(r'<a\b[^>]*\bdata-language(?:="[^"]*")?[^>]*>.*?</a>','',text,flags=re.S)
    import site_identity as identity
    text=re.sub(r'<button\b[^>]*data-theme-toggle[^>]*>.*?</button>','',text,flags=re.S)
    text=re.sub(r'<button\b[^>]*class="nav-toggle"[^>]*>.*?</button>','',text,flags=re.S)
    text=text.replace('<nav class="nav" aria-label=', '<nav class="nav" id="main-nav" aria-label=',1)
    text=re.sub(r'<nav\b(?=[^>]*class="nav")(?=[^>]*aria-label=)(?![^>]*id=)', '<nav id="main-nav"',text,count=1)
    menu=identity.nav_button(lang)+identity.theme_button(lang)+language_links(path,lang)
    text=text.replace('</nav>','</nav>'+menu,1)
    if '/assets/locale-data.js?' not in text:
        # HTML serialization can reorder src/defer attributes in added editions.
        text=re.sub(r'(<script\b(?=[^>]*\bsrc="/assets/site\.js)[^>]*>)',lambda m:f'<script src="/assets/locale-data.js?v={version}" defer></script>'+m[0],text,count=1)
    else:
        text=re.sub(r'/assets/locale-data\.js\?v=[a-f0-9]{12}',f'/assets/locale-data.js?v={version}',text)
    return identity.reading_page(text,path,lang)

def work_unit(lang,n):
    if lang=='pt-BR':return 'obra' if n==1 else 'obras'
    if n%100 in (11,12,13,14):return 'работ'
    return 'работа' if n%10==1 else 'работы' if n%10 in (2,3,4) else 'работ'


def edition_overview(lang,counts):
    def number(n):
        return f"{int(n):,}".replace(',', '\u00a0' if lang=='ru' else '.')
    total=number(counts['cases'])
    timeline=number(counts['timeline'])
    refs=number(counts['referenceRecords'])
    if lang=='ru':
        return (f'В интерактивном архиве PelicanMap — {total} {work_unit(lang,counts["cases"])}. Все они созданы с помощью кода. '
                f'В хронологию классического задания включено {timeline} из них. '
                'Каждая работа сохраняет ссылку на источник. Модели указаны по данным авторов без независимой проверки. '
                f'Тестовые примеры хранятся отдельно ({refs}) и в число работ не входят.')
    return (f'O acervo interativo PelicanMap reúne {total} obras geradas por código. '
            f'Desse total, {timeline} aparecem na linha do tempo do desafio clássico. '
            'Cada obra preserva sua fonte. Os modelos são informados pelos autores, sem autenticação independente. '
            f'Outras {refs} amostras de benchmarks estão em uma seção de referência e ficam fora desse total.')


def atlas_meta(lang,counts):
    num=f"{counts['cases']:,}".replace(',', '\u00a0' if lang=='ru' else '.')
    if lang=='ru':
        return ('Пеликаны на велосипедах в 3D',f'В PelicanMap — {num} {work_unit(lang,counts["cases"])}. Выбирайте семейство модели, формат и год. Сравнивайте контуры и открывайте оригиналы с указанием источника.')
    return ('Pelicanos de bicicleta em 3D',f'Explore {num} obras no PelicanMap por família de modelos, formato e ano. Compare contornos e consulte os originais e suas fontes.')


def localize_overview(soup,lang,counts):
    """Use the same measured counts for readers, search previews and linked data."""
    title,description=atlas_meta(lang,counts)
    summary=edition_overview(lang,counts)
    brand=LOCALES[lang]['strings']['Pelican Bicycle Archive']
    soup.title.string=title+' · '+brand+' (PelicanMap)'
    for tag in soup.select('meta[name=description],meta[property="og:description"],meta[name="twitter:description"]'):
        tag['content']=description
    for tag in soup.select('meta[property="og:title"],meta[name="twitter:title"]'):
        tag['content']=title
    soup.select_one('#overview [data-geo-summary="archive-overview"] > p').string=summary
    # Keep the unformatted counter machine-readable. The text is a unit label.
    unit=work_unit(lang,counts['cases'])
    box=soup.select_one('#overview .edition-count')
    number=box.select_one('[data-total-records]').extract()
    box.clear()
    box.append(number)
    box.append(' '+unit)
    for cell in soup.select('#overview .edition-years span, #overview .geo-table td'):
        if cell.string and re.fullmatch(r'\d{1,3}(?:,\d{3})+',cell.string):
            cell.string=cell.string.replace(',', '\u00a0' if lang=='ru' else '.')
    for tag in soup.select('script[type="application/ld+json"]'):
        value=json.loads(tag.string)
        kind=value.get('@type')
        if kind=='CollectionPage':
            value.update(name=title,description=description)
        elif kind=='Dataset':
            name='Каталог PelicanMap' if lang=='ru' else 'Catálogo do PelicanMap'
            value.update(name=name,description=summary)
        else:
            continue
        tag.string=json.dumps(value,ensure_ascii=False).replace('<','\\u003c')


def edition_guide(lang,counts):
    """The HTTP guide shares its explanations with the localized developer page."""
    home=f'{BASE}/{lang}/'
    locale=LOCALES[lang]
    if lang=='ru':
        scopes=(f'Всего работ {counts["cases"]}. В том числе {counts["timeline"]} на классическую тему '
                f'и {counts["derivatives"]} на производные темы. Повторно их не суммируйте.')
        evidence=('Поля referenceOnly и caseVisible отделяют справочные записи от работ. '
                  'Дата работы и подтверждённая дата выпуска модели modelTimeline.releaseDate различаются. '
                  'Оценочное положение на шкале времени не доказывает дату выпуска. '
                  'При поступлении новой работы необходимы свидетельства генерации кодом codeGenerationEvidence.')
    else:
        scopes=(f'O acervo tem {counts["cases"]} obras. Desse total, {counts["timeline"]} seguem a proposta clássica '
                f'e {counts["derivatives"]} são derivadas. Cada obra entra uma vez na contagem.')
        evidence=('Os campos referenceOnly e caseVisible separam referências de obras. '
                  'A data da obra difere da data comprovada de lançamento do modelo em modelTimeline.releaseDate. '
                  'Uma posição estimada na linha do tempo não comprova o lançamento. '
                  'Novas obras exigem evidência de geração por código em codeGenerationEvidence.')
    return '\n\n'.join(['# '+locale['strings']['Pelican Bicycle Archive']+' (PelicanMap)',home,
        scopes,locale['notice'],*locale['editorial']['developers']['paragraphs'],evidence,
        '\n'.join((home+'about/',home+'developers/',home+'data/catalog.json',home+'data/catalog.csv',
                   f'GET {BASE}/api/v1/overview?lang={lang}',BASE+'/openapi.json',BASE+'/mcp',
                   BASE+'/.well-known/agent-card.json',BASE+'/data/model-releases.json'))])+'\n'


def localized_html(text,path,lang,version,counts=None):
    from seo_geo import clean_meta_description
    soup=BeautifulSoup(text,'html.parser')
    from site_identity import nav,INTRO,HEADINGS,CODES,NOSCRIPT
    if path == '/about/' and (film := soup.select_one('.home-film')):
        from editorial_content import home_film
        film.replace_with(BeautifulSoup(home_film(lang), 'html.parser'))
    soup.html['lang']=LOCALES[lang]['tag']
    editorial=LOCALES[lang].get('editorial',{}).get(path.strip('/'))
    if editorial:
        content='<div class="page-top"><h1>'+html.escape(editorial['title'])+'</h1></div><article class="prose">'+''.join('<p>'+html.escape(p)+'</p>' for p in editorial['paragraphs'])+'</article>'
        counts=counts or {}
        if path=='/about/':
            labels={'ru':['Все работы','Обычная хронология','Производные работы'],'pt-BR':['Todas as obras','Linha do tempo regular','Obras derivadas']}[lang]
            content+='<div class="stats-strip">'+''.join(f'<div><strong data-stat="{key}">{counts[key]}</strong><span>{label}</span></div>' for key,label in zip(('cases','timeline','derivatives'),labels))+'</div>'
        content+='<p>'+''.join(f'<a href="/{lang}/{target}">{label}</a> · ' for target,label in [('specimens/',LOCALES[lang]['strings']['All works']),('derivatives/',LOCALES[lang]['strings']['Derivative works']),('data/catalog.json','JSON'),('data/catalog.csv','CSV'),('llms.txt','Agent'),('developers/', 'HTTP / MCP')])+'<a href="https://github.com/UncleK/pelicanmap/issues">GitHub Issues ↗</a></p>'
        if path=='/developers/':
            content+=('<pre>GET /api/v1/stats\nGET /api/v1/overview?lang='+lang+'&amp;family=GPT&amp;limit=10'
                      '\nGET /api/v1/specimens?lang='+lang+'&amp;limit=10\nGET /api/v1/timeline?lang='+lang+
                      '\nMCP https://pelicanmap.aveniqa.com/mcp</pre>')
        if path=='/about/':
            old_intro=soup.select_one('[data-about-intro]')
            if old_intro:
                content=str(old_intro)+'<section id="methods">'+content.replace('<h1>','<h2>').replace('</h1>','</h2>')+'</section>'
        soup.select_one('main').clear()
        soup.select_one('main').append(BeautifulSoup(content,'html.parser'))
        soup.title.string=editorial['title']+' · Pelican Bicycle Archive'
        ed_desc=clean_meta_description(editorial['paragraphs'][0],170,lang)
        for tag in soup.select('meta[name=description],meta[property="og:description"],meta[name="twitter:description"]'):tag['content']=ed_desc
        for tag in soup.select('meta[property="og:title"],meta[name="twitter:title"]'):tag['content']=editorial['title']
    if is_specimen_subpath(path):
        robots=soup.select_one('meta[name=robots]')
        if robots is not None:robots['content']='noindex,follow'
    for tag in soup.select('link[hreflang], a[data-language], .language-menu'):tag.decompose()
    for tag in soup.find_all(True):
        for key in ('href','data-base'):
            if tag.get(key):tag[key]=rewrite_url(tag[key],lang)
        for key in ('title','aria-label','placeholder','alt','data-label'):
            if tag.get(key):tag[key]=translate(tag[key],lang)
        if tag.name=='meta' and tag.get('content'):
            if tag.get('property')=='og:locale':tag['content']='ru_RU' if lang=='ru' else 'pt_BR'
            elif tag.get('property')=='og:url':tag['content']=BASE+locale_path(path,lang)
            elif tag.get('property')=='og:site_name':tag['content']=LOCALES[lang]['strings']['Pelican Bicycle Archive']+' (PelicanMap)'
            else:tag['content']=translate(tag['content'],lang)
        if tag.name=='script' and tag.get('type')=='application/ld+json':
            data=json.loads(tag.string)
            schema_type=data.get('@type')
            if editorial and schema_type in ('CollectionPage','AboutPage'):data.update(name=editorial['title'],description=editorial['paragraphs'][0])
            def localized(value,key=''):
                # JSON-LD vocabulary, archive IDs, formats and immutable export links are data.
                if key in ('@type','@context','identifier','encodingFormat','distribution','sameAs','license'):
                    return value
                if isinstance(value,dict):return {k:localized(v,k) for k,v in value.items()}
                if isinstance(value,list):
                    return value if key=='inLanguage' else [localized(v,key) for v in value]
                if not isinstance(value,str):return value
                if key=='inLanguage':return LOCALES[lang]['tag']
                if key in ('name','description','headline','abstract','alternateName'):
                    return translate(value,lang)
                if key in ('url','@id','item','mainEntityOfPage'):return rewrite_url(value,lang)
                return value
            tag.string=json.dumps(localized(data),ensure_ascii=False).replace('<','\\u003c')
    for node in list(soup.find_all(string=True)):
        if node.parent.name in ('script','style','code','pre') or not str(node).strip():continue
        # Source descriptions, prompts, proper model names and historical quotations are archival text.
        if (node.find_parent(attrs={'data-preserve-source':True}) or
                node.find_parent(class_=['model-name','timeline-model','note','prompt-text']) or
                (node.parent.name=='p' and node.find_parent(class_='detail-notes'))):continue
        value=translate(str(node),lang)
        if value!=str(node):node.replace_with(value)
    title = soup.title.get_text().removesuffix(' · PelicanMap').split(' · Pelican Bicycle Archive')[0]
    soup.title.string=translate(title,lang)+' · '+LOCALES[lang]['strings']['Pelican Bicycle Archive']+' (PelicanMap)'
    notice=soup.new_tag('p',attrs={'class':'locale-notice','data-translation-scope':'interface'})
    notice.string=LOCALES[lang]['notice']
    if path=='/' and soup.select_one('#overview'):
        localize_overview(soup,lang,counts)
        if fallback:=soup.select_one('#atlas noscript'):fallback.string=NOSCRIPT[CODES.index(lang)]
        title=soup.select_one('#overview h1')
        title.string=HEADINGS[CODES.index(lang)]
        soup.select_one('.read-atlas').string=INTRO[CODES.index(lang)]
        soup.select_one('#overview').append(notice)
    elif path=='/about/' and soup.select_one('#methods'):
        soup.select_one('#methods').insert(0,notice)
    else:
        soup.select_one('main').insert(0,notice)
    menu=soup.select_one('.site-head nav.nav')
    if menu:
        selected=menu.select_one('[aria-current="page"]')
        active=selected['href'].removeprefix('/'+lang) if selected else ''
        menu.clear()
        menu.append(BeautifulSoup(nav(active,lang),'html.parser'))
    # Mark untranslated source prose for assistive reading; never invent a translated prompt.
    for tag in soup.select('.card-body .note, blockquote, pre, .prompt-text'):
        tag['lang']='en'
    return shared_head(str(soup),path,lang,version)


def _render_edition(job):
    """Workers compute text only. Cache updates and file writes stay in the parent."""
    dest, text, path, lang, version, counts = job
    result = localized_html(text, path, lang, version, counts)
    body = BeautifulSoup(result, 'html.parser').select_one('main')
    if path=='/':
        from site_identity import overview_markdown
        return dest,result,overview_markdown(body,lang)
    markdown = ('# ' + LOCALES[lang]['strings']['Pelican Bicycle Archive'] + '\n\n'
                + body.get_text('\n', strip=True) + '\n\n' + BASE + locale_path(path, lang) + '\n')
    return dest, result, markdown


def _render_editions(jobs, workers):
    from collections import deque
    from concurrent.futures import ProcessPoolExecutor
    from itertools import islice
    jobs = iter(jobs)
    first = list(islice(jobs, 16))
    if workers <= 1 or len(first) < 16:
        yield from map(_render_edition, first)
        yield from map(_render_edition, jobs)
        return
    with ProcessPoolExecutor(max_workers=workers) as pool:
        queue = deque(pool.submit(_render_edition, job) for job in first)
        for job in jobs:
            yield queue.popleft().result()
            queue.append(pool.submit(_render_edition, job))
        for future in queue:
            yield future.result()


def _edition_jobs(output, cache, code, version, counts, sources):
    from incremental_site import write_text
    for source in sources:
        relative = source.relative_to(output/'en').as_posix()
        path = '/' + relative.removesuffix('index.html')
        text = source.read_text(encoding='utf8')
        # The next incremental build reads the English page with its language
        # menu already installed. Key both runs on those final source bytes.
        final_english = shared_head(text, path, 'en', version)
        for lang in ('zh', 'en'):
            target = output/(LOCALES[lang]['prefix'].strip('/')+'/'+relative).lstrip('/')
            if target.is_file():
                write_text(target, final_english if target == source else
                           shared_head(target.read_text(encoding='utf8'), path, lang, version))
        dependency = [code, version, hashlib.sha256(final_english.encode()).hexdigest()]
        if path in ('/','/about/'):
            dependency.append(counts)
        for lang in ('ru', 'pt-BR'):
            dest = output/lang/relative
            if cache and cache.page(locale_path(path, lang), dependency, [dest, dest.with_suffix('.md')])[0]:
                continue
            yield dest, text, path, lang, version, counts


def build(output,cache=None):
    from editorial_content import csv_text
    from incremental_site import write_text
    from asset_versions import asset_version
    from case_policy import in_timeline
    from experiment_batches import group_records
    from seo_geo import render_rss_feed
    output=Path(output);version=asset_version(ROOT/'site/assets',output/'assets')
    english=json.loads((output/'en/data/catalog.json').read_text(encoding='utf8'))
    write=lambda p,s:write_text(output/p,s)
    stats=statistics(english)
    write('data/stats.json',json.dumps(stats,ensure_ascii=False,separators=(',',':')))
    code=hashlib.sha256(Path(__file__).read_bytes()+(ROOT/'tools/seo_geo.py').read_bytes()+(ROOT/'site/i18n/locales.json').read_bytes()).hexdigest()
    import os
    counts = {**english['counts'], 'derivatives': stats['derivatives']}
    workers = min(8, max(1, int(os.environ.get('PELICAN_LOCALE_WORKERS', '1'))))
    sources = sorted((output/'en').rglob('*.html'))
    jobs = _edition_jobs(output, cache, code, version, counts, sources)
    for dest, result, markdown in _render_editions(jobs, workers):
        write_text(dest, result)
        write_text(dest.with_suffix('.md'), markdown)
    for lang in ('ru','pt-BR'):
        value=localized_catalog(english,lang)
        write(f'{lang}/data/catalog.json',json.dumps(value,ensure_ascii=False,separators=(',',':')))
        write(f'{lang}/data/catalog.csv',csv_text(value['items']))
        write(f'{lang}/llms.txt',edition_guide(lang,counts))
        timeline_items=[x for x in value['items'] if in_timeline(x)]
        feed_items=group_records(sorted(timeline_items,key=lambda x:x['date'],reverse=True))[:30]
        feed_title=LOCALES[lang]['strings']['Pelican Bicycle Archive']+' (PelicanMap)'
        feed_desc=LOCALES[lang]['editorial']['about']['paragraphs'][0]
        write(f'{lang}/feed.xml',render_rss_feed(feed_items,updated=english['updated'],title=feed_title,description=feed_desc,site_link=f'{BASE}/{lang}/',feed_link=f'{BASE}/{lang}/feed.xml',lang_tag=LOCALES[lang]['tag']))
    import subprocess
    subprocess.run(['node', str(ROOT/'tools/build_browse_indexes.mjs'), str(output)], check=True)
    # Split monolithic sitemap into a lean sitemapindex (core + en-specimens + zh-specimens).
    ns={'s':'http://www.sitemaps.org/schemas/sitemap/0.9','x':'http://www.w3.org/1999/xhtml'}
    root_el=ET.fromstring((output/'sitemap.xml').read_text(encoding='utf8'))
    zh_dates,en_dates={},{}
    def collect_urlset(el):
        for row in el.findall('s:url',ns):
            loc=row.find('s:loc',ns).text
            date_el=row.find('s:lastmod',ns)
            lastmod=date_el.text if date_el is not None else english['updated']
            if loc.startswith(BASE+'/en/'):
                en_dates[loc.removeprefix(BASE+'/en')]=lastmod
            elif loc.startswith(BASE+'/ru/') or loc.startswith(BASE+'/pt-BR/'):
                continue
            else:
                zh_dates[loc.removeprefix(BASE)]=lastmod
    if root_el.tag.endswith('sitemapindex'):
        for sm in root_el.findall('s:sitemap',ns):
            sm_path=sm.find('s:loc',ns).text.removeprefix(BASE).lstrip('/')
            if (output/sm_path).is_file():
                collect_urlset(ET.fromstring((output/sm_path).read_text(encoding='utf8')))
    else:
        collect_urlset(root_el)
    all_paths=sorted(set(zh_dates)|set(en_dates))
    core_paths=[p for p in all_paths if not is_specimen_subpath(p)]
    specimen_paths=[p for p in all_paths if is_specimen_subpath(p)]

    core_rows=[]
    for path in core_paths:
        en_url=BASE+locale_path(path,'en')
        links=''.join(f'<xhtml:link rel="alternate" hreflang="{item["tag"]}" href="{BASE+locale_path(path,key)}"/>' for key,item in LOCALES.items())+f'<xhtml:link rel="alternate" hreflang="x-default" href="{en_url}"/>'
        for lang in LOCALES:
            lastmod=(en_dates.get(path) if lang!='zh' else zh_dates.get(path)) or zh_dates.get(path) or en_dates.get(path) or english['updated']
            core_rows.append(f'<url><loc>{BASE+locale_path(path,lang)}</loc><lastmod>{lastmod}</lastmod>{links}</url>')

    en_spec_rows,zh_spec_rows=[],[]
    for path in specimen_paths:
        en_url=BASE+locale_path(path,'en')
        zh_url=BASE+path
        en_mod=en_dates.get(path) or zh_dates.get(path) or english['updated']
        zh_mod=zh_dates.get(path) or en_dates.get(path) or english['updated']
        en_links=f'<xhtml:link rel="alternate" hreflang="en" href="{en_url}"/><xhtml:link rel="alternate" hreflang="zh-CN" href="{zh_url}"/><xhtml:link rel="alternate" hreflang="x-default" href="{en_url}"/>'
        zh_links=f'<xhtml:link rel="alternate" hreflang="zh-CN" href="{zh_url}"/><xhtml:link rel="alternate" hreflang="en" href="{en_url}"/><xhtml:link rel="alternate" hreflang="x-default" href="{en_url}"/>'
        en_spec_rows.append(f'<url><loc>{en_url}</loc><lastmod>{en_mod}</lastmod>{en_links}</url>')
        zh_spec_rows.append(f'<url><loc>{zh_url}</loc><lastmod>{zh_mod}</lastmod>{zh_links}</url>')

    urlset_open='<?xml version="1.0" encoding="UTF-8"?><urlset xmlns="'+ns['s']+'" xmlns:xhtml="'+ns['x']+'">'
    write('sitemaps/core.xml',urlset_open+''.join(core_rows)+'</urlset>')
    write('sitemaps/en-specimens.xml',urlset_open+''.join(en_spec_rows)+'</urlset>')
    write('sitemaps/zh-specimens.xml',urlset_open+''.join(zh_spec_rows)+'</urlset>')
    core_mod=max((en_dates.get(p) or zh_dates.get(p) or english['updated'] for p in core_paths),default=english['updated'])
    en_spec_mod=max((en_dates.get(p) or english['updated'] for p in specimen_paths),default=english['updated'])
    zh_spec_mod=max((zh_dates.get(p) or english['updated'] for p in specimen_paths),default=english['updated'])
    index_xml=(
        '<?xml version="1.0" encoding="UTF-8"?>'
        f'<sitemapindex xmlns="{ns["s"]}">'
        f'<sitemap><loc>{BASE}/sitemaps/core.xml</loc><lastmod>{core_mod}</lastmod></sitemap>'
        f'<sitemap><loc>{BASE}/sitemaps/en-specimens.xml</loc><lastmod>{en_spec_mod}</lastmod></sitemap>'
        f'<sitemap><loc>{BASE}/sitemaps/zh-specimens.xml</loc><lastmod>{zh_spec_mod}</lastmod></sitemap>'
        '</sitemapindex>'
    )
    write('sitemap.xml',index_xml)
    print(json.dumps({'additionalLocales':['ru','pt-BR'],'sourcePages':len(sources),'sitemapUrls':{'core':len(core_rows),'enSpecimens':len(en_spec_rows),'zhSpecimens':len(zh_spec_rows),'total':len(core_rows)+len(en_spec_rows)+len(zh_spec_rows)},'stats':{k:stats[k] for k in ('works','timeline','derivatives')}}))
