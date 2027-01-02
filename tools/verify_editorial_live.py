"""Verify published bilingual homepage, SEO, counting exports and MCP guidance."""
import csv
import io
import json
import urllib.request
from pathlib import Path
from live_http import live_urlopen
from bs4 import BeautifulSoup
from editorial_content import FEATURED_IDS, CATALOG_VERSION, CSV_FIELDS, scope_sections, HOME_COPY

ROOT=Path(__file__).resolve().parents[1]
BASE='https://pelicanmap.aveniqa.com'
checks=0


def request(path,payload=None):
    global checks
    headers={'User-Agent':'PelicanMap-EditorialVerifier/1.3'}
    if payload is not None:headers.update({'Content-Type':'application/json','Accept':'application/json, text/event-stream'})
    req=urllib.request.Request(BASE+path,headers=headers,data=json.dumps(payload).encode() if payload is not None else None)
    with live_urlopen(req,timeout=40) as response:
        assert response.status==200,path
        checks+=1
        return response.read()


def rpc(method,params):
    return json.loads(request('/mcp',{'jsonrpc':'2.0','id':1,'method':method,'params':params}))['result']


for lang in ['zh','en']:
    prefix='/en' if lang=='en' else ''
    local=json.loads((ROOT/'public-site'/prefix.lstrip('/')/'data/catalog.json').read_text(encoding='utf8'))
    catalog=json.loads(request(prefix+'/data/catalog.json?editorial=20261001-v1'))
    assert catalog==local
    assert catalog['version']==CATALOG_VERSION
    by={x['id']:x for x in catalog['items']}
    home=BeautifulSoup(request(prefix+'/'),'html.parser')
    assert home.select_one('#atlas #exhibit #stage')
    about=BeautifulSoup(request(prefix+'/about/'),'html.parser')
    assert about.select_one('.nav a[aria-current=page][href$="/about/"]')
    assert about.select_one('[data-historical-hero] .home-film a')
    assert about.select_one('.hero-title').get_text(' ',strip=True).replace(' ','')==HOME_COPY[lang]['title'].replace(' ','')
    assert about.select_one('.hero-question').get_text()==HOME_COPY[lang]['question']
    assert about.select_one('.hero .intro').get_text()==HOME_COPY[lang]['description']
    assert not home.select('#featured, .specimen-card')
    assert home.select_one('.nav a').get_text()==('Overview' if lang=='en' else '全览')
    assert home.select_one('.nav a')['href']==prefix+'/'
    footer=home.select_one('.footer-bottom')
    assert footer.select_one('.small').get_text()==('Pelican Bicycle Archive' if lang=='en' else '鹈鹕骑车标本馆')
    assert footer.select_one('.copyright').get_text()==('Creator-owned works · Unverified model labels' if lang=='en' else '作品归原作者 · 模型标注未独立认证')
    schema=json.loads(home.select_one('script[type="application/ld+json"]').string)
    assert 'mainEntity' not in schema
    assert int(home.select_one('[data-total-records]').get_text())==catalog['counts']['cases']
    for relative in ['about/','developers/','timeline/','specimens/','play/','sources/','collections/origins/','collections/beyond-svg/','collections/reading-the-test/','tags/benchmark/','timeline/1988/']:
        path=prefix+'/'+relative
        page=BeautifulSoup(request(path),'html.parser')
        assert page.html['lang']==('en' if lang=='en' else 'zh-CN'),path
        assert page.select_one('link[rel=canonical]')['href']==BASE+path,path
        assert {x['hreflang'] for x in page.select('link[hreflang]')}=={'zh-CN','en','ru','pt-BR','x-default'}
        assert page.select_one('meta[property="og:image:alt"]'),path
        assert page.select_one('meta[name="twitter:image:alt"]'),path
        for stale in ['实验批次计 1 个','one per experiment batch','目录版本 1.1','Catalog version 1.1','counts are not a total of unique works']:
            assert stale not in page.get_text(),path
        if relative in ['about/','developers/']:
            for _,text in scope_sections(catalog['counts'],lang):assert text in page.get_text(' ',strip=True),path
        if relative=='timeline/1988/':
            assert page.select_one('meta[name=robots]')['content'].startswith('noindex')
            assert not page.select('[data-results] .card')
        if relative=='timeline/':
            for card in page.select('[data-results] .timeline-card'):
                row=card.select_one('.timeline-meta')
                assert [x['class'][0] for x in row.find_all(recursive=False)]==['case-number','timeline-model','timeline-date']
                assert row.select_one('time')['datetime']==row.select_one('time').get_text()
    for key in FEATURED_IDS:
        item=by[key]
        page=BeautifulSoup(request(item['path']),'html.parser')
        schema=json.loads(page.select_one('script[type="application/ld+json"]').string)
        assert schema['identifier']==key and schema['isBasedOn']==item['sourceUrl']
        assert schema['temporalCoverage']==item['date']
        assert not any(field in schema for field in ['dateCreated','datePublished','aggregateRating','additionalProperty'])
    guide_bytes=request(prefix+'/llms.txt')
    assert guide_bytes==(ROOT/'public-site'/prefix.lstrip('/')/'llms.txt').read_bytes(), 'Published Agent guide bytes differ'
    guide=guide_bytes.decode()
    assert 'caseVisible' in guide and 'referenceOnly' in guide and 'datePrecision' in guide
    raw_csv=request(prefix+'/data/catalog.csv').decode()
    reader=csv.DictReader(io.StringIO(raw_csv));rows=list(reader)
    assert reader.fieldnames==CSV_FIELDS and len(rows)==catalog['counts']['records']
    assert sum(x['caseVisible']=='true' and x['referenceOnly']!='true' for x in rows)==catalog['counts']['cases']
    assert sum(x['timelineVisible']=='true' for x in rows)==catalog['counts']['timeline']
    for endpoint,count in [('specimens',catalog['counts']['cases']),('timeline',catalog['counts']['timeline'])]:
        value=json.loads(request('/api/v1/'+endpoint+'?lang='+lang+'&limit=1'))
        assert value['version']==CATALOG_VERSION and value['total']==count

