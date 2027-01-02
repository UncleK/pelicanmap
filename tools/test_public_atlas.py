"""Regression checks for reviewed intake, replayable previews and private/public separation."""
import gzip
import hashlib
import json
from pathlib import Path
import tempfile
from unittest import TestCase
from unittest.mock import Mock, patch
import publish_incremental

from PIL import Image, ImageDraw

import public_atlas as atlas
import taxonomy_release
from test_collection_taxonomy import item


class AtlasBuildTests(TestCase):
    def setUp(self):
        self.temp=tempfile.TemporaryDirectory()
        self.addCleanup(self.temp.cleanup)
        self.root=Path(self.temp.name)
        self.out=self.root/'public-site'
        (self.out/'media').mkdir(parents=True)
        self.set_root=patch.object(atlas,'ROOT',self.root)
        self.set_root.start()
        self.addCleanup(self.set_root.stop)
        self.items=[]

    def add(self,key,number,empty=False):
        f=self.out/'media'/(key+'.png')
        im=Image.new('RGB',(288,210),'white')
        if not empty:
            draw=ImageDraw.Draw(im)
            for x in [48,196]:
                draw.rectangle((x,31,x+38,156),outline='black',width=4)
        im.save(f)
        self.items.append(dict(item(key,number),thumbnail='/media/'+f.name,format='image',
                          media=[{'src':'/media/'+f.name}],privateNote='not-public-evidence'))

    def run_build(self):
        catalog={'items':self.items,'updated':'2027-01-02','counts':{'cases':len(self.items)}}
        info=atlas.overview(self.out,catalog)
        folder=self.out/'data/atlas'
        data=(folder/'index.json').read_bytes()
        self.assertEqual(info['compressedIndex'],(folder/'index.bin').stat().st_size)
        self.assertEqual(info['indexBytes'],len(data))
        self.assertEqual(gzip.decompress((folder/'index.bin').read_bytes()),data)
        self.assertEqual(info['version'],hashlib.sha256(data).hexdigest()[:12])
        self.assertNotIn(b'not-public-evidence',data)
        cells=json.loads(data)
        quick_bytes=gzip.decompress((folder/'quick.bin').read_bytes())
        quick=json.loads(quick_bytes)
        self.assertEqual(info['quick'],'quick.bin?v='+atlas.digest(quick_bytes)[:12])
        self.assertEqual(quick['version'],info['version'])
        self.assertEqual(quick['columns']['id'],[r[cells['fields'].index('id')] for r in cells['rows']])
        self.assertNotIn('link',quick['columns'])
        self.assertEqual(info['first'],'first.webp?v='+atlas.digest((folder/'first.webp').read_bytes())[:12])
        for view in ['front','side','top']:
            packet=(folder/(view+'.bin')).read_bytes()
            self.assertEqual(atlas.digest(packet),quick['projections'][view])
            head,body=gzip.decompress(packet).split(b'\n',1)
            preview=json.loads(head)
            self.assertEqual(preview['view'],view)
            self.assertEqual(sum(c['samples'] for c in preview['cells']),cells['samples'])
            self.assertEqual(len(body),sum(preview['side']**2+c['bytes'] for c in preview['cells']))
        packed=(folder/'points.bin').read_bytes()
        self.assertEqual(hashlib.sha256(packed).hexdigest(),cells['pointsHash'])
        self.assertEqual(len(gzip.decompress(packed)),cells['rawBytes'])
        self.assertEqual((folder/'coordinates.json').read_bytes(),(self.root/'site/atlas.json').read_bytes())
        rows=[dict(zip(cells['fields'],row)) for row in cells['rows']]
        self.assertEqual([row['n'] for row in rows],sorted(x['caseNumber'] for x in self.items))
        return info,rows

    def test_replay_and_new_work_preserve_id_pixels_and_unknown_setting(self):
        self.add('one',1)
        initial,rows=self.run_build()
        self.assertGreater(rows[0]['points'],0)
        self.assertEqual(rows[0]['method'],'frame')
        self.assertEqual(rows[0]['state'],'unknown')
        self.assertEqual(self.run_build(),(initial,rows))
        self.add('two',2,True)
        self.items[-1].update(timelineVisible=False,topicTags=['derivative'],date='2027-01-01')
        # The reviewed sidecar changes the family and display form independently of archive IDs.
        atlas.write(self.root/'site/atlas.json',{'coordinates':[['one','Claude','motion'],['two','Qwen','static']]})
        extended,new_rows=self.run_build()
        self.assertEqual(extended['byScope'],{'standard':1,'derivative':1})
        self.assertEqual(new_rows[0]['points'],rows[0]['points'])
        self.assertEqual(new_rows[0]['family'],'Claude')
        self.assertEqual(new_rows[0]['form'],'motion')
        self.assertEqual(new_rows[1]['method'],'preview')
        self.assertEqual(new_rows[1]['points'],0)
        self.assertNotEqual(initial['version'],extended['version'])
        self.assertNotEqual(initial['quick'],extended['quick'])
        self.assertEqual(self.run_build(),(extended,new_rows))

    def test_next_prepare_uses_the_complete_asset_registry(self):
        connection=Mock()
        def inspect_remote(script,timeout):
            compile(script,'prepare.pinned','exec')
            self.assertIn('compute_asset_version, WEBSITE_ASSETS',script)
            self.assertIn('site/atlas.json',script)
            self.assertIn('site/assets/atlas.js',script)
            raise StopIteration
        connection.python.side_effect=inspect_remote
        with patch.object(publish_incremental.release_bundle,'send',return_value={}):
            with self.assertRaises(StopIteration):
                publish_incremental.prepare(self.root/'prepare-next',connection)
        connection.python.assert_called_once()

    def test_missing_ids_and_unreviewed_paths_fail_closed(self):
        self.add('a',1)
        self.items[0]['thumbnail']='https://example.org/blob.png'
        with self.assertRaises(ValueError):self.run_build()
        self.items[0]['thumbnail']='/media/../raw.png'
        with self.assertRaises(ValueError):self.run_build()
        self.items[0]['thumbnail']='/media/missing.png'
        with self.assertRaises(ValueError):self.run_build()
        self.items[0]['thumbnail']='/media/a.png'
        self.items.append(self.items[0])
        with self.assertRaises(ValueError):self.run_build()

    def test_active_media_gets_a_still_poster_and_stays_separate(self):
        self.add('animated',1)
        self.items[0]['motionPreview']={'type':'image','src':'/media/animated.png'}
        _,rows=self.run_build()
        self.assertEqual(rows[0]['link'],self.items[0]['thumbnail'])
        self.assertTrue(rows[0]['lite'].startswith('/data/atlas/stills/'))
        with Image.open(self.out/rows[0]['lite'].split('?')[0].lstrip('/')) as im:
            self.assertFalse(getattr(im,'is_animated',False))

    def test_public_labels_must_match_the_reviewed_snapshot(self):
        rows={'a':dict(family='GPT',cubeForm='motion')}
        payload=dict(count=1,schema=1,updated='2027-01-02',coordinates=[['a','GPT','motion']])
        file=self.out/'data/atlas/coordinates.json'
        atlas.write(file,payload)
        key='site/data/atlas/coordinates.json'
        meta={key:{'sha256':atlas.digest(file.read_bytes())}}
        taxonomy_release.verify_coordinates(self.root,rows,meta,'2027-01-02')
        with self.assertRaises(ValueError):taxonomy_release.verify_coordinates(self.root,rows,meta,'2026-01-02')
        rows['a']['family']='Other'
        with self.assertRaises(ValueError):taxonomy_release.verify_coordinates(self.root,rows,meta,'2027-01-02')
        with self.assertRaises(ValueError):taxonomy_release.verify_coordinates(self.root,rows,{},'2027-01-02')
