"""Build an English-first, screenshot-led GitHub project site."""
import base64
import html
import json
import subprocess
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
OUT = ROOT / 'docs'
SITE = 'https://pelicanmap.aveniqa.com'
REPO = 'https://github.com/UncleK/pelicanmap'
PAGES = 'https://unclek.github.io/pelicanmap'
E = lambda value: html.escape(str(value), quote=True)


from site_identity import theme_button

PROJECT_LABELS=json.loads((ROOT/'site/i18n/project.json').read_text(encoding='utf8'))
EDITIONS={'en':('English','en','/'),'zh':('中文','zh-CN','/zh/'),'ru':('Русский','ru','/ru/'),'pt-BR':('Português','pt-BR','/pt-BR/')}


def project_identity():
    """Use the theme policy, type assets and tokens of the archive on Pages."""
    origin=ROOT/'site/assets'
    folder=OUT/'assets'
    css=(origin/'site.css').read_text(encoding='utf8')
    tokens=css[:css.index('::selection')].replace('/assets/','./')
    (folder/'identity.css').write_text(tokens,encoding='utf8')
    for mask in ('*.woff2','*-LICENSE.txt','theme.js'):
        for source in origin.glob(mask):
            (folder/source.name).write_bytes(source.read_bytes())


def build(language):
    en=language!='zh'
    def T(zh,english):
        if language=='zh':return zh
        if language=='en':return english
        return PROJECT_LABELS[english][0 if language=='ru' else 1]
    tag=EDITIONS[language][1]
    languages=''.join(f'<a href="..{suffix}" lang="{code}" hreflang="{code}"'+(' aria-current="true"' if language==key else '')+f'>{label}</a>' for key,(label,code,suffix) in EDITIONS.items())
    alternatives=''.join(f'<link rel="alternate" hreflang="{code}" href="{PAGES}{suffix}">' for _,code,suffix in EDITIONS.values())
    palette=theme_button(language)
    lang_button=f'<details class="languages"><summary title="{T("语言","Language")}" aria-label="{T("语言","Language")}">{tag} ▾</summary><div>{languages}</div></details>'
    catalog = json.loads((ROOT / ('site/catalog.en.json' if en else 'site/catalog.json')).read_text(encoding='utf8'))
    counts = catalog['counts']
    live = SITE + ('/'+language if en else '')
    canonical = PAGES + EDITIONS[language][2]
    title = T('鹈鹕骑车标本馆 · 大模型代码作品档案', 'Pelican Bicycle Archive · AI-generated pelicans riding bicycles')
    description = T('收集大模型代码生成的鹈鹕骑车作品，覆盖各时间段、静态图、动画、三维与交互。', 'Collecting documented LLM code-generated pelicans across dates, from SVG to animation, 3D and interactive works.')
    works = [item for item in catalog['items'] if item.get('caseVisible', True) and not item.get('referenceOnly', False)]
    years = sorted({item['date'][:4] for item in works if item.get('date')})
    sources = ['origin', 'zoo', 'wtf', 'community']
    values = dict(counts, sourceCategories=len({item['source'] for item in works}), years=len(years))
    labels = [T('独立作品','Works'), T('常规时间线 · 作品子集','Classic timeline works · a subset'), T('来源类别','Source categories'), T('覆盖年份','Years represented')]
    stats = ''.join(f'<div class="stat"><strong data-stat="{key}">{values[key]:,}</strong><span>{label}</span></div>' for key, label in zip(['cases','timeline','sourceCategories','years'], labels))
    source_names = {'origin':T('原点实验','Original experiment'), 'zoo':'Pelican Zoo', 'wtf':'pelicans.wtf', 'community':T('社区 · X、论坛与 GitHub','Community · X, forums &amp; GitHub')}
    def bars(keys, field):
        rows = []
        for key in keys:
            number = sum((item.get('date','')[:4] if field == 'year' else item.get('source')) == key for item in works)
            label = key if field == 'year' else source_names[key]
            rows.append(f'<li><a href="{live}/specimens/?{field}={key}&amp;view=images"><span>{label}</span><strong>{number:,}</strong><span class="bar-track" aria-hidden="true"><span style="width:{number/counts["cases"]*100 if counts["cases"] else 0:.3f}%"></span></span></a></li>')
        return '<ul class="stat-bars">'+''.join(rows)+'</ul>'
    statistics = f'''<section class="live-statistics" id="statistics" data-live-stats data-snapshot="{catalog['updated']}" aria-label="{T('馆藏统计','Collection statistics')}"><div class="stats-heading"><div><div class="eyebrow">{T('持续收录中','A GROWING COLLECTION')}</div><h2>{T('馆藏，正在生长。','The flock keeps growing.')}</h2></div><button class="button secondary" type="button" data-refresh-stats>{T('刷新数据 ↻','Refresh data ↻')}</button></div><div class="stats">{stats}</div><div class="live-charts"><section><h3>{T('按作品年份','Works by year')}</h3><div data-chart="years">{bars(years,'year')}</div></section><section><h3>{T('按资料来源','Works by source')}</h3><div data-chart="sources">{bars(sources,'source')}</div></section></div><p class="snapshot" data-stats-status role="status">{T('统计快照','Snapshot')} / {catalog['updated']}</p><p class="stats-note">{T('每 5 分钟同步在线目录。全部常规作品进入时间线，衍生单列，评分参考不计入。','Checks the live catalog every 5 minutes. All classic works enter the timeline; derivatives are separate subsets; benchmark references stay separate.')}</p></section>'''
    shots = [
        ('pelican-wall.webp',T('浏览所有作品','Browse all works'),T('正式馆藏纯图片视图：30 件真实输出','Thirty actual outputs in the collection’s image-only view'),'/specimens/?view=images',1200,1100),
        ('pelican-history-wall.webp', T('看看更早的回答。','The earlier answers.'), T('2025 年的 20 件真实输出截图','Twenty documented outputs from 2025'), '/specimens/?year=2025&view=images', 1200, 730),
        ('selected-works-en.webp', T('每张图，都有自己的故事。','Every image has a story.'), T('精选作品：模型、日期与出处','Selected works with models, dates and original sources'), '/', 1200, 1137),
    ]
    galleries = ''.join(f'<section class="shot-section"><div class="shot-heading"><h2>{heading}</h2><a class="text-link" href="{live+url}">{T("打开馆藏 ↗","Open the archive ↗")}</a></div><a class="screenshot" href="{live+url}"><img src="../assets/{name}" alt="{alt}" width="{width}" height="{height}" loading="lazy"></a></section>' for name, heading, alt, url, width, height in shots)
    result = f'''<!doctype html>
<html lang="{tag}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>{title}</title><meta name="description" content="{description}"><meta name="theme-color" content="#f6f2e9"><link rel="canonical" href="{canonical}">{alternatives}<link rel="alternate" hreflang="x-default" href="{PAGES}/"><meta property="og:type" content="website"><meta property="og:title" content="{title}"><meta property="og:description" content="{description}"><meta property="og:url" content="{canonical}"><meta property="og:image" content="{PAGES}/assets/social-preview{'-en' if en else ''}.png"><meta name="twitter:card" content="summary_large_image"><link rel="icon" href="../assets/logo.png"><script src="../assets/theme.js"></script><link rel="stylesheet" href="../assets/identity.css"><link rel="stylesheet" href="../assets/project.css"></head>
<body><a class="skip" href="#main">{T('跳到正文','Skip to content')}</a><header class="head"><div class="wrap head-inner"><a class="brand" href="../"><img src="../assets/logo.png" width="49" height="49" alt=""><span><strong>{T('鹈鹕骑车标本馆','Pelican Bicycle Archive')}</strong><small>{T('大模型代码作品档案','AI-GENERATED PELICANS ON BICYCLES')}</small></span></a><nav aria-label="{T('主导航','Main navigation')}"><a href="#gallery">{T('图片','Gallery')}</a><a href="#statistics">{T("统计","Live stats")}</a><a href="#developers">API / MCP</a><a href="{REPO}">GitHub ↗</a>{palette}{lang_button}</nav></div></header>
<main id="main" class="wrap"><section class="visual-hero"><div class="visual-title"><div><div class="eyebrow">{T('真实输出 · 原始出处','ACTUAL OUTPUTS. ORIGINAL SOURCES.')}</div><h1>{T('一个问题。<br><em>一大群鹈鹕。</em>','One prompt.<br><em>A whole flock.</em>')}</h1></div><div class="hero-side"><p>{description}</p><div class="actions"><a class="button" href="{live}/">{T('打开三维全览','Open the 3D overview')} ↗</a><a class="button secondary" href="{REPO}">GitHub →</a></div><code>Generate an SVG of a pelican riding a bicycle.</code></div></div><figure class="wall" id="gallery"><a href="{live}/"><img src="../assets/atlas-{language}.webp" data-paper-src="../assets/atlas-{language}.webp" data-gold-src="../assets/atlas-gold-{language}.webp" alt="{T('鹈鹕骑车互动馆藏','Interactive archive of pelicans riding bicycles')}" width="1440" height="900" fetchpriority="high"></a><figcaption><span>{T('拖动旋转，选择年份后可按季度查看。','Drag to orbit and select a year to explore quarters.')}</span><a href="{live}/specimens/?view=images">{T('纯图片视图 ↗','Images-only view ↗')}</a></figcaption></figure></section>{statistics}
{galleries}
<section class="code-section" id="developers"><div><div class="eyebrow">{T('数据与接口','DATA &amp; AGENTS')}</div><h2>{T('把资料读进程序。','Read the archive.')}</h2><div class="link-row"><a href="{live}/data/catalog.json">JSON</a><a href="{live}/data/catalog.csv">CSV</a><a href="{SITE}/openapi.json">OpenAPI</a><a href="{live}/llms.txt">{T('Agent 导读','Agent guide')}</a><a href="{SITE}/data/model-releases.json">{T('发布依据','Release evidence')}</a><a href="{live}/developers/">{T('接入文档','Docs')} ↗</a></div><p>{T('公开 API/MCP 只读。全部作品按作品记录日期最新在前；时间线按型号月份分组，同月优先显示最新作品；缺少发布依据时用最早来源作品月份暂定位置，估算不冒充发布事实，也不改作品日期。时间线为作品子集，真实视频帧不增加作品数，评分资料单列。','Public API/MCP is read-only. All works shows the latest artwork dates first; Timeline keeps model-month groups with latest-work priority within each month; missing release evidence uses the earliest source-work month as an explicit provisional position, not a launch fact or an artwork-date replacement. All classic works enter the timeline; derivatives are separate subsets; frames add no works, and Benchmarks stay separate.')}</p></div><pre><code>GET /api/v1/overview?lang={language}&amp;family=Gemini
GET /api/v1/specimens?q=Gemini&amp;lang={language}&amp;limit=3
GET /api/v1/timeline?family=Claude&amp;lang={language}

MCP  https://pelicanmap.aveniqa.com/mcp
     search_specimens · get_specimen · get_timeline · get_overview</code></pre></section></main>
<footer><div class="wrap"><div class="footer-top"><div class="footer-brand">{T('一只鸟，一辆车，一段 AI 小史。','One bird. One bicycle. A small history of AI.')}</div><div class="footer-links"><a href="{REPO}">GitHub</a><a href="{live}/about/">{T('收录方法','Method')}</a><a href="{live}/rights/">{T('来源与许可','Credits')}</a><a href="{REPO}/issues/new/choose">{T('补充案例','Submit a case')}</a></div></div><p class="rights">{T('截图来自正式馆藏；作品权利归原作者。来源模型标注未独立认证，精选不是排名。','Screenshots from the live archive. Artwork rights remain with the creators. Source-reported models are not independently authenticated; selections are not rankings.')}</p></div></footer><script type="module" src="../assets/live-stats.mjs"></script></body></html>'''
    dest = OUT / language / 'index.html'
    dest.parent.mkdir(parents=True, exist_ok=True)
    dest.write_text(result, encoding='utf8')


