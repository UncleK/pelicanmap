"""Optional verified media transport. The release gate still receives a complete tar.gz."""
import gzip
import hashlib
import http.client
import json
import os
from pathlib import Path
import re
import shutil
import struct
import subprocess
import tarfile
import tempfile
import time
import zlib

ARCHIVE = 'pelicanmap-update.tar.gz'
VIDEO = re.compile(r'https://video\.twimg\.com/((?:amplify_video|ext_tw_video)/[0-9]{10,22}/vid/(?:avc1/)?[0-9]+x[0-9]+/[A-Za-z0-9_-]+\.mp4(?:\?tag=[0-9]+)?)')


def matches(path, item):
    if not path.is_file() or path.stat().st_size != item['size']:
        return False
    with path.open('rb') as f:
        return hashlib.file_digest(f, 'sha256').hexdigest() == item['sha256']


def fetch(item, dest):
    match = VIDEO.fullmatch(item['url'])
    if not match or not 0 < item['size'] <= 2**31:
        raise ValueError('Source not eligible')
    conn = http.client.HTTPSConnection('video.twimg.com', timeout=15)
    try:
        conn.request('GET', '/' + match[1], headers={'Accept-Encoding': 'identity'})
        response = conn.getresponse()
        if response.status != 200 or int(response.getheader('Content-Length', '-1')) != item['size']:
            raise ValueError('Unexpected source response')
        deadline = time.monotonic() + 90
        with dest.open('wb') as out:
            while chunk := response.read(1024 * 1024):
                out.write(chunk)
                if time.monotonic() > deadline or out.tell() > item['size']:
                    raise ValueError('Source bound exceeded')
    finally:
        conn.close()


def render(item, source, dest):
    args = ['ffmpeg', '-y', '-nostdin', '-v', 'error', '-xerror', '-protocol_whitelist', 'file',
            '-threads', '2', '-f', 'mp4']
    if item['kind'] == 'poster':
        at = float(item['time'])
        if not 0 <= at <= 3600:
            raise ValueError('Invalid poster time')
        args += ['-ss', str(at), '-i', source.name, '-frames:v', '1', '-vf', 'scale=960:-1',
                 '-f', 'image2pipe', '-vcodec', 'mjpeg', '-']
    else:
        x, y, w, h = item['box']
        start, end = item['frames']
        if not all(type(i) is int and 0 <= i <= 65536 for i in (x,y,w,h,start,end)) or not (
                start < end and 0 < w <= 8192 and 0 < h <= 8192):
            raise ValueError('Invalid panel')
        vf = f'trim=start_frame={start}:end_frame={end},crop={w}:{h}:{x}:{y},setpts=PTS-STARTPTS'
        args += ['-i', source.name, '-vf', vf, '-an', '-c:v', 'libx264', '-threads', '3',
                 '-preset', 'fast', '-qp', '0', '-colorspace', 'bt709', '-video_track_timescale',
                 '15360', '-movflags', '+faststart', '-f', 'mp4', '-fs', str(item['size'] + 2**20), dest.name]
    # Only validated inputs in an isolated directory, no production credentials.
    opts = dict(user='nobody', group='nogroup', extra_groups=[]) if os.getuid() == 0 else {}
    source.chmod(0o644)
    source.parent.chmod(0o711)
    if opts and item['kind'] == 'panel':
        import pwd
        dest.touch()
        os.chown(dest, pwd.getpwnam('nobody').pw_uid, -1)
    with (dest.open('wb') if item['kind'] == 'poster' else open(os.devnull,'wb')) as output:
        subprocess.run(args, cwd=source.parent, env={'PATH': '/usr/bin:/bin'}, stdout=output,
                       stderr=subprocess.DEVNULL, check=True, timeout=180, **opts)



def copy_bytes(src, out, size):
    if size < 0:
        raise ValueError('Invalid transport offset')
    while size:
        data = src.read(min(size, 1024 * 1024))
        if not data:
            raise EOFError('Truncated package')
        out.write(data)
        size -= len(data)


def stored_member(src, out, size):
    """RFC 1952 with stored DEFLATE blocks, identical across zlib and zlib-ng."""
    out.write(b'\x1f\x8b\x08\0\0\0\0\0\0\xff')
    crc, left = 0, size
    while left:
        n = min(65535, left)
        block = src.read(n)
        if len(block) != n:
            raise EOFError('Short media')
        left -= n
        out.write(struct.pack('<BHH', int(not left), n, 65535-n))
        out.write(block)
        crc = zlib.crc32(block, crc)
    out.write(struct.pack('<II', crc, size))


