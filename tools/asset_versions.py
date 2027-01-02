"""Keep published cache keys when only platform line endings differ."""
import hashlib
from pathlib import Path

NAMES = ('site.css', 'site.js', 'browse.js', 'motion.js', 'locale-data.js', 'theme.js',
         'home-film.js', 'home-film.css', 'home-social.css')
ATLAS = ('atlas.css', 'atlas.js')
WEBSITE_ASSETS = NAMES + ATLAS


def atlas_version(source):
    """Only a landing page depends on the viewer bundles."""
    return hashlib.sha256(b''.join((Path(source)/name).read_bytes() for name in ATLAS)).hexdigest()[:12]


def asset_version(source, published):
    source, published = Path(source), Path(published)
    # The prepare step can encounter an older publisher during a rolling upgrade.
    names=NAMES[:5]+tuple(name for name in NAMES[5:] if (source/name).is_file())
    originals = [(source/name).read_bytes() for name in names]
    if all((published/name).is_file() for name in names):
        deployed = [(published/name).read_bytes() for name in names]
        if all(old.replace(b'\r\n', b'\n') == new.replace(b'\r\n', b'\n')
               for old, new in zip(originals, deployed)):
            return hashlib.sha256(b''.join(deployed)).hexdigest()[:12]
    return hashlib.sha256(b''.join(originals)).hexdigest()[:12]