def cover():
    logo = ROOT / 'site/assets/logo-a.png'
    (OUT / 'assets').mkdir(parents=True, exist_ok=True)
    subprocess.run(['node','--input-type=module','-e',
        "import sharp from 'sharp'; await sharp('site/assets/logo-a.png').resize(224,224,{fit:'inside'}).png().toFile('docs/assets/logo.png'); "
        "for(const f of ['pelican-wall','pelican-history-wall','selected-works-en']) "
        "await sharp('docs/assets/'+f+'.png').webp({quality:88}).toFile('docs/assets/'+f+'.webp');"],cwd=ROOT,check=True)
    data=base64.b64encode((OUT/'assets/logo.png').read_bytes()).decode()
    svg = f'''<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" width="1200" height="630" viewBox="0 0 1200 630" role="img" aria-labelledby="title desc"><title id="title">鹈鹕骑车标本馆</title><desc id="desc">One bird. One bicycle. A small history of AI. A four-language archive of AI code-generated artworks.</desc><rect width="1200" height="630" fill="#f6f2e9"/><rect x="26" y="26" width="1148" height="578" fill="none" stroke="#d9d5c6"/><path d="M68 102H1132M68 534H1132" stroke="#d9d5c6"/><g fill="#a64f32" font-family="monospace" font-size="13" letter-spacing="2"><text x="68" y="75">THE PELICAN QUESTION</text><text x="913" y="75">AN AI FIELD GUIDE</text></g><text x="66" y="242" fill="#385647" font-family="Georgia,'Microsoft YaHei',serif" font-size="48" letter-spacing="-2">鹈鹕骑车标本馆</text><text x="70" y="327" fill="#282d25" font-family="Georgia,'Microsoft YaHei',serif" font-size="31">一只鸟，一辆车，一段 AI 小史。</text><text x="70" y="384" fill="#646957" font-family="Georgia,serif" font-size="22">One bird. One bicycle. A small history of AI.</text><g fill="#385647" font-family="monospace" font-size="13" letter-spacing="1"><text x="70" y="470">COLLECTION / TIMELINE / PROVENANCE / API + MCP</text></g><rect x="803" y="160" width="285" height="285" fill="#e9e4d6"/><rect x="793" y="150" width="285" height="285" fill="#fffcf5" stroke="#d9d5c6"/><image x="822" y="179" width="227" height="227" xlink:href="data:image/png;base64,{data}"/><text x="68" y="569" fill="#646957" font-family="monospace" font-size="13">A SMALL PROMPT. AN UNFOLDING STORY.</text><text x="856" y="569" fill="#385647" font-family="monospace" font-size="13">pelicanmap.aveniqa.com</text></svg>'''
    (OUT / 'assets/github-cover.svg').write_text(svg, encoding='utf8')
    english_svg = svg.replace('鹈鹕骑车标本馆', 'Pelican Bicycle Archive').replace('一只鸟，一辆车，一段 AI 小史。', 'One bird. One bicycle.').replace('One bird. One bicycle. A small history of AI.</text>', 'An archive of AI code-generated artworks.</text>')
    (OUT / 'assets/github-cover-en.svg').write_text(english_svg, encoding='utf8')
    # README and social cards use PNG files; regenerate them with their SVG sources.
    subprocess.run(['node', '--input-type=module', '-e',
        "import sharp from 'sharp'; for (const [src,dst] of "
        "[['github-cover.svg','social-preview.png'],['github-cover-en.svg','social-preview-en.png']]) "
        "await sharp('docs/assets/'+src).png().toFile('docs/assets/'+dst);"], cwd=ROOT, check=True)


