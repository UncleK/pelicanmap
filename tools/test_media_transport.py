"""Offline coverage for the optional transport. No network or production writes."""
import gzip
import hashlib
import io
import json
from pathlib import Path
import shutil
import tarfile
import tempfile
import unittest
from unittest.mock import patch

import media_transport as mt


class Transport(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory()
        self.addCleanup(self.temp.cleanup)
        self.batch = Path(self.temp.name)
        self.stage = self.batch/'stage'
        self.stage.mkdir()
        self.video = b'v' * 1100000
        self.sha = hashlib.sha256(self.video).hexdigest()
        self.url = 'https://video.twimg.com/amplify_video/2137184541727203328/vid/avc1/3840x2160/foo.mp4?tag=29'
        media = dict(url=self.url, filename='test.mp4', sha256=self.sha)
        (self.batch/'reviewed-manifest.json').write_text(json.dumps({'cases':[{'media':[media]}]}))
        self.archive = self.batch/mt.ARCHIVE
        name = 'site/media/collected/round/test.mp4'
        delta = json.dumps({'changed':{name:{'sha256':self.sha}}}).encode()
        with tarfile.open(self.archive,'w:gz') as tar:
            for key, data in [('before', b'one'), (name,self.video), ('release-delta.json',delta)]:
                member = tarfile.TarInfo(key)
                member.size = len(data)
                tar.addfile(member, io.BytesIO(data))
        before = gzip.decompress(self.archive.read_bytes())
        mt.prepare(self.batch)
        self.assertEqual(before,gzip.decompress(self.archive.read_bytes()))
        self.expected = dict(bytes=self.archive.stat().st_size,
                             sha256=hashlib.sha256(self.archive.read_bytes()).hexdigest())

    def upload(self, path, target):
        shutil.copyfile(path, self.stage/Path(target).name)

    def python(self, script, timeout):
        tasks = json.loads((self.batch/'media-transport.json').read_text())
        if 'print(json.dumps(obtain(' in script:
            return mt.obtain(self.stage,tasks,self.expected)
        tasks[0]['upload'] = not (self.stage/'verified-media'/self.sha).exists()
        return mt.assemble(self.stage,tasks,self.expected)

    def send(self):
        return mt.transfer(self,self.batch,'/tmp/pelicanmap-incremental-'+'1'*32,self.expected)

    def test_direct_and_cached(self):
        with patch.object(mt,'fetch',side_effect=lambda item,path:path.write_bytes(self.video)) as get:
            self.assertTrue(self.send())
            self.assertTrue(self.send())
            self.assertEqual(get.call_count,1)
        self.assertEqual(self.archive.read_bytes(),(self.stage/mt.ARCHIVE).read_bytes())
        self.assertFalse((self.stage/'inline.bin').exists())
        self.assertFalse((self.stage/'verified-media'/self.sha).exists())
        report = json.loads((self.batch/'media-transfer-report.json').read_text())
        self.assertEqual(report['status'],'verified-reuse')
        self.assertEqual(report['uploadedPayloadBytes'],0)

    def test_fallback_on_wrong_content_or_timeout(self):
        for effect in [lambda item,path:path.write_bytes(b'x'*len(self.video)),TimeoutError]:
            (self.stage/mt.ARCHIVE).unlink(missing_ok=True)
            with patch.object(mt,'fetch',side_effect=effect):
                self.assertTrue(self.send())
                self.assertEqual(self.archive.read_bytes(),(self.stage/mt.ARCHIVE).read_bytes())

    def test_assembly_fails_closed(self):
        self.expected['sha256'] = '0'*64
        with patch.object(mt,'fetch',side_effect=TimeoutError):
            self.assertFalse(self.send())
        self.assertFalse((self.stage/mt.ARCHIVE).exists())

    def test_reject_non_source(self):
        for bad in [self.url+'#x', self.url.replace('https:', 'http:'),
                    self.url.replace('.com/', '.com@localhost/'), self.url.replace('foo', '../foo')]:
            with self.assertRaises(ValueError):
                mt.fetch(dict(url=bad,size=1), self.stage/'unexpected')

    def test_shift_and_repair(self):
        original = b'a'*mt.BLOCK + hashlib.shake_256(b'x').digest(mt.BLOCK+100)
        key = hashlib.sha256(original).hexdigest()
        row = dict(size=len(original),sha256=key,blocks=mt.signatures(io.BytesIO(original),len(original)))
        candidate = self.stage/'candidate'
        candidate.write_bytes(b'different' + original[7:])
        cache = self.stage/'verified-media'
        cache.mkdir()
        missing = mt.reuse_blocks(candidate,cache/(key+'.partial'),row)
        self.assertEqual(missing,[0])
        fix = self.stage/(key+'.fix')
        fix.write_bytes(b'!'*mt.BLOCK)
        self.assertFalse(mt.patch(self.stage,row,missing))
        fix.write_bytes(original[:mt.BLOCK])
        self.assertTrue(mt.patch(self.stage,row,missing))
        self.assertEqual((cache/key).read_bytes(),original)


    def test_legacy_batch_uses_standard_upload(self):
        (self.batch/'media-transport.json').unlink()
        self.assertFalse(self.send())

    def test_redirect_is_not_followed(self):
        with patch.object(mt.http.client,'HTTPSConnection') as https:
            connection = https.return_value
            connection.getresponse.return_value.status = 302
            with self.assertRaises(ValueError):
                mt.fetch(dict(url=self.url,size=1),self.stage/'unexpected')
            connection.request.assert_called_once()
            connection.close.assert_called_once()

    def test_chunk_retry_and_join(self):
        import subprocess
        import sys
        target = '/tmp/pelicanmap-incremental-'+'1'*32+'/inline.bin'
        path = self.batch/'inline.bin'
        path.write_bytes(b'first!'*(1024**2)+b'last')
        attempts = []
        class Local:
            def upload(inner,source,destination):
                if destination.endswith('chunk-1') and not attempts:
                    attempts.append(destination)
                    raise RuntimeError('short disconnect')
                self.upload(source,destination)

            def python(inner,script,timeout):
                script = script.replace(repr(target),repr(str(self.stage/path.name)))
                return json.loads(subprocess.check_output([sys.executable,'-c',script],timeout=timeout))
        with patch.object(mt.time,'sleep'):
            mt.upload_parts(Local(),path,target)
        self.assertEqual(len(attempts),1)
        self.assertEqual((self.stage/path.name).read_bytes(),path.read_bytes())
        self.assertEqual(list(self.stage.iterdir()),[self.stage/path.name])

    def test_two_shifted_panels_and_poster_in_one_package(self):
        import subprocess
        import sys
        remote = '/tmp/pelicanmap-incremental-'+'a'*32
        (self.stage/'source').write_bytes(self.video)
        files = {'source.mp4':self.video, 'source-poster.jpg':b'poster'}
        media = [dict(url=self.url,filename='source.mp4',sha256=self.sha,frameTime=1)]
        for index in (1,2):
            name = f'panel-{index}.mp4'
            data = hashlib.shake_256(name.encode()).digest(5*mt.BLOCK+200)
            files[name] = data
            key = hashlib.sha256(data).hexdigest()
            (self.stage/(key+'.shifted')).write_bytes(b'extra'+data[:200]+b'!'+data[201:])
            media.append(dict(url=self.url,filename=name,sha256=key,reviewedVideoPanel=dict(
                sourceSha256=self.sha,box=[0,0,100,100],frames=[0,5])))
        review = dict(cases=[dict(media=media)])
        (self.batch/'reviewed-manifest.json').write_text(json.dumps(review))
        changed = {}
        with tarfile.open(self.archive,'w:gz') as tar:
            for name,data in files.items():
                path = 'site/media/collected/batch/'+name
                changed[path] = dict(sha256=hashlib.sha256(data).hexdigest())
                member = tarfile.TarInfo(path)
                member.size = len(data)
                tar.addfile(member,io.BytesIO(data))
            delta = json.dumps(dict(changed=changed)).encode()
            member = tarfile.TarInfo('release-delta.json')
            member.size = len(delta)
            tar.addfile(member,io.BytesIO(delta))
        mt.prepare(self.batch)
        expected = dict(bytes=self.archive.stat().st_size,
                        sha256=hashlib.sha256(self.archive.read_bytes()).hexdigest())
        class Local:
            def upload(inner,source,target):
                self.upload(source,target)

            def python(inner,script,timeout):
                script = script.replace(repr(remote),repr(str(self.stage)))
                fake = """
def fetch(row,dest):
    shutil.copyfile(stage/'source',dest)

def render(row,source,dest):
    if row['kind']=='poster':
        dest.write_bytes(b'wrong')
    else:
        shutil.copyfile(stage/(row['sha256']+'.shifted'),dest)

"""
                script = script.replace('print(json.dumps(obtain(',fake+'print(json.dumps(obtain(')
                return json.loads(subprocess.check_output([sys.executable,'-B','-'],input=script.encode(),timeout=timeout))
        self.assertTrue(mt.transfer(Local(),self.batch,remote,expected))
        report = json.loads((self.batch/'media-transfer-report.json').read_text())
        self.assertEqual(report['patchBytes'],2*mt.BLOCK)
        self.assertEqual(list(report['results'].values()).count('patched'),2)
        self.assertEqual(self.archive.read_bytes(),(self.stage/mt.ARCHIVE).read_bytes())
