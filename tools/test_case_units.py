"""Verify artwork units independently of archival rows and timeline selection."""
import hashlib
import copy
import json
import unittest
from pathlib import Path
from case_policy import is_derivative
from bs4 import BeautifulSoup
from PIL import Image
from case_policy import apply_case_policy, is_case, in_timeline, timeline_media
from card_metadata import apply_card_metadata

ROOT=Path(__file__).resolve().parents[1]
OUT=ROOT/'public-site'
CAT=json.loads((OUT/'data/catalog.json').read_text(encoding='utf8'))
ITEMS=CAT['items']
BY={x['id']:x for x in ITEMS}

class CaseUnitTests(unittest.TestCase):
    def test_all_dates_and_media_can_be_timeline_representatives(self):
        cover=next(x['thumbnail'] for x in ITEMS if x['thumbnail'].endswith('.webp'))
        outputs=[]
        for n,medium in enumerate(['svg','image','animation','3d','game','video','audio','other']):
            sample=copy.deepcopy(BY['simon-gemini-flash-default-2025-04-17'])
            for key in ['modelRunGroup','representativeOf','parentId','canonicalId','cropProvenance']:
                sample.pop(key,None)
            sample.update(id='all-media-fixture-'+str(n),date='2024' if n==0 else '2026-09-30',format=medium,originalForm=medium,originalLevel='',thumbnail=cover,representativeMedia=cover,media=[{'src':cover}])
            outputs.append(sample)
        reviewed=apply_case_policy(outputs,OUT,reviews={})
        self.assertTrue(all(in_timeline(x) for x in reviewed))
        self.assertEqual([x['format'] for x in reviewed],['svg','image','animation','3d','game','video','audio','other'])
        reference={**outputs[0],'id':'reference-fixture','referenceOnly':True}
        self.assertFalse(in_timeline(apply_case_policy([reference],OUT,reviews={})[0]))

    def test_preserves_every_original_and_attachment(self):
        before=json.loads((ROOT/'pelican-archive/research/2026-10-01-case-units/before-catalog.json').read_text(encoding='utf8'))['items']
        for old in before:
            self.assertIn(old['id'],BY)
            current=BY[old['id']]
            self.assertEqual(current['sourceUrl'],old['sourceUrl'])
            self.assertTrue({m['src'] for m in old['media']}<={m['src'] for m in current['media']})
            self.assertTrue((OUT/current['path'].lstrip('/')/'index.html').is_file())

    def test_all_35_cases_enter_timeline_with_seven_fold_defaults(self):
        parent='reddit-emu001-codex-pelican-matrix-2026-09-26'
        samples=[x for x in ITEMS if x.get('parentId')==parent]
        self.assertEqual(len(samples),35)
        self.assertTrue(all(is_case(x) for x in samples))
        self.assertEqual(sum(in_timeline(x) for x in samples),35)
        defaults=[x for x in samples if not x.get('representativeOf')]
        self.assertEqual(len(defaults),7)
        self.assertEqual({x['originalLevel'] for x in defaults},{'medium'})
        self.assertEqual(len({x['caseNumber'] for x in samples}),35)
        self.assertFalse(is_case(BY[parent]))
        for sample in samples:
            self.assertEqual(len(sample['comparisonIds']),5)
            for prefix in ['', 'en/']:
                doc=(OUT/prefix/sample['path'].lstrip('/')/'index.html').read_text(encoding='utf8')
                soup=BeautifulSoup(doc,'html.parser')
                comparison=soup.select_one('[data-setting-comparison]')
                self.assertEqual(len(comparison.select('figure')),5)
                self.assertLess(doc.index('data-setting-comparison'),doc.index('class="detail-gallery"'))
                self.assertIsNotNone(soup.find('img',src=sample['cropProvenance']['original']))

    def test_source_crops_are_original_pixels(self):
        for x in ITEMS:
            p=x.get('cropProvenance')
            if not p:continue
            original=OUT/p['original'].lstrip('/');crop=OUT/p['crop'].lstrip('/')
            self.assertEqual(hashlib.sha256(original.read_bytes()).hexdigest(),p['sourceSha256'])
            self.assertEqual(hashlib.sha256(crop.read_bytes()).hexdigest(),p['cropSha256'])
            with Image.open(original) as a,Image.open(crop) as b:
                self.assertEqual(a.crop(p['box']).convert('RGBA').tobytes(),b.convert('RGBA').tobytes())
            self.assertNotEqual(x['thumbnail'],p['original'])
            self.assertEqual(x['thumbnail'],p['crop'])

    def test_counts_numbering_and_benchmark_exclusion(self):
        cases=[x for x in ITEMS if is_case(x)]
        self.assertTrue(all(len(x['modelNames'])==1 for x in cases))
        self.assertEqual(len(cases),CAT['counts']['cases'])
        self.assertEqual(sum(in_timeline(x) for x in ITEMS),CAT['counts']['timeline'])
        numbers={x['caseNumber'] for x in cases}
        self.assertEqual(len(numbers),len(cases))
        self.assertTrue(all(type(n) is int and 0 < n <= CAT['caseNumberHighWaterMark'] for n in numbers))
        for x in ITEMS:
            if not is_case(x):self.assertIsNone(x['caseNumber'])
            if in_timeline(x):
                self.assertEqual(len(x['modelNames']),1)
                self.assertTrue(timeline_media(x,OUT))
                from case_policy import is_derivative
                self.assertFalse(is_derivative(x))
        for lang in ['', 'en/']:
            soup=BeautifulSoup((OUT/lang/'timeline/index.html').read_text(encoding='utf8'),'html.parser')
            self.assertIsNotNone(soup.select_one('select[name=family]'))
            for card in soup.select('.timeline-card'):
                self.assertEqual(len(card.select('img')),1)
                self.assertFalse(card.select('.note, .media-label, .card-body'))
                path=card.select_one('.card-cover')['href']
                item=next(x for x in ITEMS if path.endswith(x['path']))
                self.assertEqual(card.select_one('.case-number').get_text(),'#'+str(item['caseNumber']))

    def test_june_source_is_split_not_replaced(self):
        panels=[x for x in ITEMS if x['id'].startswith('simon-june-slides-')]
        self.assertEqual(len(panels),22)
        self.assertTrue(all(x['datePrecision']=='month' for x in panels))
        for panel in panels:
            self.assertTrue(is_case(panel) or is_case(BY[panel['canonicalId']]))
        self.assertEqual({x['sourceUrl'] for x in panels},{'https://simonwillison.net/2025/Jun/6/six-months-in-llms/'})
        self.assertFalse(is_case(next(x for x in ITEMS if x['originalId']=='elo-june-2025')))

    def test_old_source_posts_are_individual_outputs(self):
        for original,expected,representatives in [
            ('x-1887198978334482514',3,3),('x-1902509366244471291',2,1),
            ('x-1989123523206578351',2,1),('x-2024544280451350689',2,1),
            ('x-simon-qwen36-2026-04-22',2,1)]:
            parent=next(x for x in ITEMS if x['originalId']==original)
            children=[BY[k] for k in parent['linkedCaseIds']]
            self.assertFalse(is_case(parent))
            self.assertEqual(len(children),expected)
            self.assertTrue(all(is_case(x) for x in children))
            self.assertEqual(sum(in_timeline(x) for x in children),sum(not is_derivative(x) for x in children))
        alias=BY['simon-june-slides-o1-pro-2025-03']
        self.assertFalse(is_case(alias))
        self.assertEqual(BY[alias['canonicalId']]['date'],'2025-03-19')
        self.assertEqual(BY['simon-source-1989123523206578351-gpt-5-1-none']['date'],'2025-11-13')

    def test_policy_is_idempotent_for_server_rebuilds(self):
        again=apply_case_policy(ITEMS,OUT)
        apply_card_metadata(again,CAT)
        self.assertEqual(ITEMS,again)

    def test_old_play_entries_and_same_day_prompt_alternative_are_preserved(self):
        from catalog_policy import playable_records
        playable = playable_records(ITEMS)
        self.assertTrue({
            'variora-gemini-3-8-flash-2026-09-20',
            'tihuqiche-game-157f212e',
            'claude-opus-playable-coast-f678d85a',
            'juejin-parrot-variant-astra-2026-09-17-e965ba4e',
            'simon-claude-sonnet-5-5-free-webgl-2026-09-28',
        } <= {item['id'] for item in playable})
        self.assertTrue(BY['variora-gemini-3-8-flash-2026-09-20']['interactive'])
        for lang in ['', 'en/', 'ru/', 'pt-BR/']:
            seen=[]
            for offset in range(0,len(playable),24):
                n=offset//24+1
                path=OUT/lang/'play'/('' if n==1 else f'page/{n}')
                page=BeautifulSoup((path/'index.html').read_text(encoding='utf8'),'html.parser')
                cards=page.select('[data-results] .card .card-cover')
                self.assertEqual(len(cards),min(24,len(playable)-offset))
                seen.extend(a['href'] for a in cards)
                if n>1:self.assertIn('noindex',page.select_one('meta[name=robots]')['content'])
                if offset+24<len(playable):
                    self.assertEqual(page.select_one('a[rel=next]')['href'],f'/{lang}play/page/{n+1}/')
                self.assertNotIn('#None',str(page))
            self.assertCountEqual(seen,['/'+lang+x['path'].lstrip('/') for x in playable])
        runs=[x for x in ITEMS if x.get('modelRunGroup')=='simon-gemini3-classic-2025-11-18']
        self.assertEqual(len(runs),3)
        self.assertTrue(all(in_timeline(x) for x in runs))
        self.assertEqual([x['originalLevel'] for x in runs if not x.get('representativeOf')],['high'])

    def test_existing_named_efforts_follow_the_same_rule(self):
        runs=[x for x in ITEMS if x['id'].startswith('simon-gpt61-sol-')]
        self.assertEqual(len(runs),5)
        self.assertTrue(all(in_timeline(x) for x in runs))
        self.assertEqual([x['originalLevel'] for x in runs if not x.get('representativeOf')],['medium'])
        for run in runs:self.assertEqual(len(run['comparisonIds']),5)

    def test_requoted_grid_panels_do_not_create_new_works(self):
        for stem,expected in [('claude-fable-5-1',5),('claude-opus-5-5',4)]:
            aliases=[x for x in ITEMS if x['id'].startswith('simon-grid-2026-09-22-'+stem+'-')]
            self.assertEqual(len(aliases),expected)
            for alias in aliases:
                self.assertFalse(is_case(alias))
                canonical=BY[alias['canonicalId']]
                self.assertTrue(is_case(canonical))
                self.assertEqual(len(canonical['comparisonIds']),expected)
                self.assertEqual(alias['comparisonIds'],canonical['comparisonIds'])
                self.assertIn(alias['media'][-1]['src'],{m['src'] for m in canonical['media']})

if __name__=='__main__':unittest.main()
