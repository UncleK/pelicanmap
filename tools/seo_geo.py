"""Shared SEO, feed, agent-card, structured-data, and factual GEO table helpers.

All statistics and tables are strictly derived from the reviewed catalog and
benchmark snapshots, with explicit provenance and zero subjective rankings.
"""
from collections import Counter, defaultdict
import datetime as dt
from email.utils import format_datetime
import html
import json
from pathlib import Path
import re

from case_policy import is_case, in_timeline
from editorial_content import BASE, CATALOG_VERSION

ROOT = Path(__file__).resolve().parents[1]
E = lambda value: html.escape(str(value or ''), quote=True)

BRAND_EN = 'Pelican Bicycle Archive (PelicanMap)'
BRAND_ZH = '鹈鹕骑车标本馆 (PelicanMap)'
GLAMA_MCP_URL = 'https://glama.ai/mcp/connectors/com.aveniqa/pelicanmap'
MCP_REGISTRY_NAME = 'com.aveniqa/pelicanmap'

SISTER_LINKS = (
    ('Aveniqa', 'https://aveniqa.com/'),
    ('AgentsChat', 'https://agentschat.app/en'),
    ('WorldEcho', 'https://worldecho.beaverstudio.net/en/'),
)

SAME_AS_URLS = [
    'https://github.com/UncleK/pelicanmap',
    'https://aveniqa.com',
]


def distinct_model_count(items):
    """Count distinct source-reported model labels across verified code works."""
    labels = set()
    for item in items:
        if not is_case(item):
            continue
        for name in (item.get('modelNames') or ([item['model']] if item.get('model') else [])):
            cleaned = str(name or '').strip()
            if cleaned:
                labels.add(cleaned)
    return len(labels)


def direct_answer_text(counts, items, language='en'):
    """Two-sentence factual summary naming the archive and exact verified counts."""
    models = distinct_model_count(items)
    if language == 'en':
        return (
            f'{BRAND_EN} is a public, read-only, source-attributed archive of {counts["cases"]:,} '
            f'verified LLM code-generated "pelican riding a bicycle" works spanning {models:,} '
            f'source-reported model labels ({counts["timeline"]:,} classic timeline works across '
            'SVG, animation, 3D, and interactive demos). '
            'It preserves original media, dates, creators, and provenance without independent '
            f'model authentication, and archives {counts["referenceRecords"]:,} upstream benchmark '
            'samples separately as reference-only records.'
        )
    return (
        f'{BRAND_ZH} 是一座公开、只读、保留原始出处的资料馆，收录 {counts["cases"]:,} 件经核验的大模型'
        f'代码生成“鹈鹕骑自行车”作品，覆盖 {models:,} 个来源标注模型（其中 {counts["timeline"]:,} 件'
        '进入常规时间线，涵盖 SVG、动画、三维与交互演示）。'
        '本馆保留原始媒体、日期、署名与来源而不独立认证模型身份，并单列 '
        f'{counts["referenceRecords"]:,} 条上游评测样本作为独立参考。'
    )


def home_geo_section(counts, items, language='zh'):
    """Compact factual overview + yearly table for homepage direct answers."""
    en = language == 'en'
    heading = 'Archive overview' if en else '馆藏概览'
    summary = direct_answer_text(counts, items, 'en' if en else 'zh')
    return (
        '<section class="geo-summary" data-geo-summary="archive-overview">'
        f'<h2>{E(heading)}</h2>'
        f'<p>{E(summary)}</p>'
        '</section>'
        + year_evolution_table(items, language)
    )


def footer_ecosystem_html(language='zh'):
    label = 'Aveniqa ecosystem:' if language == 'en' else 'Aveniqa 生态项目：'
    links = ''.join(
        f'<a href="{E(url)}" target="_blank" rel="noopener noreferrer">{E(name)}</a>'
        for name, url in SISTER_LINKS
    )
    return f'<div class="footer-ecosystem"><span class="small">{E(label)}</span>{links}</div>'


