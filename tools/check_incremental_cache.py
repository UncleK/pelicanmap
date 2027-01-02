"""Check stable public entry URLs, so a fresh versioned URL cannot hide stale CDN data."""
import argparse
import json
from pathlib import Path
import tarfile
import urllib.error
import urllib.request

from check_delta_release import check_live_bytes, read_complete

BASE = 'https://pelicanmap.aveniqa.com'
ENTRIES = ('index.html', 'en/index.html', 'data/catalog.json', 'en/data/catalog.json',
           'data/catalog.csv', 'en/data/catalog.csv', 'llms.txt', 'en/llms.txt',
           'ru/data/catalog.json', 'ru/data/catalog.csv',
           'pt-BR/data/catalog.json', 'pt-BR/data/catalog.csv',
           'index.md', 'en/index.md', 'openapi.json', 'feed.xml', 'en/feed.xml', 'sitemap.xml',
           'ru/index.html', 'pt-BR/index.html', 'ru/index.md', 'pt-BR/index.md',
           'about/index.html', 'en/about/index.html', 'ru/about/index.html', 'pt-BR/about/index.html',
           'sources/index.html', 'en/sources/index.html', 'ru/sources/index.html', 'pt-BR/sources/index.html',
           'ru/llms.txt', 'pt-BR/llms.txt', 'ru/feed.xml', 'pt-BR/feed.xml',
           'data/atlas/coordinates.json', '.well-known/agent-card.json')


def check_cache(archive):
    with tarfile.open(archive) as source:
        manifest = json.load(source.extractfile('release-delta.json'))
    checked, stale = [], []
    for name in ENTRIES:
        key = 'site/'+name
        if key not in manifest['changed']:
            continue
        path = name.removesuffix('index.html') if name.endswith('index.html') else name
        url = BASE+'/'+path
        headers = {}
        try:
            request = urllib.request.Request(url, headers={'User-Agent': 'PelicanMap-Canonical-Verify/1.0'})
            data, response_headers = read_complete(request)
            headers = {key: response_headers.get(key) for key in ['CF-Cache-Status', 'Age', 'Cache-Control']}
            check_live_bytes(key, data, manifest['changed'][key])
            checked.append({'url': url, 'headers': headers})
        except (ValueError, urllib.error.HTTPError) as error:
            stale.append({'url': url, 'error': str(error), 'headers': headers})
    return {'status': 'passed' if not stale else 'cache-refresh-required', 'checked': checked, 'stale': stale}


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('archive', type=Path)
    args = parser.parse_args()
    result = check_cache(args.archive)
    print(json.dumps(result, ensure_ascii=False, indent=2))
    raise SystemExit(bool(result['stale']))