def recipes(review):
    rows = {}
    for case in review['cases']:
        for media in case.get('media', []):
            name = media.get('filename', '')
            url = media.get('url', '')
            if not name.endswith('.mp4') or not VIDEO.fullmatch(url):
                continue
            panel = media.get('reviewedVideoPanel')
            if panel:
                row = dict(kind='panel', source=panel['sourceSha256'], box=panel['box'], frames=panel['frames'])
            else:
                row = dict(kind='original', url=url)
            rows[name] = dict(row, sha256=media['sha256'])
            if media.get('frameTime') is not None:
                rows[name[:-4]+'-poster.jpg'] = dict(kind='poster', source=media['sha256'], time=media['frameTime'])
    return rows


def prepare(batch):
    """Before local gates, split the same tar stream into independent gzip members."""
    plan = batch/'media-transport.json'
    plan.unlink(missing_ok=True)
    rows = recipes(json.loads((batch/'reviewed-manifest.json').read_text(encoding='utf8')))
    if not rows:
        return
    archive = batch/ARCHIVE
    with tarfile.open(archive, 'r:gz') as tar:
        members = [m for m in tar if m.isfile() and m.name.startswith('site/media/collected/')
                   and Path(m.name).name in rows and 0 < m.size <= 2**31]
        changed = json.load(tar.extractfile('release-delta.json'))['changed']
    if sum(m.size for m in members) < 1024**2:
        return
    tasks = []
    with tempfile.TemporaryDirectory(dir=batch) as tmp:
        new = Path(tmp)/ARCHIVE
        with gzip.open(archive, 'rb') as src, new.open('wb') as out:
            for m in members:
                name = Path(m.name).name
                sha = changed[m.name]['sha256']
                if sha != rows[name].get('sha256', sha):
                    continue
                with gzip.GzipFile('', 'wb', 3, out, mtime=0) as part:
                    copy_bytes(src, part, m.offset_data-src.tell())
                start = out.tell()
                stored_member(src, out, m.size)
                tasks.append(dict(rows[name], sha256=sha, size=m.size, start=start, stop=out.tell()))
            with gzip.GzipFile('', 'wb', 3, out, mtime=0) as part:
                shutil.copyfileobj(src, part, 1024**2)
        if tasks:
            new.replace(archive)
            plan.write_text(json.dumps(tasks, indent=2)+'\n', encoding='utf8')



BLOCK = 128 * 1024


def signatures(stream, size):
    result = []
    while size:
        block = stream.read(min(BLOCK, size))
        if not block:
            raise EOFError('Truncated panel')
        result.append((block[:24].hex(), hashlib.sha256(block).hexdigest()))
        size -= len(block)
    return result


def reuse_blocks(candidate, partial, row):
    """An encoder revision may shift MP4 packets. Anchors locate, SHA-256 decides."""
    missing = []
    with candidate.open('rb') as src, partial.open('wb') as out:
        out.truncate(row['size'])
        for i, (anchor, digest) in enumerate(row['blocks']):
            pos = i * BLOCK
            length = min(BLOCK, row['size']-pos)
            start = max(0, pos-65536)
            src.seek(start)
            offset = src.read(pos-start+65536+24).find(bytes.fromhex(anchor))
            if offset >= 0:
                src.seek(start+offset)
                block = src.read(length)
                if hashlib.sha256(block).hexdigest() == digest:
                    out.seek(pos)
                    out.write(block)
                    continue
            missing.append(i)
    return missing


def patch(stage, row, missing):
    key = row['sha256']
    if not re.fullmatch('[0-9a-f]{64}', key):
        raise ValueError('Invalid digest')
    cache = stage/'verified-media'
    partial = cache/(key+'.partial')
    with partial.open('r+b') as out, (stage/(key+'.fix')).open('rb') as src:
        for i in missing:
            out.seek(i*BLOCK)
            copy_bytes(src, out, min(BLOCK, row['size']-i*BLOCK))
    if matches(partial, row):
        partial.replace(cache/key)
        return True
    return False