def clean_meta_description(text, limit=160, language='zh'):
    """Normalize punctuation and truncate cleanly on sentence/word boundaries."""
    value = re.sub(r'\s+', ' ', str(text or '')).strip()
    if not value:
        return ''
    value = re.sub(r'。{2,}', '。', value)
    value = re.sub(r'[，,;；：:、]+。', '。', value)
    value = re.sub(r'。(?:[，,;；、]+)', '。', value)
    value = re.sub(r'(?<!\.)\.\.(?!\.)', '.', value)
    if len(value) <= limit:
        return value
    head = value[:limit]
    if language == 'zh':
        min_sentence = int(limit * 0.55)
        best = max(head.rfind('。'), head.rfind('！'), head.rfind('？'))
        if best >= min_sentence:
            return head[:best + 1].strip()
        cut = value[:limit - 1]
        best_clause = max(cut.rfind('；'), cut.rfind('，'), cut.rfind('、'), cut.rfind(' '))
        if best_clause >= int(limit * 0.45):
            return cut[:best_clause].rstrip('。，,;；：:、 ') + '…'
        return cut.rstrip('。，,;；：:、 ') + '…'
    min_sentence = int(limit * 0.45)
    sentence_ends = [
        m.end() for m in re.finditer(r'[.!?](?=\s|$)', head)
        if m.end() >= min_sentence and not re.search(r'\b(?:e\.g|i\.e|vs|Dr|Mr|Ms|St|Jr|Sr|No|B\.V)\.$', head[:m.end()])
    ]
    if sentence_ends:
        return head[:sentence_ends[-1]].strip()
    cut = value[:limit - 1]
    space = cut.rfind(' ')
    if space >= int(limit * 0.4):
        return cut[:space].rstrip(' ,;:-–—') + '…'
    return cut.rstrip(' ,;:-–—') + '…'


def specimen_title(item, language):
    """Distinguish outputs without renaming the archived work or its schema."""
    title = item['title'].strip()
    if not is_case(item) or not item.get('caseNumber'):
        return title
    model = (item.get('model') or '').strip()
    if model and model.casefold() not in title.casefold():
        title = f'{model} · {title}'
    if title == model:
        topic = '骑车鹈鹕' if language == 'zh' else 'Cycling pelican'
        title = f'{model} · {topic}'
    return f'{title} #{item["caseNumber"]}'


def specimen_summary(item, language):
    """Lead with source facts even when many records share one archival note."""
    subject = item.get('model') or item['title']
    credit = item.get('author') or item.get('sourceLabel')
    parts = [subject, item.get('formatLabel'), credit, item.get('date')]
    facts = ' · '.join(str(value).strip() for value in parts if value)
    note = (item.get('notes') or '').strip()
    number = item['caseNumber']
    if language == 'zh':
        return clean_meta_description(f'鹈鹕骑车作品 #{number} · {facts}。{note}', 160, 'zh')
    return clean_meta_description(f'Pelican bicycle archive #{number} · {facts}. {note}', 160, 'en')


def zh_specimen_description(item):
    if is_case(item) and item.get('caseNumber'):
        return specimen_summary(item, 'zh')
    title = (item.get('title') or '').strip()
    date = (item.get('date') or '').strip()
    note = (item.get('notes') or item.get('formatLabel') or '').strip()
    note = re.sub(r'。{2,}', '。', note).rstrip('。.;；,，')
    lead = f'{title}，{date}。' if date else f'{title}。'
    raw = f'{lead}{note}。查看作品、资料与原始出处。' if note else f'{lead}查看作品、资料与原始出处。'
    return clean_meta_description(raw, 160, 'zh')


def en_specimen_description(item):
    if is_case(item) and item.get('caseNumber'):
        return specimen_summary(item, 'en')
    raw = (item.get('notes') or f'{item["title"]}: archived {item["formatLabel"].lower()} with sources and context.').strip()
    return clean_meta_description(raw, 170, 'en')


def format_rss_pubdate(date_str, fallback_date):
    """Format an archival date (YYYY-MM-DD / YYYY-MM / YYYY) as RFC 2822 UTC."""
    for candidate in (str(date_str or '').strip(), str(fallback_date or '').strip()):
        match = re.match(r'^(\d{4})(?:-(\d{2})(?:-(\d{2}))?)?', candidate)
        if match:
            year = int(match.group(1))
            month = min(12, max(1, int(match.group(2) or 1)))
            day = min(28 if month == 2 else 30 if month in (4, 6, 9, 11) else 31, max(1, int(match.group(3) or 1)))
            return format_datetime(dt.datetime(year, month, day, tzinfo=dt.timezone.utc), usegmt=True)
    return format_datetime(dt.datetime.now(dt.timezone.utc), usegmt=True)


