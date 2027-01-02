"""Public, read-only projection of counted works. Keep the review ledger private."""
from __future__ import annotations
from collections import Counter, defaultdict
import csv
import gzip
import hashlib
import io
import json
import math
import os
from pathlib import Path
import subprocess
import sys
from urllib.parse import urlsplit

from PIL import Image, ImageDraw, ImageFilter, ImageOps
from case_policy import is_case
from content_cache import sha256_file
from atomic_files import replace_with_retry

ROOT = Path(__file__).resolve().parents[1]
DEMO = 'https://pelicanmap-demos.aveniqa.com/demos/'
SCOPE = ('standard', 'derivative')
MATRICES = ('static','motion','3d-game')
STILLS_ONLY = frozenset({
    'wtf-deepseek-deepseek-chat-v3-1-classic-110039e2',
    'wtf-cohere-command-r7b-12-2024-enhanced-c85dbc00',
    'wtf-upstage-solar-pro-3-classic-6e52cc98',
})


def digest(data):
    return hashlib.sha256(data).hexdigest()


def encode(value):
    return json.dumps(value,ensure_ascii=False,separators=(',',':')).encode('utf8')


def write(file,data):
    if not isinstance(data,bytes):
        data=encode(data)
    if file.exists() and file.stat().st_size==len(data) and sha256_file(file)==digest(data):
        return
    file.parent.mkdir(exist_ok=True,parents=True)
    temporary=file.with_suffix(file.suffix+'.atlas.tmp')
    temporary.write_bytes(data)
    replace_with_retry(temporary,file)


def read(file):
    return json.loads(file.read_bytes())


def checked_media(url):
    if not url or '\\' in url or '..' in url or urlsplit(url).query or urlsplit(url).fragment:
        raise ValueError('Unsupported archive media reference')
    if not url.startswith(('/assets/','/media/',DEMO)):
        raise ValueError('Unexpected archive media origin')
    return url


def publication_labels(output,catalog,works):
    """Use the same reviewed evidence as the incremental publisher, never infer missing levels."""
    folder=ROOT/'maintenance/taxonomy'
    if not (folder/'current.json').is_file():
        # An open source checkout can rebuild the checked-in public coordinates
        # without access to curator notes or the private source ledger.
        file=ROOT/'site/atlas.json'
        known={r[0]:r for r in read(file)['coordinates']} if file.exists() else {}
        result={}
        for key,item in works.items():
            row=known.get(key)
            kind=item['format']
            form=('3d-game' if kind in ('game','3d') else 'motion' if item.get('motionPreview') else 'static')
            result[key]=dict(family=row[1] if row else 'Other',cubeForm=row[2] if row else form,
                             modelLabel=item['model'],medium=kind,effortState='unknown',attribution='unverified',
                             groupKey=(item.get('modelTimeline') or {}).get('key') or key)
        return result
    import taxonomy_release as release
    from collection_taxonomy import indexed,read_rows,overrides
    current=release.current(folder)
    old=indexed(read_rows(folder/current['directory']/'works.csv'))
    batch=os.environ.get('PELICAN_ATLAS_BATCH')
    if not batch:
        if old.keys()!=works.keys():
            raise ValueError('New works require a reviewed publish batch with PELICAN_ATLAS_BATCH')
        for key,item in works.items():
            tag=old[key]
            if str(item['caseNumber'])!=tag['caseNumber'] or tag['sourceUrl']!=item['sourceUrl'] or tag['modelRaw']!=item['model']:
                raise ValueError('Reviewed identity mismatch: '+key)
        return old
    batch=Path(batch)
    previous=read(batch/'catalog-before.json')
    baseline=read(batch/'baseline.json')
    if current['catalogSha256']!=baseline['files'][release.CATALOG]['sha256']:
        raise ValueError('Release and taxonomy snapshot differ')
    inventory=baseline['files'].copy()
    from release_delta import metadata
    for item in works.values():
        keys=[release.demo_key(item)]
        for src in (item['thumbnail'],item['media'][0]['src']):
            if not src:continue
            url=urlsplit(checked_media(src))
            keys.append(('demos' if url.netloc else 'site')+url.path)
        for entry in keys:
            if entry:
                root=ROOT/'public-demos' if entry.startswith('demos/') else output
                target=root/entry.split('/',1)[1]
                if target.is_file() and target.resolve().is_relative_to(root.resolve()):
                    inventory[entry]=metadata(target)
    opinions=overrides(batch/release.DECISIONS,batch.name,works)
    signals=release.demo_signals(catalog,previous,{'baseline':baseline,'files':inventory},ROOT)
    return release.project(catalog,previous,old,inventory,*release.rules(folder,release.config(folder)),opinions,signals)[0]


