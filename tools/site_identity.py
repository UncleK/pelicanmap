"""Shared navigation, archive entry points and the crawler-readable part of the atlas."""
import html
import json
from pathlib import Path
from functools import lru_cache
from asset_versions import atlas_version

ROOT=Path(__file__).resolve().parents[1]
CODES=('zh','en','ru','pt-BR')
PAGES=(
    ('/', '全览','Overview','Обзор','Visão geral'),
    ('/timeline/','时间线','Timeline','Хронология','Linha do tempo'),
    ('/specimens/','全部作品','Collection','Коллекция','Acervo'),
    ('/derivatives/','衍生作品','Variations','Вариации','Variações'),
    ('/play/','可玩演示','Play','Играть','Jogar'),
    ('/tags/benchmark/','Benchmark','Benchmarks','Тесты','Benchmarks'),
    ('/sources/','资料与来源','Sources','Источники','Fontes'),
    ('/about/','关于','About','О проекте','Sobre'),
)
THEMES=(
    ('切换为黑金配色','Use black and gold','Тёмная тема с золотом','Usar preto e dourado'),
    ('切换为纸色配色','Use paper colors','Светлая бумажная тема','Usar papel claro')
)
NOSCRIPT=('三维全览需要 JavaScript。下方可直接进入时间线、全部作品和收录说明。','The 3D overview requires JavaScript. The timeline, collection and methods are linked below.','Для просмотра в 3D нужен JavaScript. Ниже доступны хронология, коллекция и описание архива.','A visão geral 3D requer JavaScript. A linha do tempo, o acervo e a metodologia estão disponíveis abaixo.')
HEADINGS=('鹈鹕骑车作品全览','Pelican Bicycle Archive','Пеликаны на велосипедах','Pelicanos de bicicleta')
INTRO=(
    '拖动旋转，点击作品查看原图和出处。正视和侧视按记录年份排列，点年份进入季度，俯视合并时间层。暂停漫游后可悬停预览。数量反映收录情况。',
    'Drag to orbit and open a work for its source. Front and side show record years. Choose a year for quarters. Top combines time layers. Pause the tour to preview work on hover. Counts describe the archive.',
    'Перетаскивайте для вращения. Откройте работу, чтобы увидеть источник. Спереди и сбоку видны годы, внутри года — кварталы. Вид сверху совмещает периоды. Приостановите движение для просмотра под курсором.',
    'Arraste para girar e abra a obra para consultar a fonte. As vistas frontal e lateral mostram os anos de registro. Escolha um ano para ver os trimestres. A vista superior reúne os períodos. Pause o passeio para ver prévias.'
)
def link(path,lang):
    return ('' if lang=='zh' else '/'+lang)+path


def nav(path,lang):
    i=CODES.index(lang)+1
    return ''.join(f'<a href="{link(row[0],lang)}"'+(' aria-current="page"' if path==row[0] else '')+
                   f'>{row[i]}</a>' for row in PAGES)


def nav_button(lang):
    title=('站点导航','Site menu','Меню сайта','Menu do site')[CODES.index(lang)]
    return (f'<button class="nav-toggle" type="button" aria-controls="main-nav" aria-expanded="false" title="{title}" aria-label="{title}">'
            '<svg aria-hidden="true" width="21" height="21" viewBox="0 0 24 24" stroke="currentColor" stroke-width="1.7" stroke-linecap="round">'
            '<path d="M3 6h18M3 12h18M3 18h18"/></svg></button>')


def theme_button(lang):
    i=CODES.index(lang)
    dark,light=[row[i] for row in THEMES]
    return (f'<button type="button" class="palette" data-theme-toggle data-dark="{dark}" data-light="{light}" '
            f'title="{dark}" aria-label="{dark}"><svg aria-hidden="true" width="20" height="20" viewBox="0 0 24 24" '
            'fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round">'
            '<path class="moon" d="M20.7 13.1A8.96 8.96 0 1 1 10.9 3.3a7 7 0 0 0 9.8 9.8Z"/>'
            '<g class="sun"><circle cx="12" cy="12" r="4"/><path d="M12 2v2m0 16v2M2 12h2m16 0h2M5 5l1.5 1.5m11 11L19 19M5 19l1.5-1.5m11-11L19 5"/></g>'
            '</svg></button>')


@lru_cache(maxsize=1)
def atlas_html():
    return (ROOT/'site/cube/template.html').read_text(encoding='utf8')


def assets(path,version):
    pre=f'<meta name="color-scheme" content="light dark"><script src="/assets/theme.js?v={version}"></script>'
    if path!='/':return pre
    # The homepage UI, contact sheet and data index have independent cache keys.
    version=atlas_version(ROOT/'site/assets')
    info=json.loads((ROOT/'deploy-build/atlas-build.json').read_bytes())
    return (pre+f'<link rel="preload" as="fetch" crossorigin="anonymous" fetchpriority="high" href="/data/atlas/{info["quick"]}">'
            f'<link rel="preload" as="image" fetchpriority="high" href="/data/atlas/{info["first"]}">'
            f'<link rel="stylesheet" href="/assets/atlas.css?v={version}">'
            f'<script defer src="/assets/atlas.js?v={version}"></script>')


