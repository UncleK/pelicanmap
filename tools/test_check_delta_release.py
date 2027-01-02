import gzip
import hashlib
from http.client import IncompleteRead
import xml.etree.ElementTree as ET
import urllib.error
import io
import json
from pathlib import Path
import tarfile
import tempfile
import unittest
from unittest.mock import patch

from check_delta_release import check, check_api_record, check_live_bytes, fetch, verify_live_jobs, TRAFFIC_SCRIPT
from release_delta import MANIFEST


class DeltaLiveTests(unittest.TestCase):
    def test_changed_svg_is_parsed_after_matching_the_streamed_package(self):
        with tempfile.TemporaryDirectory() as folder:
            root=Path(folder)
            for lang in ('','en'):
                target=root/'public-site'/lang/'data/catalog.json'
                target.parent.mkdir(parents=True)
                target.write_text(json.dumps({'items':[],'counts':{'cases':0,'timeline':0}}),encoding='utf8')
            name='site/media/test.svg'
            local=root/'public-site/media/test.svg'
            local.parent.mkdir(parents=True)
            archive=root/'media.tar.gz'
            def package(data):
                local.write_bytes(data)
                changed={name:{'bytes':len(data),'sha256':hashlib.sha256(data).hexdigest()}}
                manifest={'version':1,'affectedRecords':[],'files':changed,'changed':changed,'baseline':{'files':{}}}
                with tarfile.open(archive,'w:gz') as output:
                    for key,content in ((name,data),(MANIFEST,json.dumps(manifest).encode())):
                        entry=tarfile.TarInfo(key)
                        entry.size=len(content)
                        output.addfile(entry,io.BytesIO(content))
            package(b'<svg xmlns="http://www.w3.org/2000/svg"><circle r="2"/></svg>')
            self.assertEqual(check(archive,root)['changedMedia'],1)
            local.write_bytes(local.read_bytes().replace(b'r="2"',b'r="3"'))
            with self.assertRaises(AssertionError):
                check(archive,root)
            package(b'<svg><circle></svg>')
            with self.assertRaises(ET.ParseError):
                check(archive,root)

    def test_incomplete_public_responses_retry_without_accepting_partial_data(self):
        url='https://example.com/changed.svg'
        def response(data, encoding=None):
            body=io.BytesIO(data)
            body.headers={'Content-Encoding':encoding} if encoding else {}
            return body
        with patch('check_delta_release.urllib.request.urlopen',side_effect=[IncompleteRead(b'part'),response(b'complete')]) as send:
            self.assertEqual(fetch(url),b'complete')
            self.assertEqual(send.call_count,2)
        # A .bin file may itself be gzip. Decode just the transport layer.
        archive=gzip.compress(b'compressed point data')
        encoded=gzip.compress(archive)
        with patch('check_delta_release.urllib.request.urlopen',side_effect=[response(encoded[:-4],'gzip'),response(encoded,'gzip')]) as send:
            self.assertEqual(fetch(url),archive)
            self.assertEqual(send.call_count,2)
        with patch('check_delta_release.urllib.request.urlopen',return_value=response(archive)):
            self.assertEqual(fetch(url),archive)
        with patch('check_delta_release.urllib.request.urlopen',side_effect=IncompleteRead(b'part')) as send:
            with self.assertRaises(IncompleteRead):
                fetch(url)
            self.assertEqual(send.call_count,3)
        missing=urllib.error.HTTPError(url,404,'Missing',{},None)
        self.addCleanup(missing.close)
        with patch('check_delta_release.urllib.request.urlopen',side_effect=missing) as send:
            with self.assertRaises(urllib.error.HTTPError):
                fetch(url)
            self.assertEqual(send.call_count,1)

    def test_edition_links_and_binary_streams_are_both_checked(self):
        with tempfile.TemporaryDirectory() as folder:
            root=Path(folder)
            for lang in ('','en'):
                target=root/'public-site'/lang/'data/catalog.json'
                target.parent.mkdir(parents=True)
                target.write_text(json.dumps({'items':[],'counts':{'cases':0,'timeline':0}}),encoding='utf8')
            site={f'site/{prefix}about/index.html':b'<a href="/assets/test.bin">data</a>'
                  for prefix in ('','en/','ru/','pt-BR/')}
            site['site/assets/test.bin']=b'test'*6000
            def package(broken=False):
                changed={k:{'bytes':len(data),'sha256':hashlib.sha256(data).hexdigest()} for k,data in site.items()}
                manifest={'version':1,'affectedRecords':[],'files':changed,'changed':changed,'baseline':{'files':changed}}
                archive=root/'block.tar.gz'
                with tarfile.open(archive,'w:gz') as output:
                    for key,data in {**site,MANIFEST:json.dumps(manifest).encode()}.items():
                        if broken and key.endswith('.bin'):
                            data=data[:-1]+b'!'
                        entry=tarfile.TarInfo(key)
                        entry.size=len(data)
                        output.addfile(entry,io.BytesIO(data))
                return archive
            result=check(package(),root)
            self.assertEqual((result['checkedHtmlPages'],result['checkedLinks']),(4,4))
            with self.assertRaisesRegex(ValueError,'Changed file hash mismatch'):
                check(package(broken=True),root)
            site['site/pt-BR/about/index.html']=b'<a href="/missing/">lost</a>'
            with self.assertRaisesRegex(ValueError,'missing local link'):
                check(package(),root)

    def test_parallel_public_reads_check_every_byte_and_api_field(self):
        original=b'original';expected={'id':'work','caseNumber':42}
        jobs=[('bytes','site/a.txt','https://example.com/a',{'sha256':hashlib.sha256(original).hexdigest()}),('api','work','https://example.com/api',expected)]
        with patch('check_delta_release.fetch',side_effect=lambda url:original if url.endswith('/a') else b'{"id":"work","caseNumber":42}') as fetch:
            self.assertEqual(verify_live_jobs(jobs),2)
            self.assertEqual(fetch.call_count,2)
        with patch('check_delta_release.fetch',side_effect=lambda url:original if url.endswith('/a') else b'{"id":"work","caseNumber":41}'):
            with self.assertRaisesRegex(ValueError,'caseNumber'):verify_live_jobs(jobs)
        with patch('check_delta_release.fetch',side_effect=OSError('public fetch failed')):
            with self.assertRaisesRegex(OSError,'public fetch failed'):verify_live_jobs(jobs)

    def test_a_matching_id_does_not_hide_stale_api_fields(self):
        expected = {'id': 'existing', 'caseNumber': 123, 'modelTimeline': {'sortDate': '2026-09'}}
        check_api_record(expected, dict(expected))
        with self.assertRaisesRegex(ValueError, 'caseNumber'):
            check_api_record(expected, {**expected, 'caseNumber': 122})
        with self.assertRaisesRegex(ValueError, 'modelTimeline'):
            check_api_record(expected, {**expected, 'modelTimeline': {'sortDate': '2026-10'}})

    def test_only_the_known_analytics_injection_is_allowed(self):
        original = b'<html><head></head><body>new work</body></html>'
        expected = {'sha256': hashlib.sha256(original).hexdigest()}
        check_live_bytes('site/index.html', original, expected)
        check_live_bytes('site/index.html', original.replace(b'</head>', TRAFFIC_SCRIPT+b'</head>'), expected)
        for altered in (original.replace(b'new work', b'old work'),
                        original.replace(b'</head>', b'<script src="/unexpected.js"></script></head>'),
                        original.replace(b'</head>', TRAFFIC_SCRIPT*2+b'</head>')):
            with self.assertRaises(ValueError):
                check_live_bytes('site/index.html', altered, expected)


if __name__ == '__main__':
    unittest.main()
