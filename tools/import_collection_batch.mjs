import {reviewedSourceAsset} from './reviewed_source_assets.mjs';
// Import an explicitly reviewed batch. This is not an unattended web crawler.
// Preserve original assets, archive evidence, and never execute upstream code.
import fs from 'node:fs/promises';
import path from 'node:path';
import crypto from 'node:crypto';
import {createRequire} from 'node:module';
import {spawnSync} from 'node:child_process';
import {pathToFileURL} from 'node:url';
import {validateHlsSpec,assembleReviewedHls} from './reviewed_hls.mjs';
import {validateVideoSegment,readReviewedVideoSegment} from './reviewed_video_segment.mjs';
import {validateVideoCrop,readReviewedVideoCrop,cropPath} from './reviewed_video_crop.mjs';
import {validateVideoPanel,readReviewedVideoPanel} from './reviewed_video_panel.mjs';
import {validateReviewedSourceAsset,readReviewedSourceAsset} from './reviewed_source_assets.mjs';

export const ROOT = path.resolve(import.meta.dirname, '..');
const require = createRequire(import.meta.url);
const sharp = require('sharp');
const hosts = new Set(['static.simonwillison.net','raw.githubusercontent.com','gist.githubusercontent.com','gist.github.com','github.com','nezhar.com','peterc.org','huggingface.co','pbs.twimg.com','video.twimg.com','v.redd.it','i.redd.it','preview.redd.it','hardprompts.ai','cdn3.ldstatic.com','blog.nawaz.org','works.pelicanbenchmark.com','openpaths.io','cdn.techgogogo.com']);
const digest = bytes => crypto.createHash('sha256').update(bytes).digest('hex');
export const ASTRALYN_ARENA_URL='https://01a1616c-62e6-719e-b37c-ed1ade0adf95.arena.site/?embed=true';
const ASTRALYN_ARENA_SHA='2a36167ebd487b29e1466c52df54f37ef1249cbc26290ce4ebea0a77a49895fe';
hosts.add(new URL(ASTRALYN_ARENA_URL).hostname);
const localized = value => typeof value === 'string' ? {zh:value,en:value} : value;
const reviewedLocalOriginals=new Map([
 ['https://video.twimg.com/amplify_video/2112494190831771648/vid/avc1/3840x2160/D82dqbn5meYPfaM7.mp4?tag=29','code3d'],
 ['https://video.twimg.com/amplify_video/2112886407135973376/vid/avc1/3442x2160/NsMV2F-S1fj4iz1W.mp4?tag=29','fourier-engine']
]);

export function safeName(name) {
  if (!/^[a-zA-Z0-9][a-zA-Z0-9._-]*\.(?:svg|png|jpe?g|webp|gif|mp4|webm|mp3|m4a|wav|ogg|flac)$/i.test(name)) throw Error('Unsafe asset filename');
  return name;
}

export function validateImageExtension(filename, metadata) {
  const expected = {'.svg':'svg','.png':'png','.jpg':'jpeg','.jpeg':'jpeg','.webp':'webp','.gif':'gif'}[path.extname(filename).toLowerCase()];
  if (!expected || metadata.format !== expected) throw Error('Image bytes do not match filename: '+filename);
}

export function assertSafeCapturePath(capturePath) {
  if (typeof capturePath !== 'string' || !capturePath.trim()) {
    throw Error('browserCapture requires capturePath');
  }
  const normalized = capturePath.replace(/\\/g, '/');
  if (normalized.includes('..')) {
    throw Error('browserCapture capturePath must not contain traversal');
  }
  const researchBase = path.resolve(ROOT, 'pelican-archive', 'research');
  const resolvedCapture = path.resolve(ROOT, capturePath);
  const rel = path.relative(researchBase, resolvedCapture);
  if (rel.startsWith('..') || path.isAbsolute(rel) || rel === '') {
    throw Error('browserCapture capturePath must stay within pelican-archive/research');
  }
  if (!/\.(png|jpe?g|webp)$/i.test(capturePath)) {
    throw Error('browserCapture capturePath must be a raster image');
  }
  return resolvedCapture;
}

export function assertSafeDemoPath(demoPath) {
  if (typeof demoPath !== 'string' || !demoPath.trim()) {
    throw Error('browserCapture demoPath must be a string');
  }
  const normalized = demoPath.replace(/\\/g, '/');
  if (normalized.includes('..') || path.isAbsolute(demoPath)) {
    throw Error('browserCapture demoPath must not contain traversal or absolute paths');
  }
  if (!/^demos\/[a-zA-Z0-9_.-]+(?:\/[a-zA-Z0-9_.-]+)*\.html$/i.test(normalized)) {
    throw Error('browserCapture demoPath must stay within demos/ and end with .html');
  }
  const webDemosBase = path.resolve(ROOT, 'pelican-web', 'demos');
  const resolvedWeb = path.resolve(ROOT, 'pelican-web', demoPath);
  const relWeb = path.relative(webDemosBase, resolvedWeb);
  if (relWeb.startsWith('..') || path.isAbsolute(relWeb)) {
    throw Error('browserCapture demoPath must stay within pelican-web/demos');
  }
  const publicDemosBase = path.resolve(ROOT, 'public-demos', 'demos');
  const resolvedPublic = path.resolve(ROOT, 'public-demos', demoPath);
  const relPublic = path.relative(publicDemosBase, resolvedPublic);
  if (relPublic.startsWith('..') || path.isAbsolute(relPublic)) {
    throw Error('browserCapture demoPath must stay within public-demos/demos');
  }
  return { webDemoFile: resolvedWeb, publicDemoFile: resolvedPublic };
}