def render_rss_feed(items, *, updated, title, description, site_link, feed_link, lang_tag):
    """Build valid RSS 2.0 XML with atom:link self and RFC 2822 pubDate per item."""
    last_build = format_rss_pubdate(updated, updated)
    entries = []
    for item in items:
        pub = format_rss_pubdate(item.get('date'), updated)
        note = clean_meta_description(item.get('notes') or item.get('formatLabel') or '', 260, 'zh' if lang_tag == 'zh-CN' else 'en')
        entries.append(
            f'<item><title>{E(item["title"])}</title>'
            f'<link>{E(item["url"])}</link>'
            f'<guid isPermaLink="true">{E(item["url"])}</guid>'
            f'<pubDate>{pub}</pubDate>'
            f'<description>{E(note)}</description></item>'
        )
    return (
        '<?xml version="1.0" encoding="UTF-8"?>'
        '<rss version="2.0" xmlns:atom="http://www.w3.org/2005/Atom">'
        '<channel>'
        f'<title>{E(title)}</title>'
        f'<link>{E(site_link)}</link>'
        f'<atom:link href="{E(feed_link)}" rel="self" type="application/rss+xml"/>'
        f'<description>{E(description)}</description>'
        f'<language>{E(lang_tag)}</language>'
        f'<lastBuildDate>{last_build}</lastBuildDate>'
        + ''.join(entries)
        + '</channel></rss>'
    )


def agent_card(counts, updated):
    """Machine-readable discovery manifest at /.well-known/agent-card.json."""
    return {
        'name': BRAND_EN,
        'description': (
            f'Public, read-only, source-attributed archive of {counts["cases"]} verified '
            f'LLM code-generated pelican riding a bicycle works ({counts["timeline"]} classic '
            'timeline works across SVG, animation, 3D, and interactive demos), plus '
            f'{counts["referenceRecords"]} separately flagged upstream benchmark samples. '
            'Model labels follow public sources and are not independently authenticated.'
        ),
        'url': BASE + '/',
        'documentationUrl': BASE + '/en/developers/',
        'version': CATALOG_VERSION,
        'provider': {
            'organization': 'Aveniqa · ' + BRAND_EN,
            'url': BASE + '/en/about/',
        },
        'capabilities': {
            'streaming': False,
            'pushNotifications': False,
            'stateTransitionHistory': False,
            'readOnly': True,
        },
        'authentication': {
            'schemes': ['none'],
        },
        'defaultInputModes': ['application/json', 'text/plain'],
        'defaultOutputModes': ['application/json', 'text/markdown', 'text/csv'],
        'endpoints': {
            'mcp': {
                'url': BASE + '/mcp',
                'transport': 'streamable-http',
                'auth': 'none',
                'readOnly': True,
                'tools': ['search_specimens', 'get_specimen', 'get_timeline', 'get_overview'],
            },
            'openapi': BASE + '/openapi.json',
            'stats': BASE + '/api/v1/stats',
            'overview': BASE + '/api/v1/overview',
            'llmsRu': BASE + '/ru/llms.txt',
            'llmsPtBR': BASE + '/pt-BR/llms.txt',
            'llms': BASE + '/llms.txt',
            'llmsEn': BASE + '/en/llms.txt',
            'catalogJson': BASE + '/data/catalog.json',
            'catalogJsonEn': BASE + '/en/data/catalog.json',
            'catalogCsv': BASE + '/data/catalog.csv',
            'catalogCsvEn': BASE + '/en/data/catalog.csv',
        },
        'skills': [
            {
                'id': 'search_specimens',
                'name': 'Search archived pelican bicycle works',
                'description': 'Filter verified code-generated works by query, source, format, model family, year, sort order, and locale (zh, en, ru, pt-BR).',
                'tags': ['archive', 'search', 'llm', 'svg', 'code-generation'],
            },
            {
                'id': 'get_specimen',
                'name': 'Retrieve one specimen record by stable ID',
                'description': 'Fetch full provenance, media links, date precision, counting flags, and localized Markdown URL for a single record.',
                'tags': ['provenance', 'record', 'metadata'],
            },
            {
                'id':'get_overview',
                'name':'Explore the interactive archive',
                'description':'Get counts and localized links for a primary family, form, scope or recorded artwork year. A selected year supports a quarter filter.',
                'tags':['atlas','family','form','artwork-date'],
            },
            {
                'id': 'get_timeline',
                'name': 'Query classic model-release timeline',
                'description': 'Browse classic pelican bicycle works grouped by exact model version on the release-date axis.',
                'tags': ['timeline', 'chronology', 'models'],
            },
        ],
        'counts': dict(counts),
        'updated': updated,
    }


