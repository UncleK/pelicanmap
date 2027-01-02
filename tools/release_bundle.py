"""Bundle release controls over SSH. Never change the signed-off payload bytes."""
from hashlib import sha256
import json
from pathlib import Path
import re
import subprocess
import tempfile
import time
from zipfile import ZipFile, ZIP_LZMA

HELPERS = ('release_delta.py', 'activate_incremental.py', 'content_cache.py',
           'verify_release_helpers.py', 'test_release_delta.py', 'test_incremental_activation.py',
           'asset_versions.py')
CONTROL = ('publisher-update.tar.gz', 'additions.json', 'reviewed-manifest.json',
           'review.json', 'gates.json', 'deployment.json')
STAGE = re.compile(r'/tmp/pelicanmap-incremental-[0-9a-f]{32}')


def meta(data):
    return {'bytes': len(data), 'sha256': sha256(data).hexdigest()}


def pack(path, sources, prior=None):
    """For append-only additions reuse the prior JSON array up to its final bracket."""
    plan = {}
    with ZipFile(path, 'w', compression=ZIP_LZMA) as bundle:
        for name, file in sources.items():
            if name not in HELPERS + CONTROL:
                raise ValueError('Unexpected bundle entry')
            data = file.read_bytes()
            row = plan[name] = meta(data)
            if name == 'additions.json' and prior and prior.is_file():
                old = prior.read_bytes().rstrip()
                prefix = old[:-1].rstrip()
                if old.endswith(b']') and len(prefix) > 4096 and data.startswith(prefix):
                    row['prefix'] = meta(prefix)
                    data = data[len(prefix):]
            bundle.writestr(name, data)
    return plan


def restore(stage, state, archive, digest, plan):
    """Executed on the host. Only materialize expected flat names in a private stage."""
    if sha256(archive.read_bytes()).hexdigest() != digest:
        raise ValueError('Corrupt release bundle')
    with ZipFile(archive) as bundle:
        if bundle.namelist() != list(plan):
            raise ValueError('Unexpected bundle contents')
        for name, row in plan.items():
            if name not in HELPERS + CONTROL:
                raise ValueError('Unsafe bundle name')
            data = bundle.read(name)
            if 'prefix' in row:
                old = json.loads(state.read_bytes())
                prefix = json.dumps(old, ensure_ascii=False, indent=2).encode('utf8').rstrip()[:-1].rstrip()
                if meta(prefix) != row['prefix']:
                    raise ValueError('Server additions changed; prepare again')
                data = prefix + data
            if meta(data) != {k: row[k] for k in ('bytes', 'sha256')}:
                raise ValueError('Restored content mismatch: ' + name)
            tmp = stage/(name+'.restoring')
            tmp.write_bytes(data)
            tmp.replace(stage/name)


def retry_transfer(action):
    """Only for an idempotent upload or unpack. Never retry activation here."""
    for attempt in range(3):
        try:
            return action()
        except (RuntimeError, subprocess.TimeoutExpired) as exc:
            if attempt == 2 or (isinstance(exc, RuntimeError) and not any(
                    token in str(exc).lower() for token in
                    ('connection reset', 'connection closed', 'timed out', 'broken pipe'))):
                raise
            time.sleep(2 ** attempt)


def send(connection, stage, tools, batch=None, expected=None):
    """One transfer per phase, including the exact helper sources tested on the host."""
    if not STAGE.fullmatch(stage):
        raise ValueError('Invalid stage')
    files = {n: tools/n for n in HELPERS}
    if batch:
        files.update({n: batch/n for n in CONTROL})
    with tempfile.TemporaryDirectory() as tmp:
        archive = Path(tmp)/('controls.zip' if batch else 'helpers.zip')
        plan = pack(archive, files, batch/'additions-server-before.json' if batch else None)
        for name, row in (expected or {}).items():
            if name not in plan or any(plan[name][key] != row[key] for key in ('bytes', 'sha256')):
                raise ValueError('Control changed after review: '+name)
        digest = sha256(archive.read_bytes()).hexdigest()
        retry_transfer(lambda: connection.upload(archive, stage+'/'+archive.name))
        script = Path(__file__).read_text(encoding='utf8') + f"""
stage = Path({stage!r})
restore(stage, Path('/srv/pelicanmap/state/additions.json'), stage/{archive.name!r}, {digest!r}, {plan!r})
print({digest!r})
"""
        if retry_transfer(lambda: connection.command('python3 -B -', data=script, timeout=180)).strip() != digest:
            raise ValueError('Missing verified bundle receipt')
        return {'expandedBytes': sum(r['bytes'] for r in plan.values()),
                'uploadedBytes': archive.stat().st_size, 'files': len(plan),
                'reusedAdditionsBytes': plan.get('additions.json', {}).get('prefix', {}).get('bytes', 0),
                'sha256': digest}