def obtain(stage, tasks, expected):
    if matches(stage/ARCHIVE, dict(size=expected['bytes'], sha256=expected['sha256'])):
        return None, None
    cache = stage/'verified-media'
    cache.mkdir(mode=0o700, exist_ok=True)
    results = {}
    repairs = {}
    for kind in ('original', 'panel', 'poster'):
        for row in tasks:
            if row['kind'] != kind:
                continue
            key = row['sha256']
            if not re.fullmatch('[0-9a-f]{64}', key):
                raise ValueError('Invalid digest')
            path = cache/key
            if matches(path, row):
                results.setdefault(key, 'cached')
                continue
            with tempfile.TemporaryDirectory(dir=cache) as temp:
                dest = Path(temp)/'result'
                try:
                    if kind == 'original':
                        fetch(row, dest)
                    else:
                        parent = row['source']
                        if results.get(parent) not in ('original', 'panel', 'cached'):
                            results[key] = 'missing-parent'
                            continue
                        source = Path(temp)/'input.mp4'
                        os.link(cache/parent, source)
                        previous = cache/(key+'.partial')
                        if kind == 'panel' and previous.is_file() and previous.stat().st_size == row['size']:
                            # Resume an interrupted repair. Recheck every block before accepting it.
                            previous.replace(dest)
                        else:
                            render(row, source, dest)
                    if matches(dest, row):
                        dest.replace(path)
                        results[key] = kind
                    else:
                        results[key] = 'digest-mismatch'
                        if kind == 'panel' and row.get('blocks'):
                            missing = reuse_blocks(dest, cache/(key+'.partial'), row)
                            if len(missing) < len(row['blocks']):
                                repairs[key] = missing
                except Exception as exc:
                    results[key] = type(exc).__name__
    return results, repairs


def assemble(stage, tasks, expected):
    target = stage/(ARCHIVE+'.assembling')
    try:
        with target.open('wb') as out, (stage/'inline.bin').open('rb') as src:
            for row in tasks:
                copy_bytes(src, out, row['start']-out.tell())
                key = row['sha256']
                if not re.fullmatch('[0-9a-f]{64}', key):
                    raise ValueError('Invalid digest')
                if row.get('inline'):
                    copy_bytes(src, out, row['stop']-row['start'])
                elif row['upload']:
                    with (stage/(key+'.part')).open('rb') as part:
                        copy_bytes(part, out, row['stop']-row['start'])
                else:
                    with (stage/'verified-media'/key).open('rb') as raw:
                        stored_member(raw, out, row['size'])
                if out.tell() != row['stop']:
                    raise ValueError('Invalid segment')
            shutil.copyfileobj(src, out, 1024**2)
        if not matches(target, dict(size=expected['bytes'], sha256=expected['sha256'])):
            raise ValueError('Reconstructed package digest mismatch')
        target.replace(stage/ARCHIVE)
        # The verified package now supplies retries. Keep no second copy of its media.
        for row in tasks:
            key = row['sha256']
            for path in (stage/(key+'.part'), stage/(key+'.fix'), stage/'verified-media'/key,
                         stage/'verified-media'/(key+'.partial'), stage/'inline.bin'):
                try:
                    path.unlink(missing_ok=True)
                except OSError:
                    pass  # A housekeeping error must not trigger a second upload.
        return True
    finally:
        target.unlink(missing_ok=True)