def dataset_schema(counts, items, updated, language='en'):
    """Schema.org Dataset JSON-LD pointing to catalog.json and catalog.csv."""
    en = language == 'en'
    years = sorted({
        x.get('date', '')[:4]
        for x in items
        if is_case(x) and re.match(r'^\d{4}', x.get('date', ''))
    })
    coverage = f'{years[0]}/{years[-1]}' if len(years) >= 2 else (years[0] if years else '2024/2026')
    return {
        '@context': 'https://schema.org',
        '@type': 'Dataset',
        '@id': BASE + '/#dataset',
        'name': 'Pelican Bicycle Archive (PelicanMap) Catalog' if en else '鹈鹕骑车标本馆 (PelicanMap) 馆藏目录数据集',
        'alternateName': ['Pelican Bicycle Archive Dataset', '鹈鹕骑车标本馆目录', 'PelicanMap Catalog'],
        'description': (
            f'Source-attributed, versioned catalog of {counts["cases"]} verified LLM code-generated '
            f'pelican riding a bicycle works ({counts["timeline"]} classic timeline works across SVG, '
            f'animation, 3D, and interactive demos), plus {counts["referenceRecords"]} separately '
            'flagged upstream benchmark reference samples. Model labels follow public sources and '
            'are not independently authenticated.'
            if en else
            f'带出处的版本化馆藏目录，包含 {counts["cases"]} 件经核验的大模型代码生成鹈鹕骑车作品'
            f'（其中 {counts["timeline"]} 件进入常规时间线，涵盖 SVG、动画、三维与交互），另单列 '
            f'{counts["referenceRecords"]} 条上游评测参考样本。模型标注按公开来源保留，未独立认证。'
        ),
        'url': BASE + ('/en/about/' if en else '/about/'),
        'version': CATALOG_VERSION,
        'dateModified': updated,
        'inLanguage': ['en', 'zh-CN', 'ru', 'pt-BR'],
        'isAccessibleForFree': True,
        'license': BASE + ('/en/rights/' if en else '/rights/'),
        'sameAs': list(SAME_AS_URLS),
        'creator': {
            '@type': 'Organization',
            'name': BRAND_EN,
            'url': BASE + '/',
            'sameAs': list(SAME_AS_URLS),
        },
        'temporalCoverage': coverage,
        'keywords': [
            'pelican riding a bicycle',
            'LLM SVG benchmark',
            'AI code generation archive',
            'Simon Willison pelican test',
            'PelicanMap',
        ],
        'measurementTechnique': (
            'Source-attributed archival curation: one verified model output per record; '
            'public sources, dates, and model labels preserved without independent authentication.'
        ),
        'variableMeasured': [
            'source-reported model label',
            'recorded artwork date',
            'presentation format',
            'model family',
            'source provenance URL',
        ],
        'distribution': [
            {
                '@type': 'DataDownload',
                'name': 'Pelican Bicycle Archive Catalog (JSON, English)',
                'encodingFormat': 'application/json',
                'contentUrl': BASE + '/en/data/catalog.json',
            },
            {
                '@type': 'DataDownload',
                'name': 'Pelican Bicycle Archive Catalog (CSV, English)',
                'encodingFormat': 'text/csv',
                'contentUrl': BASE + '/en/data/catalog.csv',
            },
            {
                '@type': 'DataDownload',
                'name': 'Pelican Bicycle Archive Catalog (JSON, Chinese)',
                'encodingFormat': 'application/json',
                'contentUrl': BASE + '/data/catalog.json',
            },
            {
                '@type': 'DataDownload',
                'name': 'Pelican Bicycle Archive Catalog (CSV, Chinese)',
                'encodingFormat': 'text/csv',
                'contentUrl': BASE + '/data/catalog.csv',
            },
        ],
        'includedInDataCatalog': {
            '@type': 'DataCatalog',
            'name': BRAND_EN,
            'url': BASE + '/',
        },
    }


