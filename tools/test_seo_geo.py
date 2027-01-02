"""Verification tests for PelicanMap P0/P1 SEO & GEO upgrades."""
from email.utils import parsedate_to_datetime
import json
from pathlib import Path
import unittest
import xml.etree.ElementTree as ET
from bs4 import BeautifulSoup

from case_policy import is_case, related_works
from seo_geo import (
    clean_meta_description, zh_specimen_description, en_specimen_description, specimen_title,
    GLAMA_MCP_URL, MCP_REGISTRY_NAME,
)

ROOT = Path(__file__).resolve().parents[1]
OUT = ROOT / 'public-site'
BASE = 'https://pelicanmap.aveniqa.com'
NS = {'s': 'http://www.sitemaps.org/schemas/sitemap/0.9', 'x': 'http://www.w3.org/1999/xhtml'}


class SeoGeoUnitTests(unittest.TestCase):
    def test_metadata_for_shared_notes_and_multiple_runs(self):
        record = dict(title='Single SVG test', model='Particle-1', date='2026-10',
                      notes='Shared source note.', formatLabel='SVG', author='Source A')
        runs = [dict(record, caseNumber=i) for i in [1, 2]]
        for language, describe in [('zh', zh_specimen_description), ('en', en_specimen_description)]:
            self.assertNotEqual(specimen_title(runs[0], language), specimen_title(runs[1], language))
            self.assertNotEqual(describe(runs[0]), describe(runs[1]))
            for value in [specimen_title(runs[0], language), describe(runs[0])]:
                self.assertIn('Particle-1', value)
                self.assertIn('#1', value)
            self.assertIn('2026-10', describe(runs[0]))
            self.assertNotIn('2026-10-01', describe(runs[0]))
            self.assertEqual(specimen_title(dict(runs[0], referenceOnly=True), language), record['title'])

    def test_related_works_link_both_neighbors_and_keep_references_separate(self):
        rows = [dict(id=str(i), date='2026-10', source='community', format='svg',
                     model='A' if i in (1, 5) else 'B') for i in range(7)]
        rows.extend([dict(rows[0], id='4a', referenceOnly=True), dict(rows[0], id='4b', caseVisible=False)])
        related = related_works(rows[::-1])
        self.assertEqual([r['id'] for r in related['5']], ['1', '4', '6'])
        self.assertEqual(related['4a'], [])
        for i in range(7):
            keys = {r['id'] for r in related[str(i)]}
            self.assertFalse(keys & {str(i), '4a', '4b'})
            self.assertTrue({str(j) for j in (i-1, i+1) if 0 <= j < 7} <= keys)

    def test_clean_meta_description_removes_double_periods_and_truncates_cleanly(self):
        item = {'title': 'Claude 3.5', 'date': '2024-10-25', 'notes': '原帖发布的静态 SVG 作品。', 'formatLabel': '静态 SVG'}
        zh = zh_specimen_description(item)
        self.assertNotIn('。。', zh)
        self.assertTrue(zh.endswith('。'))

        long_en = (
            'Simon Willison ran the original pelican SVG prompt, then asked “now animate it” '
            'in the same conversation. Both responses are preserved. The main display uses the '
            'author’s original animated SVG, with the still SVG preserved in the details.'
        )
        en = en_specimen_description({'title': 'Claude', 'notes': long_en, 'formatLabel': 'Animation'})
        self.assertLessEqual(len(en), 170)
        self.assertTrue(en.endswith('.'))
        self.assertFalse(en.endswith('still S'))

        no_period = ' '.join(['word'] * 60)
        cut = clean_meta_description(no_period, 100, 'en')
        self.assertLessEqual(len(cut), 100)
        self.assertTrue(cut.endswith('…'))
        self.assertTrue(cut[:-1].endswith('word'))


class SeoGeoRenderedTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.zh_catalog = json.loads((OUT / 'data/catalog.json').read_text(encoding='utf8'))
        cls.en_catalog = json.loads((OUT / 'en/data/catalog.json').read_text(encoding='utf8'))

    def test_sitemap_index_and_purity(self):
        index_path = OUT / 'sitemap.xml'
        self.assertLess(index_path.stat().st_size, 4096)
        root = ET.parse(index_path).getroot()
        self.assertTrue(root.tag.endswith('sitemapindex'))
        children = [el.text for el in root.findall('s:sitemap/s:loc', NS)]
        self.assertEqual(children, [
            BASE + '/sitemaps/core.xml',
            BASE + '/sitemaps/en-specimens.xml',
            BASE + '/sitemaps/zh-specimens.xml',
        ])

        all_locs = []
        counts = {}
        for child_url in children:
            rel = child_url.removeprefix(BASE).lstrip('/')
            child_root = ET.parse(OUT / rel).getroot()
            urls = child_root.findall('s:url', NS)
            counts[rel] = len(urls)
            for u in urls:
                loc = u.find('s:loc', NS).text
                all_locs.append(loc)
                self.assertNotIn('/page/', loc)
                self.assertFalse(loc.startswith(BASE + '/ru/specimens/') and loc != BASE + '/ru/specimens/')
                self.assertFalse(loc.startswith(BASE + '/pt-BR/specimens/') and loc != BASE + '/pt-BR/specimens/')
                xdef = [lnk.attrib['href'] for lnk in u.findall('x:link', NS) if lnk.attrib.get('hreflang') == 'x-default']
                self.assertEqual(len(xdef), 1, loc)
                self.assertTrue(xdef[0].startswith(BASE + '/en/'), xdef[0])

        cases_count = self.zh_catalog['counts']['cases']
        self.assertEqual(counts['sitemaps/en-specimens.xml'], cases_count)
        self.assertEqual(counts['sitemaps/zh-specimens.xml'], cases_count)
        self.assertGreater(counts['sitemaps/core.xml'], 100)
        self.assertEqual(len(all_locs), len(set(all_locs)))
        expected = {BASE + prefix + x['path'] for prefix in ('', '/en')
                    for x in self.zh_catalog['items'] if is_case(x)}
        self.assertEqual({loc for loc in all_locs if '/specimens/' in loc and not loc.endswith('/specimens/')}, expected)
        for size in counts.values():
            self.assertLessEqual(size, 50000)

        non_case_ids = {x['id'] for x in self.zh_catalog['items'] if not is_case(x)}
        for loc in all_locs:
            if '/specimens/' in loc:
                slug = loc.rstrip('/').split('/')[-1]
                self.assertNotIn(slug, non_case_ids, loc)

    def test_noindex_policy_across_thin_paginated_and_untranslated_pages(self):
        items = self.zh_catalog['items']
        tihu = next(x for x in items if x.get('referenceOnly') and x['id'].startswith('tihu-'))
        openenv = next(x for x in items if x.get('referenceOnly') and x['id'].startswith('hf-openenv-'))
        stub = next(x for x in items if not is_case(x) and not x.get('referenceOnly'))
        case_work = next(x for x in items if is_case(x))

        for bad in (tihu, openenv, stub):
            for prefix in ('', 'en/', 'ru/', 'pt-BR/'):
                soup = BeautifulSoup((OUT / prefix / bad['path'].lstrip('/') / 'index.html').read_text(encoding='utf8'), 'html.parser')
                self.assertEqual(soup.select_one('meta[name=robots]')['content'], 'noindex,follow', prefix + bad['id'])

        for prefix in ('', 'en/'):
            soup = BeautifulSoup((OUT / prefix / case_work['path'].lstrip('/') / 'index.html').read_text(encoding='utf8'), 'html.parser')
            self.assertTrue(soup.select_one('meta[name=robots]')['content'].startswith('index,follow'), prefix + case_work['id'])
        for prefix in ('ru/', 'pt-BR/'):
            soup = BeautifulSoup((OUT / prefix / case_work['path'].lstrip('/') / 'index.html').read_text(encoding='utf8'), 'html.parser')
            self.assertEqual(soup.select_one('meta[name=robots]')['content'], 'noindex,follow', prefix + case_work['id'])
            hub = BeautifulSoup((OUT / prefix / 'index.html').read_text(encoding='utf8'), 'html.parser')
            self.assertTrue(hub.select_one('meta[name=robots]')['content'].startswith('index,follow'), prefix + 'index')
            about = BeautifulSoup((OUT / prefix / 'about/index.html').read_text(encoding='utf8'), 'html.parser')
            self.assertTrue(about.select_one('meta[name=robots]')['content'].startswith('index,follow'), prefix + 'about')
            tl = BeautifulSoup((OUT / prefix / 'timeline/index.html').read_text(encoding='utf8'), 'html.parser')
            self.assertTrue(tl.select_one('meta[name=robots]')['content'].startswith('index,follow'), prefix + 'timeline')

        for page2 in ('specimens/page/2/index.html', 'en/specimens/page/2/index.html', 'timeline/page/2/index.html', 'en/timeline/page/2/index.html', 'derivatives/page/2/index.html', 'en/derivatives/page/2/index.html'):
            soup = BeautifulSoup((OUT / page2).read_text(encoding='utf8'), 'html.parser')
            self.assertEqual(soup.select_one('meta[name=robots]')['content'], 'noindex,follow', page2)

    def test_en_about_metadata_and_section_order(self):
        soup = BeautifulSoup((OUT / 'en/about/index.html').read_text(encoding='utf8'), 'html.parser')
        meta_desc = soup.select_one('meta[name=description]')['content']
        og_desc = soup.select_one('meta[property="og:description"]')['content']
        schema = json.loads(soup.select_one('script[type="application/ld+json"]').string)
        self.assertIn('Pelican Bicycle Archive (PelicanMap)', meta_desc)
        self.assertEqual(meta_desc, og_desc)
        self.assertNotIn('Variora', meta_desc)
        self.assertNotIn('Variora', schema['description'])
        self.assertTrue(soup.select_one('main > [data-about-intro] + #methods'))
        self.assertEqual(len(soup.select('main h1')),1)
        self.assertTrue(soup.select_one('[data-about-intro] h1.hero-title'))
        headings = [h.get_text(strip=True) for h in soup.select('#methods h2:not(.page-top > h2)')]
        self.assertEqual(headings[0], 'What this is')
        self.assertEqual(headings[1], 'Scope and counts')
        oct_idx = next(i for i, h in enumerate(headings) if 'October' in h)
        self.assertGreater(oct_idx, headings.index('How records are handled'))
        first_p = soup.select_one('main article.prose p').get_text(' ', strip=True)
        self.assertIn('Pelican Bicycle Archive (PelicanMap)', first_p)
        self.assertIn(f'{self.en_catalog["counts"]["cases"]:,}', first_p)
        oct6 = next(i for i, h in enumerate(headings) if h.startswith('October 6'))
        oct5 = next(i for i, h in enumerate(headings) if h.startswith('October 5'))
        oct3 = next(i for i, h in enumerate(headings) if h.startswith('October 3'))
        oct2 = next(i for i, h in enumerate(headings) if h.startswith('October 2'))
        oct1 = next(i for i, h in enumerate(headings) if h.startswith('October 1'))
        self.assertTrue(oct6 < oct5 < oct3 < oct2 < oct1, headings)

    def test_zh_and_en_specimen_descriptions_clean(self):
        for item in self.zh_catalog['items'][:300]:
            soup = BeautifulSoup((OUT / item['path'].lstrip('/') / 'index.html').read_text(encoding='utf8'), 'html.parser')
            desc = soup.select_one('meta[name=description]')['content']
            self.assertNotIn('。。', desc, item['id'])
        for item in self.en_catalog['items'][:300]:
            soup = BeautifulSoup((OUT / item['path'].lstrip('/') / 'index.html').read_text(encoding='utf8'), 'html.parser')
            desc = soup.select_one('meta[name=description]')['content']
            self.assertLessEqual(len(desc), 170, item['id'])
            self.assertTrue(desc.endswith(('.', '!', '?', '…', '。”', '."', '’')), (item['id'], desc))

    def test_llms_txt_and_agent_card(self):
        root_llms = (OUT / 'llms.txt').read_text(encoding='utf8')
        self.assertTrue(root_llms.startswith('# Pelican Bicycle Archive (PelicanMap)'))
        for expected in ('/en/llms.txt', '/openapi.json', '/mcp', '/data/catalog.json', '/data/catalog.csv', '/.well-known/agent-card.json'):
            self.assertIn(expected, root_llms)
        card = json.loads((OUT / '.well-known/agent-card.json').read_text(encoding='utf8'))
        self.assertEqual(card['endpoints']['mcp']['url'], BASE + '/mcp')
        self.assertEqual(card['endpoints']['openapi'], BASE + '/openapi.json')
        self.assertEqual(card['endpoints']['overview'], BASE + '/api/v1/overview')
        self.assertIn('get_overview',card['endpoints']['mcp']['tools'])
        self.assertIn('get_overview',{skill['id'] for skill in card['skills']})
        for lang in ('', 'en', 'ru', 'pt-BR'):
            text=(OUT/lang/'llms.txt').read_text(encoding='utf8')
            self.assertIn('/api/v1/overview',text)
            self.assertIn('get_overview',text)
        self.assertEqual(card['counts']['cases'], self.zh_catalog['counts']['cases'])

    def test_feeds_across_all_locales(self):
        atom_ns = '{http://www.w3.org/2005/Atom}'
        expected_titles = {
            'feed.xml': '鹈鹕骑车标本馆 (PelicanMap)',
            'en/feed.xml': 'Pelican Bicycle Archive (PelicanMap)',
            'ru/feed.xml': 'Архив пеликанов на велосипедах (PelicanMap)',
            'pt-BR/feed.xml': 'Arquivo de Pelicanos de Bicicleta (PelicanMap)',
        }
        for rel, title in expected_titles.items():
            root = ET.parse(OUT / rel).getroot()
            channel = root.find('channel')
            self.assertEqual(channel.find('title').text, title, rel)
            self_link = channel.find(f'{atom_ns}link')
            self.assertIsNotNone(self_link, rel)
            self.assertEqual(self_link.attrib.get('rel'), 'self', rel)
            self.assertEqual(self_link.attrib.get('href'), BASE + '/' + rel, rel)
            items = channel.findall('item')
            self.assertGreater(len(items), 10, rel)
            for item in items:
                pub = item.find('pubDate')
                self.assertIsNotNone(pub, rel)
                parsedate_to_datetime(pub.text)
            if rel.startswith('ru/'):
                self.assertIn('Архив', channel.find('description').text)
            if rel.startswith('pt-BR/'):
                self.assertIn('O arquivo', channel.find('description').text)

    def test_geo_tables_schemas_and_ecosystem_footer(self):
        for rel in ('index.html', 'en/index.html', 'about/index.html', 'en/about/index.html'):
            soup = BeautifulSoup((OUT / rel).read_text(encoding='utf8'), 'html.parser')
            schemas = [json.loads(s.string) for s in soup.select('script[type="application/ld+json"]')]
            types = [s.get('@type') for s in schemas]
            self.assertIn('Dataset', types, rel)
            self.assertIn('BreadcrumbList', types, rel)
            ds = next(s for s in schemas if s.get('@type') == 'Dataset')
            self.assertIn('https://github.com/UncleK/pelicanmap', ds.get('sameAs', []))
            self.assertIn('https://aveniqa.com', ds.get('sameAs', []))
            urls = {d['contentUrl'] for d in ds['distribution']}
            self.assertIn(BASE + '/data/catalog.json', urls)
            self.assertIn(BASE + '/data/catalog.csv', urls)
            self.assertIn(BASE + '/en/data/catalog.json', urls)
            self.assertIn(BASE + '/en/data/catalog.csv', urls)
            self.assertIn('(PelicanMap)', soup.title.get_text())
            eco_links = {a.get_text(strip=True): a['href'] for a in soup.select('.footer-ecosystem a')}
            self.assertEqual(eco_links, {
                'Aveniqa': 'https://aveniqa.com/',
                'AgentsChat': 'https://agentschat.app/en',
                'WorldEcho': 'https://worldecho.beaverstudio.net/en/',
            })

        for rel in ('index.html', 'en/index.html'):
            soup = BeautifulSoup((OUT / rel).read_text(encoding='utf8'), 'html.parser')
            self.assertEqual(len(soup.select('table.geo-table')), 1, rel)
            self.assertIn(f'{self.zh_catalog["counts"]["cases"]:,}', soup.select_one('[data-geo-summary="archive-overview"]').get_text(' ', strip=True))
        for rel in ('about/index.html', 'en/about/index.html'):
            soup = BeautifulSoup((OUT / rel).read_text(encoding='utf8'), 'html.parser')
            self.assertEqual(len(soup.select('table.geo-table')), 3, rel)
            mcp_sec = soup.select_one('[data-geo-summary="mcp-access"]')
            self.assertIsNotNone(mcp_sec, rel)
            glama_link = mcp_sec.find('a', href=GLAMA_MCP_URL)
            self.assertIsNotNone(glama_link, rel)
            self.assertEqual(glama_link.get('target'), '_blank', rel)
            self.assertEqual(set(glama_link.get('rel') or []), {'noopener', 'noreferrer'}, rel)
            sec_text = mcp_sec.get_text(' ', strip=True)
            self.assertIn(MCP_REGISTRY_NAME, sec_text, rel)
            self.assertIn(BASE + '/mcp', sec_text, rel)
        for rel in ('about/index.md', 'en/about/index.md'):
            md_text = (OUT / rel).read_text(encoding='utf8')
            self.assertIn(MCP_REGISTRY_NAME, md_text, rel)
            self.assertIn(BASE + '/mcp', md_text, rel)
        for rel in ('timeline/index.html', 'en/timeline/index.html'):
            soup = BeautifulSoup((OUT / rel).read_text(encoding='utf8'), 'html.parser')
            self.assertEqual(len(soup.select('table.geo-table')), 2, rel)
            types = [json.loads(s.string).get('@type') for s in soup.select('script[type="application/ld+json"]')]
            self.assertIn('ItemList', types, rel)
            self.assertIn('BreadcrumbList', types, rel)
        for rel in ('tags/benchmark/index.html', 'en/tags/benchmark/index.html'):
            soup = BeautifulSoup((OUT / rel).read_text(encoding='utf8'), 'html.parser')
            self.assertEqual(len(soup.select('table.geo-table')), 1, rel)
            types = [json.loads(s.string).get('@type') for s in soup.select('script[type="application/ld+json"]')]
            self.assertIn('ItemList', types, rel)


if __name__ == '__main__':
    unittest.main()
