"""Archive public X evidence. Group exact URLs before fetching bytes, never infer authorship."""
import argparse
from collections import defaultdict
from concurrent.futures import ThreadPoolExecutor
from email.utils import parsedate_to_datetime
from hashlib import sha256
import json
import os
from pathlib import Path
import re
import shutil
import tempfile
import time

import requests
from media_transport import VIDEO

PHOTO = re.compile(r'https://pbs\.twimg\.com/media/[A-Za-z0-9_-]+\.(jpg|jpeg|webp|png)(?:\?name=orig)?')
CHUNK = 2**20
LIMIT = 2**31


def digest(path):
    import hashlib
    with path.open('rb') as src:
        return hashlib.file_digest(src, 'sha256').hexdigest()


def save(path, data):
    with tempfile.NamedTemporaryFile(dir=path.parent, delete=False) as stream:
        tmp = Path(stream.name)
        stream.write(data)
    tmp.replace(path)


def copy_original(src, dest, expected):
    """Only expose a complete original, even if collection is interrupted."""
    if not dest.exists():
        with tempfile.NamedTemporaryFile(dir=dest.parent, delete=False) as stream:
            temp = Path(stream.name)
        try:
            shutil.copyfile(src, temp)
            if digest(temp) != expected:
                raise OSError('Local copy mismatch')
            try:
                if os.name == 'nt':
                    temp.rename(dest)  # Windows refuses to overwrite an existing name.
                else:
                    dest.hardlink_to(temp)
            except FileExistsError:
                pass
        finally:
            temp.unlink(missing_ok=True)
    if digest(dest) != expected:
        raise ValueError('Conflicting local original')


def request(url, headers=None):
    return requests.get(url, headers={'Accept-Encoding': 'identity', **(headers or {})},
                        allow_redirects=False, timeout=(10, 45), stream=True)


def full(response, out):
    if response.status_code != 200:
        raise ValueError('Expected full response')
    size = response.headers.get('Content-Length')
    if size and not 0 < int(size) <= LIMIT:
        raise ValueError('Invalid source size')
    for chunk in response.iter_content(256 * 1024):
        if out.tell() + len(chunk) > LIMIT:
            raise ValueError('Source too large')
        out.write(chunk)
    if not out.tell() or (size and out.tell() != int(size)):
        raise ValueError('Incomplete download')


def validator(headers):
    etag = headers.get('ETag', '')
    if etag:
        return ('ETag', etag) if re.fullmatch(r'"[^"\r\n]+"', etag) else (None, None)
    # A CDN may omit ETag. Only use a Last-Modified date that is old enough
    # to distinguish same-second edits, and require it on every response.
    try:
        modified = headers['Last-Modified']
        age = parsedate_to_datetime(headers['Date']) - parsedate_to_datetime(modified)
        if age.total_seconds() >= 60:
            return 'Last-Modified', modified
    except (TypeError, ValueError, KeyError, OverflowError):
        pass
    return None, None


def fetch(url, target, parts):
    # A normal GET also serves as discovery. Keep that stream for small or
    # unversioned files; only split immutable, range-capable MP4 responses.
    with request(url) as response:
        size = int(response.headers.get('Content-Length', '0'))
        field, version = validator(response.headers)
        if not (response.status_code == 200 and VIDEO.fullmatch(url) and 8*CHUNK <= size <= LIMIT
                and response.headers.get('Accept-Ranges') == 'bytes'
                and field):
            with target.open('wb') as out:
                full(response, out)
            return 'full'
    cache = target.parent/'.source-parts'/sha256(f'{url}\n{version}\n{size}'.encode()).hexdigest()
    cache.mkdir(parents=True, exist_ok=True)

    def piece(start):
        end = min(start+CHUNK, size)-1
        path = cache/str(start)
        proof = path.with_suffix('.sha256')
        if (path.is_file() and path.stat().st_size == end-start+1 and proof.is_file()
                and digest(path) == proof.read_text(encoding='ascii')):
            return path
        for attempt in range(3):
            try:
                with request(url, {'Range': f'bytes={start}-{end}', 'If-Range': version}) as reply:
                    if (reply.status_code != 206 or reply.headers.get(field) != version
                            or reply.headers.get('Content-Range') != f'bytes {start}-{end}/{size}'):
                        raise ValueError('Source or range changed')
                    data = reply.raw.read(end-start+2)
                    if len(data) != end-start+1:
                        raise OSError('Short range')
                    save(path, data)
                    save(proof, sha256(data).hexdigest().encode())
                    return path
            except (requests.RequestException, OSError):
                if attempt == 2:
                    raise
                time.sleep(attempt+1)

    try:
        with target.open('wb') as out:
            for path in parts.map(piece, range(0, size, CHUNK)):
                with path.open('rb') as src:
                    shutil.copyfileobj(src, out)
            if out.tell() != size:
                raise ValueError('Incomplete range set')
    except ValueError:
        with request(url) as response, target.open('wb') as out:
            full(response, out)
        return 'full-fallback'
    for path in cache.iterdir():
        if re.fullmatch(r'[0-9]+(?:\.sha256)?', path.name):
            path.unlink()
    cache.rmdir()
    return 'ranges'