def preview_frame(cache,work,sha):
    name=digest((work['id']+'|'+sha).encode())
    return cache/name[:2]/name


def take_frame(preview,cache,work,sha):
    """For new IDs retain actual pixels, sample the frame only, never invent a registration."""
    with Image.open(preview) as im:
        im.seek(0)
        frame=ImageOps.exif_transpose(im).convert('RGBA')
    frame.thumbnail((800,800),Image.Resampling.LANCZOS)
    bg=Image.new('RGB',frame.size,'#fffcf5')
    bg.paste(frame,mask=frame.getchannel('A'))
    aspect=bg.width/bg.height
    gray=bg.convert('L')
    gray.thumbnail((448,448),Image.Resampling.LANCZOS)
    edges=gray.filter(ImageFilter.FIND_EDGES)
    ImageDraw.Draw(edges).rectangle((0,0,gray.width-1,gray.height-1),outline=0,width=2)
    points=[i for i,light in enumerate(edges.tobytes()) if light>=54]
    if len(points)>11000:
        points=[points[len(points)*i//11000] for i in range(11000)]
    if len(points)<100:
        points=[]
    bits=bytearray()
    prev=-1
    for pixel in points:
        delta=pixel-prev
        if delta<255:bits.append(delta)
        else:bits.extend(bytes([255])+delta.to_bytes(3,'little'))
        prev=pixel
    bg.thumbnail((150,128),Image.Resampling.LANCZOS)
    png=io.BytesIO()
    bg.save(png,format='PNG',compress_level=2)
    ratio=max(gray.size)
    a,b=gray.width/ratio,gray.height/ratio
    meta=dict(id=work['id'],source=sha,points=len(points),aspect=aspect,grid=gray.size,
        align=[a,b,(1-a)/2,(1-b)/2],flip=False,method='frame' if points else 'preview',
        pixelHash=digest(png.getvalue()),edgesHash=digest(bits))
    write(cache.with_suffix('.png'),png.getvalue())
    write(cache.with_suffix('.bin'),bytes(bits))
    write(cache.with_suffix('.json'),meta)


def wall_preview(output,work,cache):
    """A bounded, still-only alternative for large or moving thumbnails."""
    uri=checked_media(work['thumbnail'])
    original=output/uri.lstrip('/')
    motion=work.get('motionPreview') or {}
    moving=original.suffix.lower()=='.gif' or (motion.get('type')=='image' and motion.get('src')==uri)
    if original.stat().st_size<=96000 and not moving:return None
    # Avoid a second SVG interpretation. The registered frame was already
    # verified for this exact ID and source digest during the atlas build.
    render=original if original.suffix.lower()!='.svg' and not moving else cache.with_suffix('.png')
    saved=cache.with_suffix('.wall-v1.webp')
    if not saved.is_file():
        with Image.open(render) as im:
            im.seek(0)
            rgb=ImageOps.exif_transpose(im).convert('RGBA')
            rgb.thumbnail((480,400),Image.Resampling.LANCZOS)
            background=Image.new('RGB',rgb.size,'#fffcf5')
            background.paste(rgb,mask=rgb.getchannel('A'))
            buf=io.BytesIO()
            background.save(buf,format='WEBP',quality=84,method=4)
            write(saved,buf.getvalue())
    payload=saved.read_bytes()
    # Stable per-work path. A new source replaces the old preview on publication.
    filename=digest(work['id'].encode())[:24]+'.webp'
    write(output/'data/atlas/stills'/filename,payload)
    return '/data/atlas/stills/'+filename+'?v='+digest(payload)[:12]


def prepare_frames(output,works):
    cache=(ROOT/'maintenance/atlas-pixels/v1' if (ROOT/'maintenance/taxonomy/current.json').exists()
           else ROOT/'deploy-build/atlas-pixels/v1')
    prepared={}
    convert=[]
    for key,item in works.items():
        uri=checked_media(item['thumbnail'])
        path=output/uri.lstrip('/')
        if not path.resolve().is_relative_to(output.resolve()) or not path.is_file():
            raise ValueError('Unverified thumbnail '+key)
        sha=sha256_file(path)
        target=preview_frame(cache,item,sha)
        prepared[key]=(target,sha)
        if target.with_suffix('.json').is_file():continue
        if path.suffix.lower()=='.svg':
            target.parent.mkdir(exist_ok=True,parents=True)
            convert.append(dict(id=key,source=str(path),sha=sha,target=str(target.with_suffix('.raster.png'))))
        else:
            take_frame(path,target,item,sha)
    if convert:
        subprocess.run(['node',str(ROOT/'tools/atlas_frames.mjs')],input=encode(convert),check=True)
        for row in convert:
            target,sha=prepared[row['id']]
            take_frame(row['target'],target,works[row['id']],sha)
    return prepared


def settings(labels):
    groups=defaultdict(list)
    for key,r in labels.items():
        if (r.get('scope')=='standard' and r.get('effortState')=='source-level' and r.get('effort')
                and r.get('attribution')=='source-label' and r.get('sourceVerifiedAs')!='unverified'
                and not r.get('settingWarning')):
            groups[(r.get('taskTag'),r['family'],r.get('groupKey'))].append((r['effort'],key))
    return {key for members in groups.values() if len({level for level,_ in members})>1 for _,key in members}


def progressive_files(folder, result, rows, sheet, version):
    """Build small, edition-bound entry data alongside the lossless source bank."""
    # Reuse the browser's grouping, alignment and color selection logic.
    generator=Path(__file__).with_name('atlas_previews.mjs')
    hashes=json.loads(subprocess.check_output(['node',str(generator),str(folder)],timeout=180))
    if set(hashes)!={'front','side','top'}:
        raise ValueError('Incomplete projection previews')
    small=sheet.resize((sheet.width//4,sheet.height//4),Image.Resampling.LANCZOS)
    buf=io.BytesIO()
    small.save(buf,format='WEBP',quality=54,method=5)
    payload=buf.getvalue()
    write(folder/'first.webp',payload)
    first='first.webp?v='+digest(payload)[:12]
    # Keep all grouping keys and IDs. Resolve media and point offsets lazily.
    deferred={'author','source','image','link','lite','grid','align','flip','byteStart'}
    fields=[k for k in result['fields'] if k not in deferred]
    quick={k:v for k,v in result.items() if k not in ('rows','fields')}
    quick.update(version=version,projections=hashes,first=first,sheetSize=list(sheet.size),
                 columns={key:[r[key] for r in rows] for key in fields})
    data=encode(quick)
    packed=gzip.compress(data,compresslevel=9,mtime=0)
    write(folder/'quick.bin',packed)
    return dict(quick='quick.bin?v='+digest(data)[:12],first=first,quickBytes=len(packed),
                firstBytes=len(payload),projectionBytes={k:(folder/(k+'.bin')).stat().st_size for k in hashes})


def overview(output,catalog=None):
    output=Path(output)
    if catalog is None:catalog=read(output/'data/catalog.json')
    cases=sorted((item for item in catalog['items'] if is_case(item)),key=lambda w:w['caseNumber'])
    works={item['id']:item for item in cases}
    if len(works)!=catalog['counts']['cases'] or len(works)!=len(cases) or len(works)!=len({w['caseNumber'] for w in cases}):
        raise ValueError('Overview must cover unique counted IDs and numbers')
    labels=publication_labels(output,catalog,works)
    if labels.keys()!=works.keys():raise ValueError('Atlas label coverage drift')
    levels=settings(labels)
    frames=prepare_frames(output,works)
    folder=output/'data/atlas'
    rows=[]
    raw=bytearray()
    count=len(cases)
    # Aspect-preserving thumbnail atlas, always within a 4096px texture.
    columns=max(1,math.ceil(math.sqrt(count*.80)))
    stride=2*min(43,2048//columns,math.floor(2048/math.ceil(count/columns)/.8))
    step=2*math.floor(stride*.4)
    if step<26:raise ValueError('Additional texture bank needed')
    sheet=Image.new('RGB',(columns*stride,math.ceil(count/columns)*step),'#fffcf5')
    available=defaultdict(list)
    coords=[]
    for i,item in enumerate(cases):
        key=item['id']
        tag=labels[key]
        cache,sha=frames[key]
        m=read(cache.with_suffix('.json'))
        data=cache.with_suffix('.png').read_bytes()
        edges=cache.with_suffix('.bin').read_bytes()
        if (m['source']!=sha or m['id']!=key or digest(data)!=m['pixelHash'] or digest(edges)!=m['edgesHash']):
            raise ValueError('Cached frame mismatch: '+key)
        frame=Image.open(io.BytesIO(data)).convert('RGB')
        frame.thumbnail((stride-4,step-4),Image.Resampling.LANCZOS)
        x=i%columns*stride+2;y=i//columns*step+2
        sheet.paste(frame,(x,y))
        w,h=frame.size
        for col,edge in [(0,-2),(w-1,w)]:
            sheet.paste(frame.crop((col,0,col+1,h)).resize((2,h)),(x+edge,y))
        for row,edge in [(0,-2),(h-1,h)]:
            sheet.paste(frame.crop((0,row,w,row+1)).resize((w,2)),(x,y+edge))
        n=item['caseNumber']
        if not item.get('date') or not tag.get('family'):raise ValueError('Missing axis value '+key)
        form=tag['cubeForm']
        scope='standard' if item.get('timelineVisible') else 'derivative'
        if form not in MATRICES:form='unknown'
        coords.append([key,tag['family'],form])
        motion=item.get('motionPreview') or {}
        kind=motion.get('type','')
        url=checked_media(motion.get('src')) if kind else ''
        if kind not in ('','iframe','image','video') or (kind=='iframe' and not url.startswith(DEMO)):
            raise ValueError('Unsupported preview: '+key)
        row=dict(n=n,id=key,date=item['date'],family=tag['family'],scope=scope,form=form,medium=tag.get('medium') or item['format'],
            model=tag.get('modelLabel') or item['model'],group=tag.get('groupKey') or key,
            author=tag.get('displayCredit') or item.get('author') or '',effort=tag.get('effort',''),
            state=tag.get('effortState') or 'unknown',claim=tag.get('attribution',''),level=tag.get('levelRaw',''),
            turn=tag.get('turnMode',''),tech=tag.get('technologyEvidence',''),quant=tag.get('quantization',''),
            warning=tag.get('settingWarning',''),eligible=key in levels,sourceUnverified=tag.get('sourceVerifiedAs')=='unverified',
            source=item['sourceUrl'],image=item['thumbnail'],lite=wall_preview(output,item,cache),motion=kind,link=url,stillOnly=key in STILLS_ONLY,
            previewOnly=tag.get('previewOnly','').lower()=='true',rect=[x,y,w,h],aspect=round(m['aspect'],6),
            points=m['points'],byteStart=len(raw),grid=m['grid'],align=m['align'],method=m['method'],flip=m['flip'],cover=False)
        raw.extend(edges)
        rows.append(row)
        available[(scope,row['family'],form,row['date'][:4],(int(row['date'][5:7])-1)//3)].append(row)
    for group in available.values():
        chosen=max(group,key=lambda r:(r['method']=='wheels',r['points']>2000,r['date'],r['n']))
        chosen['cover']=True
    packet=gzip.compress(raw,compresslevel=6,mtime=0)
    write(folder/'points.bin',packet)
    urls={}
    for name,scale,quality in [('preview',.5,62),('sheet',1,84)]:
        img=sheet if scale==1 else sheet.resize((sheet.width//2,sheet.height//2),Image.Resampling.LANCZOS)
        stream=io.BytesIO()
        img.save(stream,format='WEBP',quality=quality,method=4)
        payload=stream.getvalue()
        write(folder/(name+'.webp'),payload)
        urls[name]=name+'.webp?v='+digest(payload)[:12]
    fields=list(rows[0])
    result=dict(schema=1,fields=fields,total=count,bank=0,updated=catalog['updated'],encoding='edge-gap-v1',
                samples=sum(r['points'] for r in rows),rawBytes=len(raw),pointsHash=digest(packet),images=urls,
                rows=[list(r.values()) for r in rows])
    text=encode(result)
    write(folder/'index.json',text)
    compressed=gzip.compress(text,compresslevel=6,mtime=0)
    write(folder/'index.bin',compressed)
    summary=dict(schema=1,updated=catalog['updated'],count=count,coordinates=coords)
    write(folder/'coordinates.json',summary)
    write(ROOT/'site/atlas.json',summary)
    # The public payload is independent of the internal ledger and private evidence.
    info=dict(version=digest(text)[:12],preview=urls['preview'],works=count,
        sourceFamilies=len({r['family'] for r in rows}-{'Other'}),byYear=Counter(w['date'][:4] for w in cases),
        byScope=Counter(r['scope'] for r in rows),byMethod=Counter(r['method'] for r in rows),
        samples=result['samples'],indexBytes=len(text),compressedIndex=len(compressed))
    info.update(progressive_files(folder,result,rows,sheet,info['version']))
    write(ROOT/'deploy-build/atlas-build.json',info)
    return info


if __name__=='__main__':
    print(overview(ROOT/'public-site'))