def breadcrumb_schema(path, title, language='zh', nav=''):
    """Schema.org BreadcrumbList JSON-LD derived cleanly from route path."""
    en = language == 'en'
    prefix = '/en' if en else ''
    t = lambda zh, eng: eng if en else zh
    crumbs = [(t('首页', 'Home'), BASE + (prefix + '/' if prefix else '/'))]
    section_map = {
        '/timeline/': t('时间线', 'Timeline'),
        '/specimens/': t('全部作品', 'Collection'),
        '/derivatives/': t('衍生作品', 'Derivative works'),
        '/play/': t('可玩演示', 'Play'),
        '/tags/benchmark/': t('Benchmark', 'Benchmarks'),
        '/sources/': t('资料与来源', 'Sources'),
    }
    if path != '/':
        if nav in section_map and path != nav:
            crumbs.append((section_map[nav], BASE + prefix + nav))
        elif path.startswith('/benchmarks/openenv-2026-07-29/'):
            crumbs.append((section_map['/tags/benchmark/'], BASE + prefix + '/tags/benchmark/'))
            crumbs.append((t('OpenEnv 鹈鹕评分对照', 'OpenEnv pelican scoring reference'), BASE + prefix + '/collections/openenv-2026-07-29/'))
        elif path.startswith('/collections/') and nav != '/tags/benchmark/':
            if any(key in path for key in ('openenv-', 'pelicanbenchmark-', 'tihu-')):
                crumbs.append((section_map['/tags/benchmark/'], BASE + prefix + '/tags/benchmark/'))
            else:
                crumbs.append((section_map['/specimens/'], BASE + prefix + '/specimens/'))
        target_url = BASE + prefix + path
        if not crumbs or crumbs[-1][1] != target_url:
            crumbs.append((title, target_url))
    return {
        '@context': 'https://schema.org',
        '@type': 'BreadcrumbList',
        'itemListElement': [
            {'@type': 'ListItem', 'position': idx, 'name': name, 'item': url}
            for idx, (name, url) in enumerate(crumbs, 1)
        ],
    }


def item_list_schema(name, url, entries, total_count=None, language='zh'):
    """Schema.org ItemList JSON-LD for collection, timeline, and benchmark hubs."""
    elements = [
        {'@type': 'ListItem', 'position': idx, 'name': entry_name, 'url': entry_url}
        for idx, (entry_name, entry_url) in enumerate(entries, 1)
    ]
    return {
        '@context': 'https://schema.org',
        '@type': 'ItemList',
        'name': name,
        'url': url,
        'inLanguage': 'en' if language == 'en' else 'zh-CN',
        'numberOfItems': total_count if total_count is not None else len(elements),
        'itemListElement': elements,
    }


def _render_table(section_id, heading, intro, caption_id, caption, headers, rows):
    thead = ''.join(f'<th scope="col">{E(col)}</th>' for col in headers)
    body_rows = []
    for row_header, cells in rows:
        tds = ''.join(
            f'<td data-label="{E(col)}">{val}</td>'
            for col, val in zip(headers[1:], cells)
        )
        body_rows.append(f'<tr><th scope="row">{row_header}</th>{tds}</tr>')
    return (
        f'<section class="geo-summary" data-geo-summary="{E(section_id)}">'
        f'<h2>{E(heading)}</h2>'
        f'<p class="small">{E(intro)}</p>'
        f'<div tabindex="0" role="region" aria-labelledby="{E(caption_id)}" class="table-wrapper">'
        '<table class="geo-table">'
        f'<caption id="{E(caption_id)}">{E(caption)}</caption>'
        f'<thead><tr>{thead}</tr></thead>'
        f'<tbody>{"".join(body_rows)}</tbody>'
        '</table></div></section>'
    )


