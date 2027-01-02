import json,unittest
from pathlib import Path
from bs4 import BeautifulSoup
from localization import LOCALES,statistics,localized_catalog,artwork_year_range,atlas_meta,edition_overview,work_unit
ROOT=Path(__file__).resolve().parents[1];OUT=ROOT/'public-site'
class LocalizationTests(unittest.TestCase):
 def test_year_range_follows_new_work_years_and_excludes_historical_context(self):
  self.assertEqual(artwork_year_range([{'date':'1988-01','caseVisible':False},{'date':'2024-10'},{'date':'2028-02'},{'date':'2030-01','referenceOnly':True}]),'2024—2028')
  self.assertEqual(artwork_year_range([{'date':'2028-02'}]),'2028')
 @classmethod
 def setUpClass(cls):
  cls.en=json.loads((OUT/'en/data/catalog.json').read_text(encoding='utf8'))
 def test_shared_counts_source_and_archival_fields(self):
  for lang in ('ru','pt-BR'):
   data=json.loads((OUT/lang/'data/catalog.json').read_text(encoding='utf8'))
   self.assertEqual(data,localized_catalog(self.en,lang))
   for before,after in zip(self.en['items'],data['items']):
    for key in ('id','caseNumber','sourceUrl','date','model','prompt','notes','media','motionPreview','thumbnail','demoUrl'):
     self.assertEqual(before.get(key),after.get(key),(lang,before['id'],key))
    self.assertTrue((OUT/after['path'].lstrip('/')/'index.html').is_file())
    self.assertTrue((OUT/after['markdown'].lstrip('/')).is_file())
 def test_real_translated_navigation_controls_and_reciprocal_links(self):
  for lang in LOCALES:
   for path in ('','timeline/','specimens/','derivatives/','about/','rights/','developers/'):
    file=OUT/LOCALES[lang]['prefix'].lstrip('/')/path/'index.html'
    soup=BeautifulSoup(file.read_text(encoding='utf8'),'html.parser')
    self.assertEqual(soup.html['lang'],LOCALES[lang]['tag'])
    self.assertEqual({x['hreflang'] for x in soup.select('link[hreflang]')},{x['tag'] for x in LOCALES.values()}|{'x-default'})
    self.assertEqual(len(soup.select('.language-menu')),1)
    links=soup.select('.language-menu a[data-language]')
    self.assertEqual(len(links),len(LOCALES))
    self.assertEqual(len(soup.select('a[data-language]')),len(links))
    self.assertFalse(soup.select('.nav a[data-language]'))
    self.assertEqual({x['hreflang'] for x in links},{x['tag'] for x in LOCALES.values()})
    current=soup.select('.language-menu a[aria-current=true]')
    self.assertEqual(len(current),1)
    self.assertEqual(current[0]['lang'],LOCALES[lang]['tag'])
    scripts=[x.get('src') for x in soup.select('script[src]')]
    locale_script=next((s for s in scripts if '/locale-data.js?' in s),None)
    self.assertIsNotNone(locale_script,(lang,path,'missing dynamic locale dictionary'))
    self.assertLess(scripts.index(locale_script),next(i for i,s in enumerate(scripts) if '/site.js?' in s))
    if lang in ('ru','pt-BR'):
     self.assertEqual(soup.select_one('.nav a').get_text(),LOCALES[lang]['strings']['Overview'])
     self.assertEqual(soup.select_one('.nav a[href$="/about/"]').get_text(),LOCALES[lang]['strings']['About'])
     self.assertTrue(soup.select_one('[data-translation-scope=interface]'))
     if path=='timeline/':
      self.assertTrue(soup.select_one('[data-model-collapse]').has_attr('checked'))
      self.assertIn(LOCALES[lang]['strings']['Search'],soup.select_one('[data-search-toggle]').get_text())
 def test_atomic_stats_match_catalog_and_home_bindings(self):
  stats=json.loads((OUT/'data/stats.json').read_text(encoding='utf8'))
  self.assertEqual(stats,statistics(self.en))
  self.assertEqual(stats['works'],stats['timeline']+stats['derivatives'])
  for rows in (stats['years'],stats['sources']):self.assertEqual(sum(x['total'] for x in rows),stats['works'])
  for item in LOCALES.values():
   about=BeautifulSoup((OUT/item['prefix'].lstrip('/')/'about/index.html').read_text(encoding='utf8'),'html.parser')
   home=BeautifulSoup((OUT/item['prefix'].lstrip('/')/'index.html').read_text(encoding='utf8'),'html.parser')
   self.assertEqual(int(home.select_one('#atlas #exhibit')['data-total']),stats['works'])
   self.assertEqual(int(home.select_one('[data-total-records]').get_text()),stats['works'])
   self.assertEqual(len(home.select('.edition-years a')),len(stats['years']))
   markdown=(OUT/item['prefix'].lstrip('/')/'index.md').read_text(encoding='utf8')
   self.assertIn('| --- |',markdown)
   self.assertIn('[get_overview]',markdown)
   for node in home.select('#overview .atlas-links a, #overview .edition-years a'):
    self.assertIn('(https://pelicanmap.aveniqa.com'+node['href']+')',markdown)
   self.assertNotIn('<canvas',markdown)
   for key in ('cases','timeline','sourceIndex','benchmarkCollections'):
    self.assertEqual(int(about.select_one('[data-stat='+key+']').get_text()),self.en['counts'][key])
 def test_localized_home_search_metadata_and_guide(self):
  counts=self.en['counts']
  self.assertEqual([work_unit('ru',i) for i in (1,2,11,22,25)],['работа','работы','работ','работы','работ'])
  for lang in ('ru','pt-BR'):
   title,desc=atlas_meta(lang,counts)
   home=BeautifulSoup((OUT/lang/'index.html').read_text(encoding='utf8'),'html.parser')
   self.assertTrue(home.title.string.startswith(title))
   for selector in ('meta[name=description]','meta[property="og:description"]','meta[name="twitter:description"]'):
    self.assertEqual(home.select_one(selector)['content'],desc)
   self.assertEqual(home.select_one('[data-geo-summary=archive-overview] p').get_text(),edition_overview(lang,counts))
   self.assertIn(work_unit(lang,counts['cases']),home.select_one('.edition-count').get_text())
   schema={x['@type']:x for x in (json.loads(tag.string) for tag in home.select('script[type="application/ld+json"]'))}
   self.assertEqual(schema['CollectionPage']['description'],desc)
   self.assertEqual(schema['Dataset']['description'],edition_overview(lang,counts))
   guide=(OUT/lang/'llms.txt').read_text(encoding='utf8')
   for value in (f'overview?lang={lang}', 'get_overview','sourceUrl','datePrecision','codeGenerationEvidence','viewUrl','modelTimeline.releaseDate'):
    self.assertIn(value,guide)
   detail=BeautifulSoup((OUT/lang/self.en['items'][0]['path'].removeprefix('/en/')/'index.html').read_bytes(),'html.parser')
   self.assertEqual(detail.select_one('[data-copy]').get_text(),LOCALES[lang]['serverStrings']['Copy record link'])
if __name__=='__main__':unittest.main()