def home(counts,items,lang,geo):
    i=CODES.index(lang)
    info=json.loads((ROOT/'deploy-build/atlas-build.json').read_bytes())
    if info['works']!=counts['cases']:raise ValueError('Stale atlas')
    # Include the UI digest in the cached page dependency as well as the head.
    view=atlas_html().replace('@@UI@@',atlas_version(ROOT/'site/assets')).replace('@@INDEX@@',info['version']).replace('@@WORKS@@',str(counts['cases'])).replace('@@NOSCRIPT@@',NOSCRIPT[i])
    view=view.replace('@@QUICK@@',info['quick'])
    href=link('/',lang)
    totals=['件馆藏','works','работ','obras']
    title=HEADINGS[i]
    years=''.join(f'<a href="{href}#view=front&amp;year={y}"><strong>{y}</strong> <span>{n:,}</span></a>'
                  for y,n in sorted(info['byYear'].items()))
    modes=[('timeline','时间线','Timeline','Хронология','Linha do tempo'),
           ('specimens','全部作品','Collection','Коллекция','Acervo'),
           ('about','关于','About','О проекте','Sobre')]
    links=''.join(f'<a href="{href}{row[0]}/">{row[i+1]} <span aria-hidden="true">↗</span></a>' for row in modes)
    return (view+f'<section id="overview" class="wrap overview-prose"><div class="overview-lead">'
            f'<div><div class="eyebrow">PELICANMAP</div><h1>{title}</h1>'
            f'<p class="read-atlas">{INTRO[i]}</p><div class="atlas-links">{links}</div></div>'
            f'<div><div class="edition-count"><strong data-total-records data-total-cases data-stat="cases">{counts["cases"]}</strong> {totals[i]}</div><div class="edition-years">{years}</div></div></div>{geo}</section>')


def overview_markdown(soup,lang):
    """Expose the same numbers, editions, source links and slices without a canvas."""
    from editorial_content import BASE
    from urllib.parse import urljoin
    body=soup.select_one('#overview')
    title=body.select_one('h1').get_text(strip=True)
    parts=['# '+title+' · PelicanMap',body.select_one('.read-atlas').get_text(' ',strip=True)]
    for block in body.select('[data-geo-summary]'):
        parts.append('## '+block.select_one('h2').get_text(' ',strip=True))
        parts.extend(p.get_text(' ',strip=True) for p in block.find_all('p',recursive=False))
        if table:=block.select_one('table'):
            rows=[[cell.get_text(' ',strip=True).replace('|',r'\|') for cell in row.select('th,td')]
                  for row in table.select('tr')]
            rows.insert(1,['---']*len(rows[0]))
            parts.append('\n'.join('| '+' | '.join(row)+' |' for row in rows))
    if notice:=body.select_one('[data-translation-scope]'):
        parts.append(notice.get_text(' ',strip=True))
    heading={'zh':'浏览与数据','en':'Browse and download','ru':'Просмотр и данные','pt-BR':'Navegação e dados'}
    parts.append('## '+heading[lang])
    links=[]
    for a in body.select('.atlas-links a[href],.edition-years a[href]'):
        name=a.get_text(' ',strip=True).removesuffix(' ↗')
        links.append((name,urljoin(BASE,a['href'])))
    home=BASE+link('/',lang)
    links.extend([('PelicanMap',home),('JSON',home+'data/catalog.json'),('CSV',home+'data/catalog.csv'),
                  ('HTTP / MCP',home+'developers/'),('llms.txt',home+'llms.txt'),
                  ('get_overview',BASE+'/api/v1/overview?lang='+lang)])
    parts.append('\n'.join(f'- [{label}]({url})' for label,url in links))
    return '\n\n'.join(parts)+'\n'


def about(story,methods):
    methods=methods.replace('<h1>','<h2>',1).replace('</h1>','</h2>',1)
    return ('<div data-about-intro>'+story.replace('href="/about/"','href="#methods"').replace('href="/en/about/"','href="#methods"')+
            '</div><section id="methods">'+methods+'</section>')


# Render the two reading pages after their language-specific prose has been assembled.
# Keep the historical text, figures, tables and permalinks available without JavaScript.
READING={
    'methods':('收录与统计','Methods & counts','Методика и статистика','Métodos e contagem'),
    'sources':('查阅资料与来源','Explore sources','К источникам','Consultar fontes'),
    'about':('关于与收录方法','About & methods','О проекте и методике','Sobre o acervo e os métodos'),
    'scope':('收录范围与计数规则','What counts as a work','Что считается работой','O que conta como obra'),
    'tables':('历年作品、模型与评测统计','Years, models & benchmarks','Годы, модели и тесты','Anos, modelos e avaliações'),
    'data':('下载数据与接入 MCP','Download data & use MCP','Загрузка данных и MCP','Baixar dados e usar o MCP'),
    'log':('历史维护记录','Archive change log','История изменений','Histórico de alterações'),
    'origin':('题目的由来与原文','The original prompt and its author','История задания и автор','A origem do pedido e seu autor'),
    'repos':('仓库与演示','Repositories & demos','Репозитории и демо','Repositórios e demos'),
    'writing':('Simon 的相关文章','Writing by Simon Willison','Статьи Саймона Уиллисона','Artigos de Simon Willison')
}