export function validateSvg(bytes,{allowAnimation=false}={}) {
  const text = bytes.toString('utf8');
  if (!/<svg\b[^>]*>[\s\S]*<\/svg>\s*$/i.test(text) || /<!DOCTYPE|<!ENTITY|<script\b|<foreignObject\b|\son\w+\s*=|<image\b|@import/i.test(text)) throw Error('Unsafe or incomplete SVG');
  if (!allowAnimation && /<(?:animate\w*|set)\b|@keyframes|\banimation\s*:/i.test(text)) throw Error('Animated SVG must be reviewed and labelled animation');
  for (const match of text.matchAll(/(?:href|src)\s*=\s*(['"])(.*?)\1/gi)) {
    if (!match[2].startsWith('#')) throw Error('External SVG reference');
  }
  for (const match of text.matchAll(/url\s*\((.*?)\)/gi)) {
    if (!match[1].trim().replace(/^['"]|['"]$/g,'').startsWith('#')) throw Error('External SVG style');
  }
  return text;
}


export function extractDiscussionSvg(archive, media) {
  if (archive.length > 16 * 1024 * 1024 || digest(archive) !== media.reviewedSourceAsset.sha256)
    throw Error('Discussion ZIP size or hash mismatch');
  // Read one exact member in memory. Never materialize archive paths.
  const result = spawnSync('python', ['-I', '-c', [
    'import io, stat, sys, zipfile',
    'with zipfile.ZipFile(io.BytesIO(sys.stdin.buffer.read())) as archive:',
    '    entries = archive.infolist()',
    '    matches = [entry for entry in entries if entry.orig_filename == sys.argv[1]]',
    '    if len(entries) > 256 or len(matches) != 1:',
    '        raise ValueError("Missing or ambiguous member")',
    '    entry = matches[0]',
    '    if entry.flag_bits & 1 or stat.S_ISLNK(entry.external_attr >> 16) or entry.file_size > 4194304:',
    '        raise ValueError("Unsupported ZIP member")',
    '    sys.stdout.buffer.write(archive.read(entry))'
  ].join('\n'), media.discussionSvg], {input: archive, maxBuffer: 5 * 1024 * 1024, timeout: 15000, windowsHide: true});
  if (result.status !== 0 || digest(result.stdout) !== media.sha256)
    throw Error('Invalid discussion ZIP member or SVG hash');
  validateSvg(result.stdout, {allowAnimation: true});
  return result.stdout;
}

export function extractTranscriptSvg(bytes,selection={}) {
  const text=bytes.toString('utf8');
  const headings=[...text.matchAll(/^#{2,3} Response:?\s*$/gm)];
  let response=text;
  if(headings.length) {
    const index=selection.responseIndex ?? headings.length-1;
    if(!Number.isInteger(index) || index<0 || index>=headings.length)throw Error('Invalid reviewed response index');
    const start=headings[index].index+headings[index][0].length;
    const tail=text.slice(start),next=tail.search(/^#{1,3}\s+[^\n]+$/m);
    response=next<0?tail:tail.slice(0,next);
  } else if(selection.responseIndex!==undefined)throw Error('Selected response heading is missing');
  else if(/^## User[ \t]*\r?$/m.test(text)){
    // Grok Build transcripts include partial SVG strings in preceding tool logs.
    const replies=[...text.matchAll(/^## Assistant[ \t]*\r?$/gm)];
    if(replies.length>1)throw Error('Ambiguous assistant transcript');
    if(replies.length){
      const tail=text.slice(replies[0].index+replies[0][0].length);
      response=tail.split(/^#{1,2}[ \t]+[^\n]+$/m,1)[0];
    }
  }
  const blocks=[...response.matchAll(/<svg\b[\s\S]*?<\/svg\s*>/gi)];
  const svgIndex=selection.svgIndex ?? 0;
  if((selection.svgIndex===undefined && blocks.length!==1) || !Number.isInteger(svgIndex) || svgIndex<0 || svgIndex>=blocks.length)throw Error('Transcript must contain one complete reviewed response SVG');
  const svg=Buffer.from(blocks[svgIndex][0]);
  validateSvg(svg,{allowAnimation:selection.allowAnimation===true});
  if(selection.allowAnimation===true) {
    const original=svg.toString('utf8');
    if(!/<(?:animate\w*|set)\b|@(?:-webkit-)?keyframes\b/i.test(original))
      throw Error('The extracted SVG has no self-contained motion; preserve and review the complete HTML/CSS/JS document');
    const surrounding=response.slice(0,blocks[svgIndex].index)+response.slice(blocks[svgIndex].index+blocks[svgIndex][0].length);
    const externalStyles=[...surrounding.matchAll(/<style\b[^>]*>([\s\S]*?)<\/style>/gi)].map(x=>x[1]).join('\n');
    const selectors=[...original.matchAll(/\b(?:class|id)\s*=\s*(["'])(.*?)\1/gi)].flatMap(x=>x[2].split(/\s+/)).filter(Boolean);
    if(selectors.some(x=>new RegExp('[.#]'+x.replace(/[.*+?^${}()|[\]\\]/g,'\\$&')+'(?:\\b|(?=[\\s{:.#>+~]))').test(externalStyles)) || /<script\b/i.test(surrounding))
      throw Error('SVG motion or appearance depends on surrounding CSS/JS; preserve and review the complete source document');
  }
  return svg;
}

export function extractHardPromptsSvg(bytes,model,run) {
  if(!/^[a-z0-9.-]+$/.test(model) || !/^[1-9]\d*$/.test(String(run)))throw Error('Invalid reviewed Hard Prompts selector');
  const text=bytes.toString('utf8');
  const entries=[...text.matchAll(/<div\b[^>]*class="iteration-content"[^>]*>/g)];
  const matches=entries.filter(x=>new RegExp('data-model="'+model.replace(/[.]/g,'\\.')+'"').test(x[0]) && new RegExp('data-iteration="'+run+'"').test(x[0]));
  if(matches.length!==1)throw Error('Missing or ambiguous source model/run panel');
  const entry=matches[0],next=entries.find(x=>x.index>entry.index);
  const section=text.slice(entry.index,next?.index ?? text.length);
  const codes=[...section.matchAll(/<pre>\s*<code\b[^>]*>([\s\S]*?)<\/code>\s*<\/pre>/g)];
  if(codes.length!==1)throw Error('Missing or ambiguous published response code');
  const decoded=codes[0][1].replace(/&(#x[0-9a-f]+|#\d+|amp|lt|gt|quot|apos);/gi,(_,entity)=>{
    const known={amp:'&',lt:'<',gt:'>',quot:'"',apos:"'"};
    if(known[entity])return known[entity];
    return String.fromCodePoint(entity.startsWith('#x')?parseInt(entity.slice(2),16):parseInt(entity.slice(1),10));
  }).trim();
  return extractTranscriptSvg(Buffer.from(decoded));
}

export function validateCandidate(c) {
  if(c.generationMethod!=='code-generated' || /^(?:veo(?:[ -]?\d+(?:\.\d+)?)?|sora(?:[ -]?\d+(?:\.\d+)?)?)(?:\s|$)/i.test(c.model || ''))throw Error('Only source-reviewed LLM code-generated works; direct text-to-video is outside the collection scope');
  if(!c.codeGenerationEvidence?.length || !c.codeGenerationEvidence.every(x=>typeof x==='string' && x.startsWith('https://')))throw Error('Code-generation source evidence is required; media format alone is not evidence');
  for(const key of ['modelTimeline','modelSortDate','modelReleaseDate'])if(Object.hasOwn(c,key))throw Error('Model positions are derived centrally; keep release estimates out of artwork facts');
  if(['model-release','estimated-model-release','inferred-model-release','model-position','estimated-position'].includes(c.dateBasis))throw Error('A model position cannot be an artwork date');
  if (!/^[a-z0-9][a-z0-9-]+$/.test(c.id || '')) throw Error('Invalid case id');
  const monthOnly=/^\d{4}-(?:0[1-9]|1[0-2])$/.test(c.date || '') && c.datePrecision==='month' && c.dateBasis==='source-described-month';
  const yearOnly=/^\d{4}$/.test(c.date || '') && c.datePrecision==='year' && c.dateBasis==='source-described-year';
  const fullDay=/^\d{4}-\d{2}-\d{2}$/.test(c.date || '') && Number.isFinite(Date.parse(c.date+'T00:00:00Z')) && new Date(c.date+'T00:00:00Z').toISOString().slice(0,10)===c.date;
  if (!monthOnly && !yearOnly && !fullDay) throw Error('Invalid source date; documented months/years need explicit precision/evidence');
  if (new URL(c.sourceUrl).protocol !== 'https:' || !c.author || !c.model) throw Error('Missing provenance');
  for (const key of ['title','notes','rights']) {
    const value = localized(c[key]);
    if (!value?.zh || !value?.en) throw Error('Missing bilingual '+key);
  }
  if (!['svg','image','animation','3d','game','video','audio','other'].includes(c.format) || !c.media?.length) throw Error('Classify the actual output and provide reviewed media; unknown types use other');
  if(c.media.some(m=>m.allowAnimation===true) && c.format!=='animation')throw Error('Animated SVG must be labelled animation');
  if(c.unitType!=='single-model-output' || c.modelToMediaVerified!==true) throw Error('Review one model-to-output mapping before importing');
  if(c.media.length>1 && !c.media.slice(1).every(x=>x.detailOnly===true)) throw Error('Split comparison outputs; complete source images must be detailOnly');
  if (!c.evidence?.length || c.evidence.some(x=>!x.startsWith('https://'))) throw Error('Missing source-check evidence');
  const tihu = /^https:\/\/tihu\.app\/days\/(\d{4}-\d{2}-\d{2})\/([a-z0-9-]+)\/([a-z0-9-]+)\/([1-9]\d*)\/$/.exec(c.sourceUrl);
  if (tihu || c.referenceOnly || c.benchmarkCollection) {
    const [, day, slug, effort, number] = tihu || [];
    const sample = c.datasetSample;
    const revision = c.generationConditions?.sourceArtifactRevision;
    const media = c.media[0];
    const artifactPath = `${day}/${slug}/${effort}/${revision ? revision+'/' : ''}${number}.svg`;
    if (!tihu || c.referenceOnly !== true || c.benchmarkCollection !== `tihu-${day}` ||
        c.id !== `tihu-${day}-${slug}-${effort}-${number}` || c.date !== day ||
        c.format !== (media.allowAnimation === true ? 'animation' : 'svg') ||
        c.media.length !== 1 || media.url !== `https://art.tihu.app/${artifactPath}` ||
        !media.filename.endsWith('.svg') || !media.reviewedSourceAsset ||
        (revision !== undefined && (!/^r-[a-f0-9]{32}$/.test(revision) ||
          media.sha256 !== media.reviewedSourceAsset.sha256)) ||
        sample?.id !== c.id || sample.model !== c.model || sample.effort !== effort || sample.sample !== Number(number))
      throw Error('Tihu samples require an exact reviewed source binding and Benchmark classification');
  }
  for (const m of c.media) {
    safeName(m.filename);
    if(m.reviewedLocalOriginal){
      const name=reviewedLocalOriginals.get(m.url);
      if(!name || c.media[0]!==m || !/^[a-f0-9]{64}$/.test(m.sha256||'') ||
         m.reviewedLocalOriginal!==`pelican-archive/research/2026-10-22-recent-discovery/${name}-original.mp4` ||
         !c.evidence.includes(m.url))throw Error('Local original requires the exact previously downloaded public source');
      cropPath(ROOT,m.reviewedLocalOriginal);
    }
    if(m.reviewedVideoSegment || new URL(m.url).hostname==='cdn.techgogogo.com')validateVideoSegment(c,m,ROOT);
    if(m.reviewedVideoCrop)validateVideoCrop(c,m,ROOT);
    if(m.reviewedVideoPanel)validateVideoPanel(c,m,ROOT);
    if(m.crop){
      const {left,top,width,height}=m.crop;
      if(![left,top,width,height].every(Number.isInteger) || left<0 || top<0 || width<10 || height<10 ||
         !m.filename.endsWith('.png') || !/^[a-f0-9]{64}$/.test(m.sourceSha256||'') ||
         !/^[a-f0-9]{64}$/.test(m.sha256||''))throw Error('Faithful crop needs a reviewed rectangle and source/crop hashes');
      if(!c.media.slice(1).some(x=>x.url===m.url && x.sha256===m.sourceSha256 && x.detailOnly===true))
        throw Error('Faithful crop must retain the complete source image');
    }
    if(m.hls)validateHlsSpec(m,c.evidence);
    if(m.browserCapture){
      const bc=m.browserCapture;
      if(bc.outputSelector!==undefined){
        const expected={'DeepSeek V4.1 Flash 1017':'#pbA-scene','Kimi K3.1 Pro':'#pbB-scene'};
        if(c.sourceUrl!=='https://wallabytoken.com/blog/p/pelican-bicycle' || m.url!==c.sourceUrl ||
           bc.sourceHtmlSha256!=='2ec787b76f881470c85496f524b613a38374a456665f929891db34c6abb10ebd' ||
           bc.outputSelector!==expected[c.model])throw Error('Browser output selector requires the exact reviewed article/model module');
      }
      assertSafeCapturePath(bc.capturePath);
      if(!/^[a-f0-9]{64}$/.test(bc.sha256||''))throw Error('browserCapture requires frame sha256');
      if(!/^[a-f0-9]{64}$/.test(bc.sourceHtmlSha256||''))throw Error('browserCapture requires sourceHtmlSha256');
      if(!/\.(png|jpe?g|webp)$/i.test(m.filename))throw Error('browserCapture output filename must be raster image');
      if(!c.evidence.includes(m.url))throw Error('browserCapture source URL must be included in evidence');
      if(bc.demoPath!==undefined)assertSafeDemoPath(bc.demoPath);
    }
    if(new URL(m.url).hostname===new URL(ASTRALYN_ARENA_URL).hostname &&
      (m.url!==ASTRALYN_ARENA_URL || c.sourceUrl!=='https://linux.do/t/topic/3056564/14' ||
       c.model!=='Kibitz' || c.format!=='animation' || !m.browserCapture ||
       m.browserCapture.sourceHtmlSha256!==ASTRALYN_ARENA_SHA ||
       !c.evidence.includes(c.sourceUrl) || !c.evidence.includes(m.url)))
      throw Error('Arena intake requires the exact reviewed Astralyn document and source mapping');
    const reviewedSource=validateReviewedSourceAsset(c,m);
    if ((!hosts.has(new URL(m.url).hostname) && !reviewedSource) || !m.url.startsWith('https://')) throw Error('Unreviewed media host');
    if(new URL(m.url).hostname==='openpaths.io' &&
      (c.sourceUrl!=='https://openpaths.io/blog/pelican-bicycle-animated-svg-model-comparison' ||
       !/^https:\/\/openpaths\.io\/static\/blog\/pelican-svg\/(?:gpt55-none|gpt55-xhigh|gemini35)\.svg$/.test(m.url) ||
       c.format!=='animation' || m.allowAnimation!==true || !m.filename.endsWith('.svg') ||
       !/^[a-f0-9]{64}$/.test(m.sha256||'') || !c.evidence.includes(m.url) || !c.evidence.includes(c.sourceUrl)))
      throw Error('OpenPaths media requires the reviewed animation article, exact original SVG URL and pinned hash');
    if (m.discussionSvg !== undefined) {
      const binding = reviewedSourceAsset(m)?.bindings.find(b =>
        b.sourceUrl === c.sourceUrl && b.model === c.model && b.members?.[m.discussionSvg] === m.sha256);
      if (!binding || !/^https:\/\/github\.com\/[\w.-]+\/[\w.-]+\/discussions\/[1-9]\d*$/.test(c.sourceUrl) ||
          !/^https:\/\/github\.com\/user-attachments\/files\/[1-9]\d*\/[\w.-]+\.zip$/.test(m.url) ||
          typeof m.discussionSvg !== 'string' || !/^[\w-][\w. -]*\.svg$/i.test(m.discussionSvg) ||
          !/^[a-f0-9]{64}$/.test(m.sha256) || !m.filename.endsWith('.svg') ||
          c.media.length !== 1 || c.format !== 'animation' || c.sourceCodeUrl !== m.url ||
          m.browserCapture || m.crop || m.hls || m.svgFromTranscript || m.svgFromHardPrompts ||
          m.reviewedVideoSegment || m.reviewedVideoCrop || m.reviewedVideoPanel)
        throw Error('Invalid reviewed GitHub discussion ZIP selection');
    } else if(new URL(m.url).hostname==='github.com'){
      const pinnedRepoPreview=/^https:\/\/github\.com\/[^/?#]+\/[^/?#]+(?:\/blob\/[a-f0-9]{40}\/README\.md)?$/.test(c.sourceUrl) &&
        /\.(png|jpe?g|webp)$/i.test(m.filename) &&
        c.evidence.some(x=>/^https:\/\/github\.com\/[^/]+\/[^/]+\/(?:commit|blob)\/[a-f0-9]{40}(?:\/|$)/.test(x));
      const reviewedPullRequestSvg=reviewedSource &&
        /^https:\/\/github\.com\/[^/?#]+\/[^/?#]+\/pull\/[1-9]\d*$/.test(c.sourceUrl) &&
        m===c.media[0] && c.format==='svg' && m.filename.endsWith('.svg') &&
        !m.svgFromTranscript && !m.svgFromHardPrompts && !m.browserCapture &&
        m.sha256===m.reviewedSourceAsset.sha256;
      const reviewedIssuePreview=reviewedSource &&
        /^https:\/\/github\.com\/[^/?#]+\/[^/?#]+\/issues\/[1-9]\d*#issuecomment-[1-9]\d*$/.test(c.sourceUrl) &&
        m===c.media[0] && c.format==='image' && /\.(png|jpe?g|webp)$/i.test(m.filename) &&
        !m.crop && !m.browserCapture && m.sha256===m.reviewedSourceAsset.sha256;
      const reviewedSaulReadmeSvg=reviewedSource &&
        c.sourceUrl==='https://github.com/svgnew/Saul/blob/20af151aed008a467e2440087af5be7d017ce7b8/README.md' &&
        c.model==='Claude Sonnet 4.5' &&
        m.url==='https://github.com/user-attachments/assets/515fe4cf-29a8-4f4e-acb9-1f20ae516ace' &&
        m===c.media[0] && c.format==='svg' && m.filename.endsWith('.svg') &&
        !m.svgFromTranscript && !m.svgFromHardPrompts && !m.browserCapture && !m.crop &&
        m.sha256===m.reviewedSourceAsset.sha256;
      if(!(pinnedRepoPreview || reviewedPullRequestSvg || reviewedIssuePreview || reviewedSaulReadmeSvg) ||
        !/^\/user-attachments\/assets\/[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/.test(new URL(m.url).pathname) ||
        !/^[a-f0-9]{64}$/.test(m.sha256||'') || !c.evidence.includes(m.url))
        throw Error('Repository preview requires a pinned public source, original attachment and reviewed hash');
    }
    if(new URL(m.url).hostname==='nezhar.com' &&
      (c.sourceUrl!=='https://nezhar.com/blog/gpt-5-model-price-comparison-via-pelicans-on-bicycle/' ||
       m.url!=='https://nezhar.com/images/gpt-5-pelicans.png' || !m.filename.endsWith('.png') ||
       !/^[a-f0-9]{64}$/.test(m.sha256||'') || !c.evidence.includes(m.url)))
      throw Error('Author preview requires the reviewed GPT-5 article, exact raster URL and pinned hash');
    if(new URL(m.url).hostname==='gist.github.com'){
      const reviewedHnSvg=reviewedSource &&
        c.sourceUrl==='https://news.ycombinator.com/item?id=49449244' &&
        c.model==='Qwen3.8-Flash-Next' &&
        m.url==='https://gist.github.com/user-attachments/assets/ccabe886-7863-4bfd-8499-e19a56088fcf' &&
        c.media.length===1 && c.format==='svg' && m.filename.endsWith('.svg') &&
        !m.svgFromTranscript && !m.svgFromHardPrompts && !m.browserCapture && !m.crop &&
        m.sha256===m.reviewedSourceAsset.sha256;
      const publishedPng=/^https:\/\/gist\.github\.com\/[^/?#]+\/[a-f0-9]{32}(?:\?permalink_comment_id=\d+)?$/.test(c.sourceUrl) &&
        /^\/user-attachments\/assets\/[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/.test(new URL(m.url).pathname) &&
        m.filename.endsWith('.png') && /^[a-f0-9]{64}$/.test(m.sha256||'') && c.evidence.includes(m.url);
      // Select one response from a reviewed, immutable Gist transcript.
      const transcript=reviewedSource && m.url.startsWith(c.sourceUrl+'/raw/') &&
        /^https:\/\/gist\.github\.com\/simonw\/[a-f0-9]{32}\/raw\/[a-f0-9]{40}\/claude-(opus|sonnet)-5\.6-pelican-usage\.md$/.test(m.url) &&
        c.media.length===1 && c.format==='svg' && m.svgFromTranscript===true && m.svgIndex===0 &&
        Number.isInteger(m.responseIndex) && ['low','medium','high','xhigh','max'][m.responseIndex]===c.variant &&
        c.variant && c.variant===c.generationConditions?.thinkingEffort && !m.browserCapture && !m.crop &&
        !m.svgFromHardPrompts && !m.discussionSvg && /^[a-f0-9]{64}$/.test(m.sha256||'');
      if(!reviewedHnSvg && !publishedPng && !transcript)
        throw Error('Gist previews need a reviewed original Gist, published attachment and pinned PNG hash or reviewed response SVG');
    }
    if(new URL(m.url).hostname==='peterc.org' &&
      (c.sourceUrl!=='https://gist.github.com/peterc/7672e74ec1437945e5fca5ce2c1c95a8' ||
       m.url!=='https://peterc.org/misc/pelican.png' || !m.filename.endsWith('.png') ||
       !/^[a-f0-9]{64}$/.test(m.sha256||'') || !c.evidence.includes(m.url)))
      throw Error('Author preview needs the reviewed DiffusionGemma Gist, exact image URL and pinned PNG hash');
    const reviewedForumCopy=reviewedSource && m.detailOnly===true && m!==c.media[0] &&
      c.sourceUrl==='https://x.com/leo114119/status/2132455217576939973' &&
      c.evidence.includes('https://linux.do/t/topic/3395581/1') &&
      c.media[0].sha256==='ed50681ae11e43bbe1f5e1e9d7bf260d5b7d15f38e1e8b13a076f41db8f4a208' &&
      m.sha256==='3f93b004e63d0315179d8954e363cb6aec3c21cc869e55ff79dd77da162b9148' &&
      m.reviewedSourceAsset.sha256===m.sha256 && m.filename.endsWith('.webp');
    if(new URL(m.url).hostname==='cdn3.ldstatic.com' && !reviewedForumCopy &&
      (!/^https:\/\/linux\.do\/t\/topic\/\d+(?:\/\d+)?$/.test(c.sourceUrl) ||
       !/^\/original\/4X\/[a-f0-9]\/[a-f0-9]\/[a-f0-9]\/[a-f0-9]{40}\.(png|jpe?g|webp|gif|svg)$/.test(new URL(m.url).pathname) ||
       (new URL(m.url).pathname.endsWith('.svg') && !(reviewedSource && c.format==='svg' && m.filename.endsWith('.svg'))) ||
       !/^[a-f0-9]{64}$/.test(m.sha256||'') || !c.evidence.includes(m.url)))
      throw Error('Forum media needs a reviewed topic, original upload, source link and pinned hash');
    if(new URL(m.url).hostname==='gist.githubusercontent.com' && !/^\/[^/]+\/[a-f0-9]{32}\/raw\/[a-f0-9]{40}\//.test(new URL(m.url).pathname))throw Error('Gist media needs a pinned version');
    if(new URL(m.url).hostname==='blog.nawaz.org' &&
      (c.sourceUrl!=='https://blog.nawaz.org/posts/2025/Oct/pelican-on-a-bike-raytracer-edition/' ||
       !/^\/images\/pelican\/[a-z0-9.-]+\.png$/.test(new URL(m.url).pathname) ||
       !/^[a-f0-9]{64}$/.test(m.sha256||'') || !c.evidence.includes(m.url)))
      throw Error('Raytracer media needs the reviewed original article, image path, source link and pinned hash');
    if(m.svgFromTranscript && !m.filename.endsWith('.svg'))throw Error('Transcript extraction must produce an SVG');
    if(new URL(m.url).hostname==='hardprompts.ai' && (!/^\/topics\/pelican-bicycle-svg(?:\.html)?$/.test(new URL(m.url).pathname) || !m.svgFromHardPrompts || !/^[a-f0-9]{64}$/.test(m.sha256 || '') || m.sourceModel!==c.model || !/^[1-9]\d*$/.test(String(m.sourceRun))))throw Error('Hard Prompts requires an explicitly reviewed, hashed model/run panel');
    if(new URL(m.url).hostname==='works.pelicanbenchmark.com'){
      const resultId=c.sourceUrl.match(/^https:\/\/pelicanbenchmark\.com\/results\/([a-zA-Z0-9_-]+)$/)?.[1];
      const asset=new URL(m.url);
      const html=resultId && m.url===`https://works.pelicanbenchmark.com/${resultId}.html` &&
        /\.(png|jpe?g|webp)$/i.test(m.filename) && m.browserCapture;
      const svg=resultId && m.url===`https://works.pelicanbenchmark.com/${resultId}.svg` &&
        (c.format==='svg' || (c.format==='animation' && m.allowAnimation===true && reviewedSource &&
          m.reviewedSourceAsset.sha256===m.sha256 && !m.svgFromTranscript && !m.svgFromHardPrompts && !m.crop)) &&
        m.filename.endsWith('.svg') && !m.browserCapture && /^[a-f0-9]{64}$/.test(m.sha256||'');
      if((!html && !svg) || asset.search || asset.hash || !c.evidence.includes(m.url) || !c.evidence.includes(c.sourceUrl))
        throw Error('Pelican Benchmark media requires a reviewed matching result page and direct HTML capture or hashed original static SVG');
    }
    for(const key of ['responseIndex','svgIndex'])if(m[key]!==undefined && (!m.svgFromTranscript || !Number.isInteger(m[key]) || m[key]<0))throw Error('Invalid reviewed transcript selection');
    if(m.frameTime!==undefined && (!Number.isFinite(m.frameTime) || m.frameTime<0 || !/\.(mp4|webm)$/i.test(m.filename)))throw Error('Invalid reviewed video frame time');
  }
}

export function canonicalUrl(url) {
  const u = new URL(url);
  if (['twitter.com','www.twitter.com','www.x.com'].includes(u.hostname)) u.hostname='x.com';
  for (const name of ['s','t','source','utm_source','utm_medium','utm_campaign']) u.searchParams.delete(name);
  u.hash='';
  return u.href.replace(/\/$/,'');
}

function reviewedBrowserOutputSelector(sourceUrl,model,sourceSha256){
  if(sourceUrl!=='https://wallabytoken.com/blog/p/pelican-bicycle' ||
     sourceSha256!=='2ec787b76f881470c85496f524b613a38374a456665f929891db34c6abb10ebd')return '';
  return {'DeepSeek V4.1 Flash 1017':'#pbA-scene','Kimi K3.1 Pro':'#pbB-scene'}[model] || '';
}

export function duplicateOf(c, assets, existing) {
  const sameAsset=(a,m)=>{
    if(a.extraction?.kind==='reviewed-video-panel' || m.extraction?.kind==='reviewed-video-panel') {
      if(a.sha256 && a.sha256===m.sha256)return true;
      const ae=a.extraction,me=m.extraction;
      return !!(ae?.kind==='reviewed-video-panel' && me?.kind==='reviewed-video-panel' &&
        ae.sourceSha256===me.sourceSha256 && ae.startFrame===me.startFrame && ae.endFrame===me.endFrame &&
        ['left','top','width','height'].every(k=>ae.box[k]===me.box[k]));
    }
    if(a.extraction?.kind==='reviewed-video-crop' || m.extraction?.kind==='reviewed-video-crop') {
      if(a.sha256 && m.sha256 && a.sha256===m.sha256)return true;
      const ac=a.extraction?.kind==='reviewed-video-crop'?a.extraction:null;
      const mc=m.extraction?.kind==='reviewed-video-crop'?m.extraction:null;
      return !!(ac && mc && ac.sourceSha256===mc.sourceSha256 &&
        ['left','top','width','height'].every(k=>ac.box[k]===mc.box[k]));
    }
    if(a.extraction?.kind==='reviewed-video-segment' || m.extraction?.kind==='reviewed-video-segment') {
      if(a.sha256 && m.sha256 && a.sha256===m.sha256)return true;
      const sa=a.extraction?.kind==='reviewed-video-segment'?a.extraction:null;
      const sm=m.extraction?.kind==='reviewed-video-segment'?m.extraction:null;
      if(sa && sm)return sa.sourceSha256===sm.sourceSha256 && sa.start===sm.start && sa.end===sm.end;
      return false;
    }
    if(a.extraction?.kind==='browser-rendered-frame' || m.extraction?.kind==='browser-rendered-frame') {
      if(a.extraction?.kind==='browser-rendered-frame' && m.extraction?.kind==='browser-rendered-frame') {
        return a.extraction.sourceSha256.toLowerCase() === m.extraction.sourceSha256.toLowerCase() &&
          (a.extraction.outputSelector || '') === (m.extraction.outputSelector || '');
      }
      const aHtml = a.extraction?.kind==='browser-rendered-frame' ? a.extraction.sourceSha256.toLowerCase() : null;
      const mHtml = m.extraction?.kind==='browser-rendered-frame' ? m.extraction.sourceSha256.toLowerCase() : null;
      if(aHtml && m.sha256 && m.sha256.toLowerCase() === aHtml) return true;
      if(mHtml && a.sha256 && a.sha256.toLowerCase() === mHtml) return true;
      return false;
    }
    if(m.sha256 && a.sha256)return m.sha256===a.sha256;
    if(!m.source || canonicalUrl(m.source)!==canonicalUrl(a.source))return false;
    // A source page/transcript may publish many independent outputs. Its URL
    // is not an image identity; compare the reviewed extraction selector.
    if(a.extraction || m.extraction) {
      if(!a.extraction || !m.extraction || a.extraction.kind!==m.extraction.kind)return false;
      if(a.extraction.kind==='discussion-zip-svg')return a.extraction.member===m.extraction.member && a.extraction.sourceSha256===m.extraction.sourceSha256;
      if(a.extraction.kind==='source-html-code')return a.extraction.model===m.extraction.model && String(a.extraction.run)===String(m.extraction.run) && a.extraction.sourceSha256===m.extraction.sourceSha256;
      return a.extraction.responseIndex===m.extraction.responseIndex && a.extraction.svgIndex===m.extraction.svgIndex && a.extraction.sourceSha256===m.extraction.sourceSha256;
    }
    return true;
  };

  const getCandidateHtmlSha = () => {
    for (const a of assets || []) {
      if (a.extraction?.kind==='browser-rendered-frame' && a.extraction.sourceSha256) {
        return a.extraction.sourceSha256.toLowerCase();
      }
    }
    for (const m of c?.media || []) {
      if (m.browserCapture?.sourceHtmlSha256) {
        return m.browserCapture.sourceHtmlSha256.toLowerCase();
      }
    }
    return '';
  };
  const candidateHtmlSha = getCandidateHtmlSha();
  const candidateSelector=assets.find(a=>a.extraction?.kind==='browser-rendered-frame')?.extraction?.outputSelector ||
    c.media?.find(a=>a.browserCapture)?.browserCapture?.outputSelector ||
    reviewedBrowserOutputSelector(c.sourceUrl,c.model,candidateHtmlSha);

  for (const x of existing) {
    if (x.id===c.id) return x.id;
    const segments=assets.filter(a=>a.extraction?.kind==='reviewed-video-segment');
    if(segments.length && !(x.media || []).some(m=>m.extraction) &&
      segments.every(a=>(x.media || []).some(m=>m.sha256===a.extraction.sourceSha256)))return x.id;
    if (candidateHtmlSha) {
      const existingHtmlSha = (x.frameProvenance?.sourceHtmlSha256 ||
        (x.media || []).find(m => m.extraction?.kind === 'browser-rendered-frame')?.extraction?.sourceSha256 ||
        (x.media || []).find(m => m.sha256?.toLowerCase() === candidateHtmlSha)?.sha256 ||
        '').toLowerCase();
      const existingSelector=x.frameProvenance?.outputSelector ||
        (x.media || []).find(m=>m.extraction?.kind==='browser-rendered-frame')?.extraction?.outputSelector ||
        reviewedBrowserOutputSelector(x.sourceUrl,x.model,existingHtmlSha);
      if (existingHtmlSha && existingHtmlSha === candidateHtmlSha && existingSelector===candidateSelector) {
        return x.id;
      }
    }
    if (assets.every(a=>(x.media || []).some(m=>sameAsset(a,m)))) return x.id;
  }
  return '';
}

export function makeRecord(c, assets, updated) {
  validateCandidate(c);
  const title=localized(c.title),notes=localized(c.notes),rights=localized(c.rights);
  const media=assets.map((a,i)=>({src:a.src,source:a.source,sha256:a.sha256,...(a.extraction?{extraction:a.extraction}:{}),...(a.posterProvenance?{posterProvenance:a.posterProvenance}:{}),...(c.media[i].detailOnly?{detailOnly:true}:{}),caption:localized(c.media[i].caption || {zh:'原始输出',en:'Original output'}).zh,captionEn:localized(c.media[i].caption || {zh:'原始输出',en:'Original output'}).en,poster:a.poster || ''}));
  const recordPath='/specimens/'+c.id+'/';
  return {id:c.id,originalId:c.id,kind:c.referenceOnly?'reference':'timeline',title:title.zh,model:c.model,author:c.author,date:c.date,month:c.date.slice(0,7),
    ...(c.referenceOnly?{referenceOnly:true,benchmarkCollection:c.benchmarkCollection}:{}),
    notes:notes.zh,source:'community',sourceLabel:'社区记录',sourceUrl:c.sourceUrl,format:c.format,
    formatLabel:{svg:'静态 SVG',image:'图像',animation:'动画','3d':'三维作品',game:'游戏 / 交互',video:'视频',audio:'音频',other:'其他媒体'}[c.format],originalForm:c.format,
    originalLevel:c.variant || '',promptCategory:c.promptCategory || 'classic',promptStatus:c.prompt || '来源未完整提供逐条提示词，请查看原始链接',dateBasis:c.dateBasis || 'source-publication',
    mediaStatus:'local',mediaNote:'',media,thumbnail:assets[0].poster || assets[0].src,demoUrl:'',externalUrl:c.externalUrl || '',sourceCodeUrl:c.sourceCodeUrl || '',
    path:recordPath,url:'https://pelicanmap.aveniqa.com'+recordPath,markdown:recordPath+'index.md',updated,rights:rights.zh,
    i18n:{en:{title:title.en,model:c.modelEn || c.model,...(c.authorEn?{author:c.authorEn}:{}),notes:notes.en,rights:rights.en,promptStatus:c.prompt || 'The source does not provide the complete per-run prompt; see the original link',promptCategory:'Source-documented test'}},
    ingestion:{sourceChecked:true,imagesChecked:true,sourceVerification:'source-checked',evidence:c.evidence},
    unitType:c.unitType,reviewedModelNames:[c.model],modelClaimStatus:'source-reported-not-independently-authenticated',generationMethod:c.generationMethod,codeGenerationEvidence:c.codeGenerationEvidence,
    ...(c.datePrecision?{datePrecision:c.datePrecision}:{}),...(c.generationConditions?{generationConditions:c.generationConditions}:{}),
    ...(c.authorDefault===true?{authorDefault:true}:{}),
    ...(c.parentId?{parentId:c.parentId}:{}),...(c.representativeOf?{representativeOf:c.representativeOf}:{}),...(c.modelRunGroup?{modelRunGroup:c.modelRunGroup}:{}),
    ...(c.datasetSample ? {datasetSample:c.datasetSample}: {}),...(c.sourcePublicationDate ? {sourcePublicationDate:c.sourcePublicationDate}: {}),...(c.sourceResponseTimestamp?{sourceResponseTimestamp:c.sourceResponseTimestamp}:{}),
    ...(assets[0].extraction?.kind==='browser-rendered-frame'?{frameProvenance:{
      sourceHtml:assets[0].source,
      sourceHtmlSha256:assets[0].extraction.sourceSha256,
      ...(assets[0].extraction.outputSelector?{outputSelector:assets[0].extraction.outputSelector}:{}),
      frameSha256:assets[0].extraction.frameSha256,
      viewport:assets[0].extraction.viewport,
      method:assets[0].extraction.method}}:{}),
    ...(assets[0].extraction?.kind==='faithful-crop'?{cropProvenance:{
      original:media.find(x=>x.sha256===assets[0].extraction.sourceSha256 && x.detailOnly)?.src,
      crop:assets[0].src,box:assets[0].extraction.box,
      sourceSha256:assets[0].extraction.sourceSha256,cropSha256:assets[0].sha256,
      pixelSha256:assets[0].extraction.pixelSha256}}:{})};
}

const originalWrites = new Map();
async function writeOriginal(file,bytes) {
  if(originalWrites.has(file)){
    await originalWrites.get(file);
    if(digest(await fs.readFile(file))!==digest(bytes))throw Error('Refusing to replace original '+file);
    return;
  }
  const operation=writeOriginalOnce(file,bytes);
  originalWrites.set(file,operation);
  try{await operation;}catch(error){originalWrites.delete(file);throw error;}
}
async function writeOriginalOnce(file,bytes) {
  await fs.mkdir(path.dirname(file),{recursive:true});
  try {await fs.writeFile(file,bytes,{flag:'wx'});}
  catch(e) {if(e.code!=='EEXIST')throw e; if(digest(await fs.readFile(file))!==digest(bytes))throw Error('Refusing to replace original '+file);}
}

const downloaded = new Map();
async function download(url) {
  if(downloaded.has(url))return downloaded.get(url);
  const operation=downloadOriginal(url);
  downloaded.set(url,operation);
  try{return await operation;}catch(error){downloaded.delete(url);throw error;}
}
async function downloadOriginal(url) {
  if (!hosts.has(new URL(url).hostname)) throw Error('Unreviewed download host');
  const headers={'User-Agent':'PelicanMap-Collector/1.0'};
  // Arena serves the complete artwork only to an iframe navigation.
  if(url===ASTRALYN_ARENA_URL)headers['Sec-Fetch-Dest']='iframe';
  const r=await fetch(url,{headers,signal:AbortSignal.timeout(60000)});
  if(!r.ok)throw Error('Media HTTP '+r.status+' '+url+([401,403,429].includes(r.status)?' — use the authorized signed-in Chrome public read-only fallback; do not bypass challenges or execute upstream code':''));
  const maximum=url==='https://video.twimg.com/amplify_video/2112886407135973376/vid/avc1/3442x2160/NsMV2F-S1fj4iz1W.mp4?tag=29' ? 150*1024*1024 : 100*1024*1024;
  if(Number(r.headers.get('content-length'))>maximum)throw Error('Oversize media');
  const bytes=Buffer.from(await r.arrayBuffer());
  if(bytes.length<100 || bytes.length>maximum)throw Error('Invalid media size');
  return bytes;
}

export async function faithfulCrop(original, specification){
  if(digest(original)!==specification.sourceSha256)throw Error('Crop source hash mismatch');
  const metadata=await sharp(original,{limitInputPixels:40000000}).metadata();
  if(!['png','jpeg','webp'].includes(metadata.format))throw Error('Faithful crops require an original raster image');
  const {left,top,width,height}=specification.crop;
  if(left+width>metadata.width || top+height>metadata.height)throw Error('Crop is outside the original image');
  const pixels=await sharp(original).extract(specification.crop).ensureAlpha().raw().toBuffer();
  const output=await sharp(original).extract(specification.crop).png().toBuffer();
  const actual=await sharp(output).ensureAlpha().raw().toBuffer();
  if(!actual.equals(pixels))throw Error('Faithful crop pixels changed');
  return {bytes:output,pixelSha256:digest(pixels),box:[left,top,left+width,top+height]};
}

export async function archiveAsset(m,mediaDir,relativeDir,format,evidence) {
  if(m.browserCapture){
    const {capturePath,sha256:captureSha256,sourceHtmlSha256,viewport,method,demoPath}=m.browserCapture;
    const htmlBytes=m.reviewedSourceAsset ? await readReviewedSourceAsset(m,ROOT) : await download(m.url);
    if(digest(htmlBytes)!==sourceHtmlSha256.toLowerCase())throw Error('browserCapture source HTML hash mismatch');
    const resolvedCapturePath=assertSafeCapturePath(capturePath);
    const frameBytes=await fs.readFile(resolvedCapturePath);
    if(digest(frameBytes)!==captureSha256.toLowerCase())throw Error('browserCapture frame image hash mismatch');
    const image=sharp(frameBytes,{limitInputPixels:40000000});
    const meta=await image.metadata();
    validateImageExtension(m.filename,meta);
    const stats=await image.stats();
    if(!meta.width || !meta.height || meta.width<10 || meta.height<10 || stats.channels.every(x=>x.stdev<0.5))throw Error('Blank or invalid captured frame image');
    if(demoPath){
      const {webDemoFile,publicDemoFile}=assertSafeDemoPath(demoPath);
      await writeOriginal(webDemoFile,htmlBytes);
      await fs.mkdir(path.dirname(publicDemoFile),{recursive:true});
      await fs.writeFile(publicDemoFile,htmlBytes);
    }
    const file=path.join(mediaDir,safeName(m.filename));
    await writeOriginal(file,frameBytes);
    const extraction={
      kind:'browser-rendered-frame',
      sourceSha256:sourceHtmlSha256,
      frameSha256:captureSha256,
      viewport:viewport || {width:1280,height:800},
      method:method || 'headless-chrome-screenshot'
    };
    if(m.browserCapture.outputSelector)extraction.outputSelector=m.browserCapture.outputSelector;
    return {
      src:relativeDir+'/'+m.filename,
      source:m.url,
      sha256:captureSha256,
      poster:'',
      bytes:frameBytes.length,
      extraction
    };
  }
  const hls=m.hls ? await assembleReviewedHls(m,evidence,path.join(mediaDir,m.filename+'-hls')) : null;
  const original=hls ? hls.bytes : m.reviewedSourceAsset ? await readReviewedSourceAsset(m,ROOT) : m.reviewedLocalOriginal ? await fs.readFile(await fs.realpath(cropPath(ROOT,m.reviewedLocalOriginal))) : await download(m.url);
  const segment=m.reviewedVideoSegment ? await readReviewedVideoSegment(m,original,ROOT) : null;
  const videoCrop=m.reviewedVideoCrop ? await readReviewedVideoCrop(m,original,ROOT) : null;
  const videoPanel=m.reviewedVideoPanel ? await readReviewedVideoPanel(m,original,ROOT) : null;
  const crop=m.crop ? await faithfulCrop(original,m) : null;
  const bytes=m.discussionSvg ? extractDiscussionSvg(original,m) : videoPanel ? videoPanel.bytes : videoCrop ? videoCrop.bytes : segment ? segment.bytes : crop ? crop.bytes : m.svgFromHardPrompts ? extractHardPromptsSvg(original,m.sourceModel,m.sourceRun) : m.svgFromTranscript ? extractTranscriptSvg(original,{...m,allowAnimation:format==='animation'}) : original,sha256=digest(bytes);
  if(m.sha256 && sha256!==m.sha256.toLowerCase())throw Error('Source hash mismatch');
  const file=path.join(mediaDir,safeName(m.filename));
  const ext=path.extname(file).toLowerCase();
  if(ext==='.svg')validateSvg(bytes,{allowAnimation:format==='animation'});
  let poster='',posterProvenance;
  if(['.mp4','.webm'].includes(ext)) {
    if(ext==='.mp4' && bytes.toString('ascii',4,8)!=='ftyp')throw Error('Not an MP4');
    await writeOriginal(file,bytes);
    const probe=spawnSync('ffprobe',['-v','error','-show_entries','format=duration:stream=codec_type,width,height','-of','json',file],{encoding:'utf8',windowsHide:true});
    if(probe.status!==0)throw Error('Invalid video '+probe.stderr);
    const info=JSON.parse(probe.stdout);
    if(!info.streams.some(x=>x.codec_type==='video' && x.width>10 && x.height>10) || !(Number(info.format.duration)>0))throw Error('Missing video track');
    let posterName=m.filename.replace(/\.[^.]+$/,'-poster.jpg'),posterFile=path.join(mediaDir,posterName);
    let savedPoster=false;
    if(m.frameTime!==undefined && m.frameTime>=Number(info.format.duration))throw Error('Reviewed frame is outside video duration');
    if(m.posterUrl && m.frameTime===undefined) {
      try{
        const preview=await download(m.posterUrl),previewMeta=await sharp(preview).metadata();
        if(!['png','jpeg','webp'].includes(previewMeta.format))throw Error('Upstream video preview must be a raster image');
        posterName=m.filename.replace(/\.[^.]+$/,'-poster.'+(previewMeta.format==='jpeg'?'jpg':previewMeta.format));
        posterFile=path.join(mediaDir,posterName);
        await writeOriginal(posterFile,preview);savedPoster=true;posterProvenance={kind:'upstream-preview',source:m.posterUrl};
      }
      catch(e){if(!e.message.startsWith('Media HTTP'))throw e;}
    }
    if(!savedPoster) {
      const ffmpeg=process.env.PELICAN_FFMPEG || 'ffmpeg';
      // A reviewed frame overrides an upstream blank opening poster. Never
      // overwrite an original or an earlier poster when rerunning a batch.
      const frameTime=m.frameTime ?? Math.min(1,Number(info.format.duration)/2);
      const result=spawnSync(ffmpeg,['-v','error','-nostdin','-ss',String(frameTime),'-i',file,'-frames:v','1','-vf','scale=960:-1','-f','image2pipe','-vcodec','mjpeg','-'],{windowsHide:true,maxBuffer:20*1024*1024});
      if(result.status!==0)throw Error('Poster extraction failed '+result.stderr?.toString());
      // Shared originals can appear as attachments to several outputs. Verify
      // an existing poster against the same source frame; never overwrite it.
      try{
        const existing=await fs.readFile(posterFile);
        if(!existing.equals(result.stdout)){
          const a=await sharp(existing).raw().toBuffer({resolveWithObject:true});
          const b=await sharp(result.stdout).raw().toBuffer({resolveWithObject:true});
          if(JSON.stringify(a.info)!==JSON.stringify(b.info) || !a.data.equals(b.data))throw Error('Existing poster differs from the reviewed source frame');
        }
      }catch(e){if(e.code!=='ENOENT')throw e;await writeOriginal(posterFile,result.stdout);}
      posterProvenance={kind:'original-video-frame',source:m.url,sourceSha256:sha256,frameTime};
    }
    const metadata=await sharp(posterFile).metadata();
    validateImageExtension(posterName,metadata);
    const stats=await sharp(posterFile).stats();
    if(!metadata.width || !metadata.height || stats.channels.every(x=>x.stdev<0.5))throw Error('Blank or invalid video poster; review another real frame');
    posterProvenance.sha256=digest(await fs.readFile(posterFile));
    poster=relativeDir+'/'+posterName;
  } else if(['.mp3','.m4a','.wav','.ogg','.flac'].includes(ext)) {
    await writeOriginal(file,bytes);
    const probe=spawnSync('ffprobe',['-v','error','-show_entries','format=duration:stream=codec_type','-of','json',file],{encoding:'utf8',windowsHide:true});
    if(probe.status!==0)throw Error('Invalid audio '+probe.stderr);
    const info=JSON.parse(probe.stdout);
    if(!info.streams.some(x=>x.codec_type==='audio') || !(Number(info.format.duration)>0))throw Error('Missing audio track');
  } else {
    const image=sharp(bytes,{limitInputPixels:40000000});
    const meta=await image.metadata();
    validateImageExtension(m.filename,meta);
    let display=image;
    if(m.posterUrl) {
      const preview=await download(m.posterUrl),previewMeta=await sharp(preview).metadata();
      if(!['png','jpeg','webp'].includes(previewMeta.format))throw Error('Upstream preview must be a raster image');
      const posterName=m.filename.replace(/\.[^.]+$/,'-poster.'+(previewMeta.format==='jpeg'?'jpg':previewMeta.format));
      await writeOriginal(path.join(mediaDir,posterName),preview);
      poster=relativeDir+'/'+posterName;display=sharp(preview);
      posterProvenance={kind:'upstream-preview',source:m.posterUrl,sha256:digest(preview)};
    }
    const stats=await display.stats();
    if(!meta.width || !meta.height || meta.width<10 || meta.height<10 || stats.channels.every(x=>x.stdev<0.5))throw Error('Blank or invalid image');
    await writeOriginal(file,bytes);
  }
  const extraction=m.discussionSvg ? {kind:'discussion-zip-svg',member:m.discussionSvg,sourceSha256:digest(original)} : videoPanel ? videoPanel.extraction : videoCrop ? videoCrop.extraction : segment ? segment.extraction : crop?{kind:'faithful-crop',sourceSha256:digest(original),box:crop.box,pixelSha256:crop.pixelSha256}:hls ? {...hls.extraction,sources:hls.extraction.sources.map(x=>({...x,src:relativeDir+'/'+m.filename+'-hls/'+x.filename}))} : m.svgFromHardPrompts?{kind:'source-html-code',sourceSha256:digest(original),model:m.sourceModel,run:m.sourceRun}:m.svgFromTranscript?{kind:'transcript-response',sourceSha256:digest(original),responseIndex:m.responseIndex ?? 'last',svgIndex:m.svgIndex ?? 0}:null;
  return {src:relativeDir+'/'+m.filename,source:m.url,sha256,poster,bytes:bytes.length,...(posterProvenance?{posterProvenance}:{}),...(extraction?{extraction}:{})};
}

export async function importBatch(manifestPath) {
  const manifestBytes=await fs.readFile(manifestPath);
  const manifest=JSON.parse(manifestBytes.toString('utf8'));
  if(manifest.reviewed!==true || !/^[a-z0-9-]+$/.test(manifest.batch || ''))throw Error('Batch must be explicitly reviewed');
  const cases=manifest.cases;
  if(!Array.isArray(cases))throw Error('Missing reviewed cases');
  cases.forEach(validateCandidate);
  const additionsPath=path.join(ROOT,'site/additions.json');
  const additions=JSON.parse(await fs.readFile(additionsPath,'utf8'));
  const catalog=JSON.parse(await fs.readFile(path.join(ROOT,'site/catalog.json'),'utf8')).items;
  const existing=[...catalog,...additions];
  // Compare exact source bytes, not just source URLs; re-uploads are not new outputs.
  for(const x of existing)for(const m of x.media || []) {
    if(!m.sha256 && m.src.startsWith('/media/')) {
      try{m.sha256=digest(await fs.readFile(path.join(ROOT,'pelican-web',m.src.slice(1))));}catch(e){if(e.code!=='ENOENT')throw e;}
    }
  }
  const relativeDir='/media/collected/'+manifest.batch,mediaDir=path.join(ROOT,'pelican-web',relativeDir.slice(1));
  const policy=JSON.parse(await fs.readFile(path.join(ROOT,'site/collecting-policy.json'),'utf8'));
  const audit={batch:manifest.batch,checkedAt:new Date().toISOString(),policyVersion:policy.version,reviewer:'maintaining-agent',requiresPerBatchUserApproval:policy.publicationAuthority.requiresPerBatchUserApproval,modelPositionDerivation:'tools/model_chronology.py; never overwrite artwork date or verified release facts',before:catalog.length,added:[],duplicates:[],failed:[]};
  // Bounded concurrent archival; commit and deduplicate in manifest order.
  // Large batches have no artwork cap and do not race additions writes.
  const prepared=new Array(cases.length);
  let cursor=0;
  await Promise.all(Array.from({length:Math.min(4,cases.length)},async()=>{
    while(cursor<cases.length) {
      const index=cursor++,c=cases[index];
      if(existing.some(x=>x.id===c.id)){prepared[index]={existing:c.id};continue;}
      try {
        const assets=[];
        for(const m of c.media)assets.push(await archiveAsset(m,mediaDir,relativeDir,c.format,c.evidence));
        prepared[index]={assets};
      }catch(e){prepared[index]={error:e.message};}
    }
  }));
  for(const [index,c] of cases.entries()) {
    if(existing.some(x=>x.id===c.id)){audit.duplicates.push({id:c.id,existing:c.id});continue;}
    try {
      if(prepared[index].error)throw Error(prepared[index].error);
      const assets=prepared[index].assets;
      const duplicate=duplicateOf(c,assets,existing);
      if(duplicate){audit.duplicates.push({id:c.id,existing:duplicate});continue;}
      const collectedDate=new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Shanghai'}).format(new Date());
      const record=makeRecord(c,assets,collectedDate);
      additions.push(record);existing.push(record);audit.added.push({id:c.id,sourceUrl:c.sourceUrl,assets});
    } catch(e){audit.failed.push({id:c.id,error:e.message});}
    if((audit.added.length+audit.duplicates.length+audit.failed.length)%20===0) console.log(JSON.stringify({processed:audit.added.length+audit.duplicates.length+audit.failed.length,total:cases.length}));
  }
  const archiveDir=path.join(ROOT,'pelican-archive/research',manifest.batch);
  await fs.mkdir(archiveDir,{recursive:true});
  // Archive the exact reviewed input before committing additions. Formatting
  // differences must never leave records committed without their source receipt.
  await writeOriginal(path.join(archiveDir,'reviewed-manifest.json'),manifestBytes);
  await fs.writeFile(additionsPath,JSON.stringify(additions,null,2)+'\n');
  await fs.writeFile(path.join(archiveDir,'import-audit.json'),JSON.stringify(audit,null,2)+'\n');
  await writeOriginal(path.join(archiveDir,'import-'+audit.checkedAt.replace(/[:.]/g,'-')+'.json'),Buffer.from(JSON.stringify(audit,null,2)));
  console.log(JSON.stringify({batch:audit.batch,added:audit.added.length,duplicates:audit.duplicates.length,failed:audit.failed,records:additions.length}));
  return audit;
}

if(process.argv[1] && import.meta.url===pathToFileURL(path.resolve(process.argv[1])).href) {
  const audit=await importBatch(path.resolve(process.argv[2]));
  if(audit.failed.length)process.exitCode=1;
}