api=json.loads(request('/openapi.json'))
assert api==json.loads((ROOT/'public-site/openapi.json').read_text(encoding='utf8'))
assert api['info']['version']==CATALOG_VERSION
sitemap=request('/sitemap.xml').decode()
assert '/timeline/1988/' not in sitemap
init=rpc('initialize',{'protocolVersion':'2025-03-26','capabilities':{},'clientInfo':{'name':'editorial-live-check','version':'1'}})
assert init['serverInfo']['version']==CATALOG_VERSION
assert all(text in init['instructions'] for text in ['counts.cases','counts.timeline','datePrecision','referenceOnly','not independently authenticated'])
resources=rpc('resources/list',{})['resources']
assert {x['uri'] for x in resources}=={BASE+prefix+'/llms.txt' for prefix in ('','/en','/ru','/pt-BR')}
for resource in resources:
    guide=rpc('resources/read',{'uri':resource['uri']})['contents'][0]['text']
    english=resource['uri']!=BASE+'/llms.txt'
    assert str(catalog['counts']['cases'])+(' independent works' if english else ' 个独立作品') in guide
    assert str(catalog['counts']['timeline'])+(' classic timeline works across all media are a subset' if english else ' 件时间线常规作品为其中子集') in guide
    assert 'referenceOnly' in guide and 'Records overlap' not in guide
    assert all(term in guide for term in ['modelTimeline.releaseDate','datePrecision','detailFrames','model-releases.json'])
tools=rpc('tools/list',{})['tools']
assert {x['name'] for x in tools}=={'search_specimens','get_specimen','get_timeline','get_overview'}
for tool in tools:assert tool['annotations']['readOnlyHint'] and not tool['annotations']['destructiveHint']
for language in ['zh','en','ru','pt-BR']:
    result=rpc('tools/call',{'name':'get_overview','arguments':{'lang':language,'limit':2,'family':'GPT','year':'2026','quarter':2}})
    http_result=json.loads(request('/api/v1/overview?lang='+language+'&limit=2&family=GPT&year=2026&quarter=2'))
    assert http_result==json.loads(result['content'][0]['text'])
    assert http_result['total']>0 and http_result['axes']['Z']=='quarter'
    assert http_result['viewUrl'].startswith(BASE+('' if language=='zh' else '/'+language)+'/#view=front')
    payload={'name':'search_specimens','arguments':{'lang':language,'limit':2,'family':'Gemini'}}
    result=rpc('tools/call',payload)
    assert json.loads(result['content'][0]['text'])==json.loads(request('/api/v1/specimens?lang='+language+'&limit=2&family=Gemini'))
    result=rpc('tools/call',{'name':'get_specimen','arguments':{'id':FEATURED_IDS[-1],'lang':language}})
    assert json.loads(result['content'][0]['text'])==json.loads(request('/api/v1/specimens/'+FEATURED_IDS[-1]+'?lang='+language))
missing=rpc('tools/call',{'name':'get_specimen','arguments':{'id':'not-a-real-specimen'}})
assert missing['isError'] is True
print(json.dumps({'published_editorial_checks':checks,'homepage_selection_removed':True,'catalog_version':CATALOG_VERSION,
                  'case_count':catalog['counts']['cases'],'timeline_subset':catalog['counts']['timeline'],'seo_language_schema':True,'csv_counting_flags':True,'llms_and_mcp_scope':True,'legacy_1988_stale_cards':0}))