def transfer(connection, batch, stage, expected):
    """Fallback parts are slices of the approved archive, never a fresh local render."""
    plan = batch/'media-transport.json'
    if not plan.exists():
        return False
    report = {'packageBytes': expected['bytes'], 'uploadedPayloadBytes': 0}
    try:
        tasks = json.loads(plan.read_text(encoding='utf8'))
        if not re.fullmatch('/tmp/pelicanmap-incremental-[a-f0-9]{32}', stage):
            raise ValueError('Unexpected stage')
        helper = Path(__file__).read_text(encoding='utf8')
        def remote(call, timeout):
            script = helper + f'\nstage = Path({stage!r})\ntasks = {tasks!r}\nprint(json.dumps({call}))'
            return connection.python(script, timeout=timeout)

        with (batch/ARCHIVE).open('rb') as archive:
            for row in tasks:
                if row['kind'] == 'panel':
                    archive.seek(row['start'])
                    with gzip.GzipFile(fileobj=archive, mode='rb') as src:
                        row['blocks'] = signatures(src, row['size'])
        results, repairs = remote(f'obtain(stage, tasks, {expected!r})', 120 + 200*len(tasks))
        if results is None:
            report['status'] = 'verified-reuse'
            return True
        for row in tasks:
            row.pop('blocks', None)
        report['results'] = results
        report['patchBytes'] = 0
        sent = set()
        with tempfile.TemporaryDirectory(dir=batch) as tmp, (batch/ARCHIVE).open('rb') as archive:
            inline = Path(tmp)/'inline.bin'
            with inline.open('wb') as out:
                for row in tasks:
                    copy_bytes(archive, out, row['start']-archive.tell())
                    key = row['sha256']
                    if not re.fullmatch('[0-9a-f]{64}', key):
                        raise ValueError('Invalid digest')
                    if key in repairs:
                        missing = repairs.pop(key)
                        fix = Path(tmp)/(key+'.fix')
                        with fix.open('wb') as patch_out, gzip.GzipFile(fileobj=archive, mode='rb') as src:
                            for i in missing:
                                src.seek(i*BLOCK)
                                copy_bytes(src, patch_out, min(BLOCK, row['size']-i*BLOCK))
                        archive.seek(row['start'])
                        connection.upload(fix, stage+'/'+fix.name)
                        report['patchBytes'] += fix.stat().st_size
                        report['uploadedPayloadBytes'] += fix.stat().st_size
                        if remote(f'patch(stage, {row!r}, {missing!r})', 90):
                            results[key] = 'patched'
                    row['upload'] = results[key] not in ('cached','original','panel','poster','patched')
                    row['inline'] = row['upload'] and row['size'] < 256 * 1024
                    if row['inline']:
                        copy_bytes(archive, out, row['stop']-row['start'])
                    elif row['upload'] and key not in sent:
                        part = Path(tmp)/(key+'.part')
                        with part.open('wb') as chunk:
                            copy_bytes(archive, chunk, row['stop']-row['start'])
                        connection.upload(part, stage+'/'+part.name)
                        report['uploadedPayloadBytes'] += part.stat().st_size
                        sent.add(key)
                    archive.seek(row['stop'])
                shutil.copyfileobj(archive, out, 1024**2)
            connection.upload(inline, stage+'/'+inline.name)
            report['uploadedPayloadBytes'] += inline.stat().st_size
        if remote(f'assemble(stage, tasks, {expected!r})', 240) is not True:
            raise ValueError('Assembly failed')
        report['status'] = 'verified'
        return True
    except Exception as exc:
        report.update(status='full-upload-required', reason=type(exc).__name__)
        return False
    finally:
        (batch/'media-transfer-report.json').write_text(json.dumps(report, indent=2)+'\n', encoding='utf8')


def upload_parts(connection, source, destination):
    """Bound slow SSH transfers and retry only the failed 6 MiB part."""
    from concurrent.futures import ThreadPoolExecutor
    size = 6 * 1024**2
    count = (source.stat().st_size + size - 1) // size
    if not re.fullmatch(r'/tmp/pelicanmap-incremental-[0-9a-f]{32}/[a-z0-9.-]+', destination):
        raise ValueError('Unexpected upload path')
    with tempfile.TemporaryDirectory(dir=source.parent) as tmp:
        def send(index):
            suffix = f'.chunk-{index}'
            chunk = Path(tmp)/(source.name+suffix)
            with source.open('rb') as src:
                src.seek(index*size)
                chunk.write_bytes(src.read(size))
            for attempt in range(3):
                try:
                    connection.upload(chunk, destination+suffix)
                    break
                except (RuntimeError, subprocess.TimeoutExpired):
                    if attempt == 2:
                        raise
                    time.sleep(2**attempt)
            chunk.unlink()

        with ThreadPoolExecutor(max_workers=3) as pool:
            list(pool.map(send, range(count)))
    script = f"""from pathlib import Path
import shutil
target = Path({destination!r})
parts = [Path(str(target)+'.chunk-'+str(i)) for i in range({count})]
with target.with_suffix('.joining').open('wb') as out:
    for part in parts:
        with part.open('rb') as src:
            shutil.copyfileobj(src, out, 1024**2)
if target.with_suffix('.joining').stat().st_size != {source.stat().st_size}:
    raise ValueError('Incomplete upload')
target.with_suffix('.joining').replace(target)
for part in parts:
    part.unlink()
print('true')"""
    if connection.python(script, timeout=180) is not True:
        raise RuntimeError('Upload assembly failed')
