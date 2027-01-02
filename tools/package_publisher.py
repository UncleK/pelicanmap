import tarfile
from pathlib import Path
ROOT=Path(__file__).resolve().parents[1]
files=['tools/ingestion.py','tools/build_public_site.py','tools/build_english.py','tools/source_layout.py','pelican-web/data.js','site/captures/manifest.json','site/publication-exclusions.json','site/i18n/record-strings.json','site/i18n/records.en.txt']
files += ['tools/ingestion_docs.py','tools/site_identity.py','tools/public_atlas.py','tools/atlas_frames.mjs',
          'site/cube/template.html','site/atlas.json','tools/taxonomy_release.py','tools/collection_taxonomy.py']
files += ['tools/release_retention.py']
files += ['tools/atlas_previews.mjs','site/cube/model.js','site/cube/particles.js','site/cube/labels.js']
files += ['tools/release_delta.py']
files += ['tools/activate_incremental.py']
files += ['tools/check_delta_release.py','tools/check_incremental_cache.py','tools/purge_incremental_cache.py']
files += ['tools/catalog_policy.py','tools/collection_views.py','site/demo-reviews.json']
files += ['tools/motion_restorations.py','site/motion-restorations.json']
files += ['tools/experiment_batches.py','site/experiment-batches.json']
files += ['tools/card_metadata.py']
files += ['tools/model_chronology.py','tools/detail_frames.py','site/model-releases.json','site/detail-frames.json']
files += ['tools/historical_context.py']
files += ['tools/editorial_content.py','tools/seo_geo.py']
files += ['tools/localization.py','tools/build_browse_indexes.mjs','site/i18n/locales.json']
files += ['tools/detail_presentation.py']
files += ['tools/atomic_files.py']
files += ['tools/asset_versions.py']
files += ['tools/content_cache.py','tools/incremental_site.py','tools/verify_release_helpers.py']
files += ['tools/case_policy.py','site/case-reviews.json','site/collecting-policy.json']
files += ['tools/generation_scope.py']
files += ['tools/thumbnail_overrides.py','site/thumbnail-overrides.json']
files += ['tools/record_overrides.py','site/record-overrides.json']
files += ['tools/benchmark_reference.py', 'tools/tihu_benchmark.py', *[str(x.relative_to(ROOT)).replace('\\', '/') for x in (ROOT/'site/benchmarks').iterdir() if x.is_file()]]
files += [str(x.relative_to(ROOT)) for x in (ROOT/'site/assets').iterdir() if x.is_file()]
files += [str(x.relative_to(ROOT)) for x in (ROOT/'site/deploy').iterdir() if x.is_file()]
def publisher_files():
    return [Path(file).as_posix() for file in files]


def main():
    with tarfile.open(ROOT/'deploy-build/pelicanmap-publisher.tar.gz','w:gz') as tar:
        for file in publisher_files():tar.add(ROOT/file,arcname=file)
    print('Publisher package ready')


if __name__ == '__main__':
    main()