def collect(batch, ids, posts_only=False):
    groups = defaultdict(list)
    errors = {}
    posts = {}
    for_id = list(dict.fromkeys(ids))
    if not for_id or any(not re.fullmatch('[0-9]{10,22}', i) for i in for_id):
        raise ValueError('Expected X status IDs')

    def post(i):
        path = batch/(i+'.json')
        try:
            if not path.exists():
                with request('https://api.fxtwitter.com/i/status/'+i) as r:
                    if r.status_code != 200 or str(r.json()['tweet']['id']) != i:
                        raise ValueError('Unverified post')
                    save(path, r.content)
            t = json.loads(path.read_bytes())['tweet']
            if str(t['id']) != i:
                raise ValueError('Wrong status')
            return i, t
        except Exception as exc:
            errors[i] = type(exc).__name__
            return i, None

    with ThreadPoolExecutor(5) as pool:
        for i, t in pool.map(post, for_id):
            if not t:
                continue
            posts[i] = digest(batch/(i+'.json'))
            media = t.get('media') or {}
            rows = media.get('all', []) if isinstance(media, dict) else None
            if not isinstance(rows, list):
                errors[i] = 'Invalid media list'
                continue
            for j, row in enumerate(rows):
                url = row.get('url') if isinstance(row, dict) else None
                if not isinstance(url, str) or not (PHOTO.fullmatch(url) or VIDEO.fullmatch(url)):
                    errors[f'{i}-{j}'] = 'Review unsupported URL separately'
                    continue
                groups[url].append(f"{i}-{j}."+url.split('?')[0].rsplit('.',1)[1])
    if posts_only:
        return dict(posts=posts, errors=errors, groups=groups)

    def asset(item):
        url, names = item
        key = sha256(url.encode()).hexdigest()
        receipt = batch/(key+'.source.json')
        target = batch/names[0]
        try:
            saved = json.loads(receipt.read_bytes()) if receipt.exists() else {}
            previous = [n for n in saved.get('files', []) if saved.get('url') == url
                        and isinstance(n, str) and re.fullmatch(r'[0-9]{10,22}-[0-9]+\.(?:jpg|jpeg|webp|png|mp4)', n)]
            cached = next((batch/n for n in previous if not (batch/n).is_symlink()
                           and (batch/n).is_file() and digest(batch/n) == saved.get('sha256')), None)
            temp = batch/(key+'.transfer')
            if cached is None:
                mode = fetch(url, temp, parts)
                cached = temp
            else:
                mode = 'cached'
            h = digest(cached)
            for name in names:
                copy_original(cached, batch/name, h)
            result = dict(url=url, sha256=h, bytes=target.stat().st_size,
                          files=list(dict.fromkeys(previous+names)), mode=mode)
            save(receipt, json.dumps(result).encode())
            if cached == temp:
                temp.unlink()
            return result
        except Exception as exc:
            errors[names[0]] = type(exc).__name__
            return dict(url=url, files=names, failed=True)

    with ThreadPoolExecutor(6) as parts, ThreadPoolExecutor(3) as pool:
        assets = list(pool.map(asset, groups.items()))
    return dict(posts=posts, errors=errors, assets=assets)


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--batch', type=Path, required=True)
    parser.add_argument('--posts-only', action='store_true')
    parser.add_argument('ids', nargs='+')
    args = parser.parse_args()
    result = collect(args.batch, args.ids, args.posts_only)
    report = args.batch/('x-fetch-'+str(time.time_ns())+'.json')
    save(report, json.dumps(result, ensure_ascii=False, indent=2).encode())
    print(report, len(result['posts']), 'posts, errors:', result['errors'])
    raise SystemExit(bool(result['errors']))