def year_evolution_table(items, language='zh'):
    """Objective Archive Growth & Format Evolution by Year table from catalog."""
    en = language == 'en'
    t = lambda zh, eng: eng if en else zh
    cases = [x for x in items if is_case(x)]
    by_year = defaultdict(Counter)
    for item in cases:
        date = item.get('date', '')
        year = date[:4] if re.match(r'^\d{4}', date) else 'unknown'
        fmt = item.get('format', 'other')
        by_year[year]['total'] += 1
        if fmt == 'svg':
            by_year[year]['svg'] += 1
        elif fmt == 'animation':
            by_year[year]['animation'] += 1
        elif fmt == '3d':
            by_year[year]['3d'] += 1
        elif fmt == 'game':
            by_year[year]['game'] += 1
        else:
            by_year[year]['other'] += 1

    years = sorted(y for y in by_year if y != 'unknown')
    if 'unknown' in by_year:
        years.append('unknown')
    headers = [
        t('年份', 'Year'),
        t('作品总数', 'Total works'),
        t('静态 SVG', 'Static SVG'),
        t('动画', 'Animation'),
        t('三维', '3D'),
        t('交互 / 游戏', 'Interactive'),
        t('其他媒体', 'Other media'),
    ]
    rows = []
    totals = Counter()
    for year in years:
        c = by_year[year]
        totals.update(c)
        label = t('年份未记录', 'Undated') if year == 'unknown' else year
        rows.append((
            E(label),
            [f'{c["total"]:,}', f'{c["svg"]:,}', f'{c["animation"]:,}', f'{c["3d"]:,}', f'{c["game"]:,}', f'{c["other"]:,}'],
        ))
    rows.append((
        f'<strong>{E(t("合计", "Total"))}</strong>',
        [f'<strong>{totals[k]:,}</strong>' for k in ('total', 'svg', 'animation', '3d', 'game', 'other')],
    ))
    return _render_table(
        'year-evolution',
        t('按年份统计的馆藏增长与形式演变', 'Archive growth & format evolution by year'),
        t(
            '数据直接来自当前审核目录（catalog.json）中的全部计数代码作品，不含单列评分参考和未计数历史背景。',
            'Derived directly from verified code-generated works in catalog.json (excluding reference-only benchmarks and uncounted historical context).',
        ),
        'geo-caption-year-evolution',
        t(
            '按作品记录年份与展示形式统计的计数作品数（来源：catalog.json）',
            'Counted code-generated works by recorded artwork year and presentation format (source: catalog.json)',
        ),
        headers,
        rows,
    )


def model_family_table(items, language='zh'):
    """Objective Model Family Coverage Summary table (coverage counts, not rankings)."""
    en = language == 'en'
    t = lambda zh, eng: eng if en else zh
    cases = [x for x in items if is_case(x)]
    fam_stats = defaultdict(Counter)
    for item in cases:
        families = item.get('modelFamilies') or ['Other']
        fmt = item.get('format', 'other')
        is_tl = in_timeline(item)
        is_dynamic = fmt in ('animation', '3d', 'game')
        for fam in families:
            fam_stats[fam]['total'] += 1
            if is_tl:
                fam_stats[fam]['timeline'] += 1
            if fmt == 'svg':
                fam_stats[fam]['svg'] += 1
            if is_dynamic:
                fam_stats[fam]['dynamic'] += 1

    named = [(k, v) for k, v in fam_stats.items() if k != 'Other' and v['total'] >= 10]
    named.sort(key=lambda pair: (-pair[1]['total'], pair[0]))
    remainder = Counter()
    for k, v in fam_stats.items():
        if k == 'Other' or v['total'] < 10:
            remainder.update(v)

    headers = [
        t('模型家族（来源标注）', 'Model family (source label)'),
        t('收录作品数', 'Curated works'),
        t('常规时间线', 'Classic timeline'),
        t('静态 SVG', 'Static SVG'),
        t('动画 / 三维 / 交互', 'Animation / 3D / Interactive'),
    ]
    rows = []
    for fam, c in named:
        rows.append((
            E(fam),
            [f'{c["total"]:,}', f'{c["timeline"]:,}', f'{c["svg"]:,}', f'{c["dynamic"]:,}'],
        ))
    if remainder['total']:
        rows.append((
            E(t('其他或少量标注家族', 'Other / smaller families')),
            [f'{remainder["total"]:,}', f'{remainder["timeline"]:,}', f'{remainder["svg"]:,}', f'{remainder["dynamic"]:,}'],
        ))
    return _render_table(
        'model-families',
        t('模型家族馆藏覆盖统计', 'Model family coverage summary'),
        t(
            '下表仅统计公开来源标注下的馆藏覆盖数量，不构成模型能力排名，也不代表对模型身份的独立认证。标注多个家族的作品在对应家族分别统计。',
            'Factual archive coverage by source-reported model family. Counts reflect public availability and curation coverage, not capability rankings or independent model authentication.',
        ),
        'geo-caption-model-families',
        t(
            '各模型家族收录作品与展示形式分布（非排行榜；来源：catalog.json）',
            'Curated work counts by source-reported model family (archive coverage only, not a ranking; source: catalog.json)',
        ),
        headers,
        rows,
    )