def update_readme_statistics():
    """Generated snapshot plus live link; no manually maintained artwork totals."""
    import re
    from localization import statistics
    catalog=json.loads((ROOT/'site/catalog.json').read_text(encoding='utf8'))
    stats=statistics(catalog)
    for filename in ('README.md','README.en.md','README.zh-CN.md'):
        zh=filename.endswith('zh-CN.md')
        p=ROOT/filename;text=p.read_text(encoding='utf8')
        intro=f"馆藏快照（{stats['updated']}）：**{stats['works']:,}** 件作品 · **{stats['timeline']:,}** 件常规作品 · **{stats['derivatives']:,}** 件衍生作品。后两项是总数的分项。" if zh else f"Catalog snapshot ({stats['updated']}): **{stats['works']:,}** works · **{stats['timeline']:,}** classic works · **{stats['derivatives']:,}** derivative works. The latter two partition the total."
        link='[在线统计](https://pelicanmap.aveniqa.com/api/v1/stats)' if zh else '[Live statistics](https://pelicanmap.aveniqa.com/api/v1/stats)'
        intro+=' '+link+(' · 此区由 `npm run build:project` 自动生成。' if zh else ' · This block is generated by `npm run build:project`.')
        block='<!-- collection-stats:start -->\n'+intro+'\n\n<a href="https://pelicanmap.aveniqa.com/" lang="zh-CN">中文</a> · [English](https://pelicanmap.aveniqa.com/en/) · [Русский](https://pelicanmap.aveniqa.com/ru/) · [Português (Brasil)](https://pelicanmap.aveniqa.com/pt-BR/)\n<!-- collection-stats:end -->'
        if '<!-- collection-stats:start -->' in text:text=re.sub(r'<!-- collection-stats:start -->.*?<!-- collection-stats:end -->',lambda _:block,text,flags=re.S)
        else:text=text.replace('## ',block+'\n\n## ',1)
        p.write_text(text,encoding='utf8')

if __name__ == '__main__':
    cover()
    project_identity()
    for edition in EDITIONS:build(edition)
    update_readme_statistics()
    english = (OUT/'en/index.html').read_text(encoding='utf8').replace('../assets/', 'assets/').replace('href="../"', 'href="./"').replace('href="../','href="')
    (OUT / 'index.html').write_text(english, encoding='utf8')
    (OUT / 'robots.txt').write_text('User-agent: *\nAllow: /\nSitemap: '+PAGES+'/sitemap.xml\n', encoding='utf8')
    (OUT / 'sitemap.xml').write_text('<?xml version="1.0" encoding="UTF-8"?><urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">'+''.join('<url><loc>'+PAGES+suffix+'</loc></url>' for _,_,suffix in EDITIONS.values())+'</urlset>',encoding='utf8')
    print('Generated project pages in four editions.')
