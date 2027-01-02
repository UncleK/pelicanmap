import io
import json
from pathlib import Path
import tarfile
import tempfile
import unittest

import release_delta as delta


class ReleaseDeltaTests(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory()
        self.root = Path(self.temp.name)
        self.previous = self.root / 'old'
        for name, data in {'site/data/catalog.json': '{"items":[{"id":"old"}]}',
                           'site/media/unchanged.mp4': 'large unchanged original',
                           'site/media/replaced.svg': 'old SVG',
                           'site/specimens/old/index.html': 'obsolete page',
                           'demos/demos/animation/index.html': 'old animation',
                           'runtime/server.mjs': 'old API'}.items():
            self.write(self.previous / name, data)
        self.baseline = delta.inventory(self.previous)
        self.source = self.root / 'workspace'
        for name, data in {'public-site/data/catalog.json': '{"items":[{"id":"old"},{"id":"new"}]}',
                           'public-site/media/unchanged.mp4': 'large unchanged original',
                           'public-site/media/replaced.svg': 'reviewed new SVG',
                           'public-site/media/new.mp4': 'new reviewed recording',
                           'public-demos/demos/animation/index.html': 'new reviewed animation',
                           'pelican-web/repos/pedalican.zip': 'preserved source ZIP',
                           'deploy-build/server.mjs': 'new API',
                           'deploy-build/removed-public-pages.json': '["specimens/old/index.html"]'}.items():
            self.write(self.source / name, data)
        self.archive = self.root / 'update.tar.gz'
        delta.package(self.source, self.baseline, self.archive)

    def tearDown(self):
        self.temp.cleanup()

    @staticmethod
    def write(path, data):
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_text(data, encoding='utf8')

    def test_only_changes_are_uploaded_and_previous_originals_survive(self):
        with tarfile.open(self.archive) as archive:
            self.assertNotIn('site/media/unchanged.mp4', archive.getnames())
        target = self.root / 'new'
        delta.apply(self.archive, self.previous, target)
        self.assertEqual((target/'site/media/new.mp4').read_text(), 'new reviewed recording')
        self.assertEqual((target/'site/media/replaced.svg').read_text(), 'reviewed new SVG')
        self.assertEqual((self.previous/'site/media/replaced.svg').read_text(), 'old SVG')
        self.assertEqual((target/'site/media/unchanged.mp4').read_text(), 'large unchanged original')
        self.assertFalse((target/'site/specimens/old/index.html').exists())

    def test_changed_baseline_is_rejected_before_creating_release(self):
        self.write(self.previous/'site/media/unchanged.mp4', 'parallel publication')
        with self.assertRaisesRegex(ValueError, 'baseline changed'):
            delta.apply(self.archive, self.previous, self.root/'new')
        self.assertFalse((self.root/'new').exists())

    def test_archive_index_rejects_duplicate_and_unlisted_files(self):
        for extra,reason in [('site/media/replaced.svg','unique regular'),('site/index.html','reviewed file manifest')]:
            bad=self.root/'extra.tar.gz'
            with tarfile.open(self.archive) as original, tarfile.open(bad,'w:gz') as output:
                for info in original.getmembers():
                    output.addfile(info,original.extractfile(info))
                output.addfile(tarfile.TarInfo(extra))
            with self.assertRaisesRegex(ValueError,reason):
                delta.apply(bad,self.previous,self.root/'new')
            self.assertFalse((self.root/'new').exists())

    def test_candidate_uses_tar_entries_without_repeated_name_scans(self):
        from unittest.mock import patch
        with patch.object(tarfile.TarFile,'getmember',side_effect=AssertionError('unexpected linear lookup')):
            result=delta.apply(self.archive,self.previous,self.root/'new')
        self.assertEqual(result['verifiedFiles'],result['changedFiles'])

    def test_unchanged_files_share_storage_and_replacements_preserve_rollback(self):
        target = self.root/'new'
        result = delta.apply(self.archive, self.previous, target)
        self.assertEqual((target/'site/media/unchanged.mp4').stat().st_ino,
                         (self.previous/'site/media/unchanged.mp4').stat().st_ino)
        self.assertNotEqual((target/'site/media/replaced.svg').stat().st_ino,
                            (self.previous/'site/media/replaced.svg').stat().st_ino)
        self.assertGreater(result['reusedFiles'], 0)

    def test_cached_baseline_rejects_modified_inherited_files(self):
        cache = self.root/'cache'
        self.assertEqual(delta.cached_inventory(self.previous, cache), self.baseline)
        self.write(self.previous/'site/media/unchanged.mp4', 'parallel modification')
        with self.assertRaisesRegex(ValueError, 'baseline changed'):
            delta.apply(self.archive, self.previous, self.root/'new', cache_dir=cache)
        self.assertFalse((self.root/'new').exists())

    def test_content_only_package_reuses_installed_runtime(self):
        delta.package(self.source, self.baseline, self.archive, include_runtime=False)
        with tarfile.open(self.archive) as archive:
            self.assertNotIn('runtime/server.mjs', archive.getnames())
        delta.apply(self.archive, self.previous, self.root/'new', cache_dir=self.root/'cache')
        self.assertEqual((self.root/'new/runtime/server.mjs').read_text(), 'old API')
        self.assertEqual(delta.cached_inventory(self.root/'new', self.root/'cache')['release'], 'new')

    def test_missing_local_old_media_is_retained_without_deleting_it(self):
        (self.source/'public-site/media/unchanged.mp4').unlink()
        delta.package(self.source, self.baseline, self.archive)
        delta.apply(self.archive, self.previous, self.root/'new')
        self.assertTrue((self.root/'new/site/media/unchanged.mp4').is_file())

    def test_removing_a_live_id_or_media_is_rejected(self):
        self.write(self.source/'public-site/data/catalog.json', '{"items":[{"id":"new"}]}')
        with self.assertRaisesRegex(ValueError, 'Live catalog IDs'):
            delta.package(self.source, self.baseline, self.archive)
        self.write(self.source/'public-site/data/catalog.json', '{"items":[{"id":"old"}]}')
        self.write(self.source/'deploy-build/removed-public-pages.json', '["media/unchanged.mp4"]')
        with self.assertRaisesRegex(ValueError, 'removed specimen pages'):
            delta.package(self.source, self.baseline, self.archive)

    def test_unlisted_or_tampered_payload_is_rejected(self):
        bad = self.root/'bad.tar.gz'
        with tarfile.open(self.archive) as original, tarfile.open(bad, 'w:gz') as output:
            for member in original.getmembers():
                data = original.extractfile(member).read()
                if member.name == 'site/media/new.mp4':
                    data = b'tampered'
                    member.size = len(data)
                output.addfile(member, io.BytesIO(data))
        with self.assertRaisesRegex(ValueError, 'Uploaded file hash'):
            delta.apply(bad, self.previous, self.root/'new')
        self.assertFalse((self.root/'new').exists())

    def test_traversal_paths_are_rejected(self):
        for path in ['../private/key', '/site/media/a', 'site/../../key', 'site\\media\\a', 'demos/media/a']:
            with self.assertRaises(ValueError):
                delta.relative_path(path)

    def test_metadata_corrections_are_checked_but_derived_number_changes_are_not(self):
        self.write(self.source/'public-site/data/catalog.json',
                   '{"items":[{"id":"old","caseNumber":9},{"id":"new"}]}')
        delta.package(self.source, self.baseline, self.archive)
        with tarfile.open(self.archive) as archive:
            self.assertEqual(json.load(archive.extractfile(delta.MANIFEST))['affectedRecords'], ['new'])
        self.write(self.source/'public-site/data/catalog.json',
                   '{"items":[{"id":"old","title":"corrected attribution"},{"id":"new"}]}')
        delta.package(self.source, self.baseline, self.archive)
        with tarfile.open(self.archive) as archive:
            self.assertEqual(json.load(archive.extractfile(delta.MANIFEST))['affectedRecords'], ['new', 'old'])


if __name__ == '__main__':
    unittest.main()