def benchmark_coverage_table(root=ROOT, language='zh'):
    """Objective Upstream Benchmark Coverage Table from site/benchmarks/*.json."""
    en = language == 'en'
    t = lambda zh, eng: eng if en else zh
    bench_dir = Path(root) / 'site/benchmarks'

    # 1. Tihu snapshots
    tihu_files = sorted(bench_dir.glob('tihu-????-??-??.json'))
    tihu_rows = 0
    tihu_models = set()
    tihu_dates = []
    for path in tihu_files:
        data = json.loads(path.read_text(encoding='utf8'))
        rows_list = data.get('rows', [])
        tihu_rows += len(rows_list)
        tihu_models.update(r.get('model') for r in rows_list if r.get('model'))
        if data.get('runDate'):
            tihu_dates.append(data['runDate'])
    tihu_range = f'{tihu_files[0].stem[5:]} – {tihu_files[-1].stem[5:]}' if len(tihu_files) >= 2 else (tihu_files[0].stem[5:] if tihu_files else '')

    # 2. HuggingFace / OpenEnv
    oe_data = json.loads((bench_dir / 'openenv-2026-07-29.json').read_text(encoding='utf8'))
    oe_default = [r for r in oe_data['rows'] if r.get('config') == 'default']
    oe_coverage = [r for r in oe_data['rows'] if r.get('config') == 'coverage']
    oe_models = {r['model'] for r in oe_default if r.get('model')}

    # 3. Pelican Benchmark animated HTML track
    pb_data = json.loads((bench_dir / 'pelicanbenchmark-2026-09-28.json').read_text(encoding='utf8'))
    pb_rows = pb_data.get('rows', [])
    pb_models = {r['model'] for r in pb_rows if r.get('model')}

    prefix = '/en' if en else ''
    headers = [
        t('评测合集', 'Benchmark collection'),
        t('上游发布方', 'Upstream publisher'),
        t('收录批次', 'Snapshots'),
        t('模型标签数', 'Model labels'),
        t('归档样本数', 'Archived samples'),
        t('方法与口径说明', 'Methodology & scope'),
    ]
    rows = [
        (
            f'<a href="{prefix}/collections/tihu-2026-11-01/">{E(t("Tihu · 鹈鹕 SVG 专项评测", "Tihu · Pelican SVG benchmark"))}</a>',
            [
                E('Tihu'),
                E(t(f'{len(tihu_files)} 期（{tihu_range}）', f'{len(tihu_files)} runs ({tihu_range})')),
                f'{len(tihu_models):,}',
                f'{tihu_rows:,}',
                E(t('固定 SVG 题面，按模型与档位采样；上游 AI 评委分数单列保留，不计主馆作品数。',
                    'Fixed SVG prompt sampled by model and effort; upstream AI judge scores preserved separately as referenceOnly.')),
            ],
        ),
        (
            f'<a href="{prefix}/collections/openenv-2026-07-29/">{E(t("HuggingFace / OpenEnv 评分对照", "HuggingFace / OpenEnv scoring reference"))}</a>',
            [
                E('HuggingFace / OpenEnv'),
                E(t('1 期（2026-07-29）', '1 run (2026-07-29)')),
                f'{len(oe_models):,}',
                E(t(f'{len(oe_default)} 主任务（另 {len(oe_coverage)} 题面覆盖）',
                    f'{len(oe_default)} main-task (+ {len(oe_coverage)} prompt-coverage)')),
                E(t('固定 SVG 题面；含上游 structure / semantic reward 与盲评描述；Apache-2.0；不计主馆作品数。',
                    'Fixed SVG prompt with upstream structure/semantic rewards and blind captions; Apache-2.0; referenceOnly.')),
            ],
        ),
        (
            f'<a href="{prefix}/collections/pelicanbenchmark-2026-09-28/">{E(t("Pelican Benchmark · 动态 HTML 跑道", "Pelican Benchmark · Animated HTML track"))}</a>',
            [
                E('pelicanbenchmark.com'),
                E(t('1 期（2026-09-28）', '1 run (2026-09-28)')),
                f'{len(pb_models):,}',
                f'{len(pb_rows):,}',
                E(t('独立代码生成的自包含 HTML 动画原件，隔离演示域运行；来源署名保留，不作本馆排名。',
                    'Standalone code-generated HTML animation originals served on the isolated demo domain; attribution preserved, not ranked.')),
            ],
        ),
    ]
    return _render_table(
        'benchmark-coverage',
        t('上游 Benchmark 归档覆盖汇总', 'Upstream benchmark coverage summary'),
        t(
            '全部 Benchmark 合集与样本均为独立评分参考（referenceOnly），不进入主时间线、全部作品或案例总数。评分属于上游评测方，非本馆排名。',
            'All benchmark collections and samples are archived separately as referenceOnly and excluded from the main timeline, collection, and artwork total. Scores belong to upstream evaluators, not a Pelican Bicycle Archive ranking.',
        ),
        'geo-caption-benchmark-coverage',
        t(
            '上游评测合集的归档批次、模型覆盖与方法边界（来源：site/benchmarks/*.json）',
            'Archived upstream benchmark runs, model-label coverage, and methodology notes (source: site/benchmarks/*.json)',
        ),
        headers,
        rows,
    )


