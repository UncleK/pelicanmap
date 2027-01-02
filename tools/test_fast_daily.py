import io
import json
from pathlib import Path
import tempfile
import unittest
from unittest.mock import patch

import collect_x_media as collect
import release_bundle as bundle
from localization import _edition_jobs, _render_editions


class FastDailyTests(unittest.TestCase):
    def setUp(self):
        folder = tempfile.TemporaryDirectory()
        self.addCleanup(folder.cleanup)
        self.root = Path(folder.name)

    def test_transfer_and_drift(self):
        previous = [{'id': i, 'name': '鹈鹕'} for i in range(150)]
        state = self.root/'live'
        state.write_text(json.dumps(previous, ensure_ascii=False), encoding='utf8')
        prior = self.root/'prior'
        prior.write_bytes(json.dumps(previous, ensure_ascii=False, indent=2).encode()+b'\n')
        target = self.root/'new'
        target.write_bytes(json.dumps(previous+[{'id': 150}], ensure_ascii=False, indent=2).encode()+b'\n')
        archive = self.root/'packet.zip'
        plan = bundle.pack(archive, {'additions.json': target}, prior)
        digest = bundle.meta(archive.read_bytes())['sha256']
        self.assertIn('prefix', plan['additions.json'])
        state.write_text('[]')
        with self.assertRaises(ValueError):
            bundle.restore(self.root, state, archive, digest, plan)
        self.assertFalse((self.root/'additions.json').exists())
        bundle.restore(self.root, prior, archive, digest, plan)
        self.assertEqual((self.root/'additions.json').read_bytes(), target.read_bytes())
        archive.write_bytes(archive.read_bytes()[:-5])
        with self.assertRaises(ValueError):
            bundle.restore(self.root, prior, archive, digest, plan)

    def test_changed_prior_record_uses_full_encoding(self):
        prior = self.root/'before'
        prior.write_text(json.dumps(['x'*5000]))
        now = self.root/'now'
        now.write_text(json.dumps(['y'*5000]))
        archive = self.root/'packet.zip'
        plan = bundle.pack(archive, {'additions.json': now}, prior)
        self.assertNotIn('prefix', plan['additions.json'])
        bundle.restore(self.root, prior, archive, bundle.meta(archive.read_bytes())['sha256'], plan)
        self.assertEqual((self.root/'additions.json').read_bytes(),now.read_bytes())
        with self.assertRaises(ValueError):
            bundle.pack(archive, {'../additions.json': now})

    def test_exact_urls_download_once_and_keep_posts(self):
        ids = ['12345678901','12345678902','12345678903']
        for i in ids:
            data = dict(tweet=dict(id=i, media=dict(all=[dict(url='https://pbs.twimg.com/media/foo.jpg?name=orig')])))
            (self.root/(i+'.json')).write_text(json.dumps(data))
        def receive(url, dest, parts):
            dest.write_bytes(b'body')
            return 'full'
        with patch.object(collect,'fetch',side_effect=receive) as request:
            for _ in range(2):
                result = collect.collect(self.root,ids)
                self.assertEqual(result['errors'],{})
                self.assertEqual(len(result['posts']),3)
                self.assertEqual(len(result['assets']),1)
            self.assertEqual(request.call_count,1)
        self.assertTrue(all((self.root/(i+'-0.jpg')).read_bytes()==b'body' for i in ids))

    def test_parallel_locales_and_small_batches(self):
        html='<html><head><title>Test</title></head><body><nav></nav><main>Archive</main></body></html>'
        jobs=[(str(i),html,'/specimens/demo/',lang,'abc012def345',{})
              for i in range(10) for lang in ('ru','pt-BR')]
        expected=list(_render_editions(jobs,1))
        self.assertEqual(expected,list(_render_editions(iter(jobs),2)))
        self.assertEqual(expected[:3],list(_render_editions(jobs[:3],6)))
        self.assertEqual([],list(_render_editions([],6)))

    def test_range_validator(self):
        date = 'Sun, 01 Jan 2023 12:00:00 GMT'
        headers = {'Last-Modified':date, 'Date':'Sun, 01 Jan 2023 12:00:59 GMT'}
        self.assertEqual(collect.validator(headers), (None, None))
        headers['Date'] = 'Sun, 01 Jan 2023 12:01:00 GMT'
        self.assertEqual(collect.validator(headers), ('Last-Modified',date))
        headers['ETag'] = 'W/"test"'
        self.assertEqual(collect.validator(headers), (None, None))

    def test_final_english_menu_does_not_invalidate_siblings(self):
        from incremental_site import SiteCache
        source = self.root/'en/about/index.html'
        source.parent.mkdir(parents=True)
        source.write_text('<html><head></head><body><nav></nav><main>X</main></body></html>')
        cache = SiteCache(self.root,self.root,'2027-01-01','code')
        def run(count=1):
            jobs = list(_edition_jobs(self.root,cache,'code','abc012def345',{'cases':count},[source]))
            for dest, *rest in jobs:
                cache.write(dest,'rendered')
                cache.write(dest.with_suffix('.md'),'md')
            return len(jobs)
        self.assertEqual(run(),2)
        self.assertEqual(run(),0)
        self.assertEqual(run(2),2)
        self.assertEqual(run(2),0)
        source.write_text(source.read_text(encoding='utf8').replace('>X<','>Y<'),encoding='utf8')
        self.assertEqual(run(2),2)
        (self.root/'ru/about/index.md').unlink()
        self.assertEqual(run(2),1)

    @patch.object(bundle.time, 'sleep')
    def test_retry_only_transport(self, sleep):
        from unittest.mock import Mock
        action = Mock(side_effect=[RuntimeError('Connection reset'), 'ok'])
        self.assertEqual(bundle.retry_transfer(action), 'ok')
        self.assertEqual(action.call_count, 2)
        action = Mock(side_effect=RuntimeError('Server additions changed'))
        with self.assertRaises(RuntimeError):
            bundle.retry_transfer(action)
        self.assertEqual(action.call_count, 1)
        action = Mock(side_effect=RuntimeError('Broken pipe'))
        with self.assertRaises(RuntimeError):
            bundle.retry_transfer(action)
        self.assertEqual(action.call_count, 3)

    def test_interrupted_copy_and_conflict(self):
        src, dest = self.root/'src', self.root/'dest'
        src.write_bytes(b'original')
        with patch.object(collect.shutil, 'copyfile', side_effect=OSError('interrupted')):
            with self.assertRaises(OSError):
                collect.copy_original(src,dest,collect.digest(src))
        self.assertFalse(dest.exists())
        dest.write_bytes(b'earlier')
        with self.assertRaises(ValueError):
            collect.copy_original(src,dest,collect.digest(src))
        self.assertEqual(dest.read_bytes(),b'earlier')

    def test_malformed_sibling_does_not_block(self):
        i = '12345678901'
        rows = [None, {'url':None}, {'url':'https://pbs.twimg.com/media/photo.png'}]
        (self.root/(i+'.json')).write_text(json.dumps(dict(tweet=dict(id=i,media=dict(all=rows)))))
        result = collect.collect(self.root,[i],True)
        self.assertEqual(len(result['errors']),2)
        self.assertEqual(result['groups'][rows[-1]['url']],[i+'-2.png'])

    def test_resume_range_and_reject_changed_version(self):
        class Response:
            def __init__(self, raw, status, headers):
                self.raw = io.BytesIO(raw)
                self.headers = headers
                self.status_code = status
            def __enter__(self):return self
            def __exit__(self,*args):pass
            def iter_content(self,n):yield self.raw.read()
        url='https://video.twimg.com/amplify_video/2138849782416465920/vid/avc1/1280x720/xyz.mp4?tag=29'
        data=b'abcdefghijklmnopqrst'
        calls=[]
        def serve(url,headers=None):
            attrs={'ETag':'"v1"', 'Accept-Ranges':'bytes','Content-Length':str(len(data))}
            if not headers:return Response(data,200,attrs)
            start,end=map(int,headers['Range'][6:].split('-'))
            calls.append(start)
            if start==4 and calls.count(4)<=3:raise OSError('interrupted')
            attrs['Content-Range']=f'bytes {start}-{end}/{len(data)}'
            return Response(data[start:end+1],206,attrs)
        dest=self.root/'asset'
        with patch.object(collect,'CHUNK',2), patch.object(collect,'request',side_effect=serve), \
                patch.object(collect.time,'sleep'), collect.ThreadPoolExecutor(1) as pool:
            with self.assertRaises(OSError):
                collect.fetch(url,dest,pool)
            self.assertEqual('ranges',collect.fetch(url,dest,pool))
            self.assertEqual(dest.read_bytes(),data)
            self.assertEqual(calls.count(0),1)
            def stale(url,headers=None):
                response=serve(url,headers)
                if headers:response.headers['ETag']='"wrong"'
                return response
            with patch.object(collect,'request',side_effect=stale):
                self.assertEqual('full-fallback',collect.fetch(url,dest,pool))
            self.assertEqual(dest.read_bytes(),data)