def reading_page(text,path,lang):
    if path not in ('/about/','/sources/'):
        return text
    import hashlib
    import re
    from bs4 import BeautifulSoup
    version=hashlib.sha256((ROOT/'site/assets/reading.css').read_bytes()).hexdigest()[:12]
    text=re.sub(r'<link\b[^>]*href="/assets/reading\.css[^"]*"[^>]*>', '',text)
    pre,sep,rest=text.partition('<main ')
    start,opening,rest=rest.partition('>')
    body,closing,end=rest.partition('</main>')
    if not (sep and opening and closing):
        return text
    doc=BeautifulSoup(body,'html.parser')
    i=CODES.index(lang)
    label=lambda key:READING[key][i]
    def box(tag,cls):
        return doc.new_tag(tag,attrs={'class':cls})
    def jump(key,target):
        a=box('a','reading-jump')
        a['href']=link(target,lang)
        a.string=label(key)+' ↗'
        return a
    def fold(key,children):
        section=box('details','reading-fold')
        section['name']='archive-reading'
        section['id']='read-'+key
        title=doc.new_tag('summary')
        title.string=label(key)
        section.append(title)
        panel=box('div','reading-panel')
        panel['role']='region'
        panel['aria-label']=label(key)
        panel['tabindex']='0'
        for item in children:
            panel.append(item.extract())
        section.append(panel)
        return section
    if path=='/about/' and (guide:=doc.select_one('#methods')):
        if not guide.select_one('.reading-fold'):
            head=guide.select_one('.page-top')
            lead=guide.select_one('article.prose')
            if not head or not lead:
                raise ValueError('Missing archive methods')
            head.clear()
            title=doc.new_tag('h2')
            title.string=label('methods')
            head.append(title)
            head.append(jump('sources','/sources/'))
            tables=guide.select('section[data-geo-summary]')
            archive=guide.select('article.prose')[-1]
            if archive is not lead:
                # The opening paragraph describes intake. All dated notes follow it.
                first=archive.find_all(recursive=False)
                for node in first[:2]:
                    lead.append(node.extract())
            guide.append(fold('scope',[lead]))
            if tables:
                guide.append(fold('tables',[x for x in tables if x.get('data-geo-summary')!='mcp-access']))
                guide.append(fold('data',[x for x in tables if x.get('data-geo-summary')=='mcp-access']))
            else:
                # The Russian and Portuguese editions have their own short method notes.
                data=[node for node in guide.find_all(['div','p'],recursive=False)
                      if node is not head and 'locale-notice' not in node.get('class',[])]
                guide.append(fold('data',data))
            if archive is not lead:
                guide.append(fold('log',[archive]))
            if notice:=guide.select_one('.locale-notice'):
                guide.append(notice.extract())
        # Unmodified introduction remains reusable as a translation source.
    elif path=='/sources/' and (repos:=doc.select_one('.repo-collage')):
        if not doc.select_one('.reading-directory'):
            heading=doc.select_one('.source-heading')
            license_note=doc.select_one('.source-license')
            story=doc.select_one('.simon-section')
            intro=story.select_one('.simon-intro')
            directory=box('div','reading-directory')
            heading.insert_before(directory)
            left=box('section','reading-repos')
            directory.append(left)
            for node in (heading,license_note,repos):
                left.append(node.extract())
            directory.append(story.extract())
            directory.insert_after(fold('origin',[intro]))
        # English pages can already carry the directory on an incremental build.
        header=doc.select_one('.page-top')
        if prior:=header.select_one('.reading-jump'):
            prior.decompose()
        header.append(jump('about','/about/#methods'))
        repos['role']='region'
        repos['aria-label']=label('repos')
        repos['tabindex']='0'
        repos['id']='repositories'
        doc.select_one('.reading-repos h2').string=label('repos')
        doc.select_one('.source-index')['id']='articles'
        articles=doc.select_one('.source-index .source-heading h3, .source-index .source-heading h2')
        articles.name='h2'
        articles.string=label('writing')
        doc.select_one('#read-origin summary').string=label('origin')
        doc.select_one('#read-origin .reading-panel')['aria-label']=label('origin')
        doc.select_one('[data-source-count]')['aria-live']='polite'
        if notice:=doc.select_one('.locale-notice'):
            doc.append(notice.extract())
    else:
        return text
    pre=pre.replace('</head>',f'<link rel="stylesheet" href="/assets/reading.css?v={version}"></head>')
    return pre+sep+start+opening+str(doc)+closing+end