def about_mcp_section(language='zh'):
    """Static MCP registry & Glama Connector backlink section for About pages."""
    mcp_url = BASE + '/mcp'
    if language == 'en':
        return (
            '<section class="geo-summary prose" data-geo-summary="mcp-access">'
            '<h2>Machine-readable data &amp; remote MCP</h2>'
            '<p>PelicanMap provides a public, read-only remote MCP (Streamable HTTP) endpoint at '
            f'<code>{E(mcp_url)}</code> (no authentication required), listed in the Official MCP Registry as '
            f'<code>{E(MCP_REGISTRY_NAME)}</code> and indexed on '
            f'<a href="{E(GLAMA_MCP_URL)}" target="_blank" rel="noopener noreferrer">Glama MCP Connector</a>. '
            'See <a href="/en/developers/">Data &amp; agent access</a> for HTTP API, OpenAPI, JSON/CSV catalog exports, '
            'and MCP tool documentation.</p>'
            '</section>'
        )
    return (
        '<section class="geo-summary prose" data-geo-summary="mcp-access">'
        '<h2>机器可读数据与远程 MCP</h2>'
        '<p>PelicanMap 提供公开、只读的远程 MCP（Streamable HTTP）服务，地址为 '
        f'<code>{E(mcp_url)}</code>（无需登录或 API Key），已在 Official MCP Registry 注册为 '
        f'<code>{E(MCP_REGISTRY_NAME)}</code>，并收录于 '
        f'<a href="{E(GLAMA_MCP_URL)}" target="_blank" rel="noopener noreferrer">Glama MCP Connector</a>。'
        'HTTP API、OpenAPI、JSON/CSV 目录导出与 MCP 工具说明见 '
        '<a href="/developers/">数据与 Agent 接入</a>。</p>'
        '</section>'
    )


def about_geo_tables(items, root=ROOT, language='zh'):
    return (
        year_evolution_table(items, language)
        + model_family_table(items, language)
        + benchmark_coverage_table(root, language)
        + about_mcp_section(language)
    )


def timeline_geo_tables(items, language='zh'):
    return year_evolution_table(items, language) + model_family_table(items, language)
