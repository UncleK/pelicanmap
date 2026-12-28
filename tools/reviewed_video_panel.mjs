// Explicitly reviewed comparisons; this is not a general media execution API.
import fs from 'node:fs/promises';
import path from 'node:path';
import crypto from 'node:crypto';
import {spawnSync} from 'node:child_process';
import {cropPath} from './reviewed_video_crop.mjs';

const digest=b=>crypto.createHash('sha256').update(b).digest('hex');
export const PANELS={
  "https://x.com/xKaka1456/status/2137185450339213406": {"url": "https://video.twimg.com/amplify_video/2137184541727203328/vid/avc1/3840x2160/EpsbAxuGExubqzPT.mp4?tag=29", "sha256": "67322f201cc1a1d332f4238ae95eeb6a5281819eb9809cab5258870065845403", "width": 3840, "height": 2160, "frames": 1661, "fps": 60, "boxes": [[0, 0, 1920, 1080], [0, 1080, 1920, 1080]], "ranges": [[300, 1661]], "models": ["GPT-6.3 Astra", "Gemini Neon 2 (source label)"], "format": "3d", "method": "ffmpeg:lossless-panel-preserve-color-and-timing", "presentationTimeBase": "1:15360"},
  "https://x.com/peiyuankp/status/2136310950219169835": {"url": "https://video.twimg.com/amplify_video/2136310841247170560/vid/avc1/1280x544/2qHXwLT4gDHr6LSQ.mp4?tag=29", "sha256": "2006495885e0926f9bb9fd9c898c53c81877aff85328b7dbaf2f63b7b3d008f3", "width": 1280, "height": 544, "frames": 299, "fps": 30, "boxes": [[8, 86, 630, 356], [642, 86, 630, 356]], "ranges": [[0, 299]], "models": ["HY 4.1 Flash", "Kimi K3.2 Flash"], "format": "animation", "method": "ffmpeg:lossless-panel-preserve-color-and-timing", "presentationTimeBase": "1:90000"},
  "https://x.com/budzbos/status/2135700404037996815": {"url": "https://video.twimg.com/amplify_video/2135700378687553538/vid/avc1/854x720/rPQgEVgSdEdlBk2b.mp4?tag=29", "sha256": "2ee0bab4782ee23be2d59306159876fff22adeba7f59017f9625b137aa207caf", "width": 854, "height": 720, "frames": 900, "fps": 30, "boxes": [[0, 0, 426, 360], [428, 0, 426, 360], [0, 360, 426, 360], [428, 360, 426, 360]], "ranges": [[0, 900]], "models": ["Claude Sonnet 5.6", "Claude Opus 5.6", "Claude Sonnet 5.5", "Claude Opus 5.5"], "format": "animation", "method": "ffmpeg:lossless-panel-preserve-color-and-timing", "presentationTimeBase": "1:15360"},
  "https://x.com/SUOHA_AI/status/2133985575669498119": {"url": "https://video.twimg.com/amplify_video/2133985306588119040/vid/avc1/1280x1444/dYQCl8rKhGBNQncK.mp4?tag=29", "sha256": "0df83aa803acc4b7c6ba5455b8536c2a500bfe7a338c04b6a46dd37621811bfd", "width": 1280, "height": 1444, "frames": 540, "fps": 30, "boxes": [[0, 0, 1280, 720], [0, 724, 1280, 720]], "ranges": [[0, 540]], "models": ["Gemini 4 Hydrogen", "Gemini Helium"], "format": "3d", "method": "ffmpeg:lossless-panel-preserve-color-and-timing", "presentationTimeBase": "1:15360"},
  'https://x.com/notjazii/status/2129223856821039248':{
    url:'https://video.twimg.com/amplify_video/2129223800797732864/vid/avc1/720x932/KXwFcvUqHhBlGV9u.mp4?tag=29',
    sha256:'38ec62e73b3c00519ff60e21cab0603658ecfdac0377a71196fba1b0f38f388e',
    width:720,height:932,frames:720,fps:60,
    boxes:[[0,26,720,430],[0,482,720,450]],ranges:[[0,720]],
    models:['GPT-6.2 Astra','GPT-6.3 Astra（疑似路由）'],format:'animation',
    method:'ffmpeg:lossless-panel-preserve-color-and-timing',presentationTimeBase:'1:15360'},
  "https://x.com/laopai1990/status/2121985114766967052":{"url":"https://video.twimg.com/amplify_video/2121983341713129472/vid/avc1/2940x1732/F91V9pWO1PreQczi.mp4?tag=29","sha256":"732bfa2635e437a86e4a7691752516511083f47a78f6a54947b0fd5a3ebc8973","width":2940,"height":1732,"frames":511,"fps":50.93023255813954,"boxes":[[1304,446,1628,1018]],"ranges":[[0,511]],"models":["GPT-6.2 Astra（灰度，来源标注）"],"format":"animation","method":"ffmpeg:lossless-panel-preserve-color-and-timing","presentationTimeBase":"1:60000"},
  "https://x.com/laopai1990/status/2121989622024835460":{"url":"https://video.twimg.com/amplify_video/2121988960398536704/vid/avc1/2940x1732/_nmGi9DunMCUM5uh.mp4?tag=29","sha256":"9e67974c10e1d37543d5ab94f1cbf3431436b9d7f88300354a99410e1e8b4f38","width":2940,"height":1732,"frames":968,"fps":53.82761816496756,"boxes":[[1304,340,1628,1154]],"ranges":[[321,585]],"models":["GPT-6.2 Astra（灰度，来源标注）"],"format":"3d","method":"ffmpeg:lossless-panel-preserve-color-and-timing","presentationTimeBase":"1:60000"},
  'https://x.com/teddyaisi/status/2120858620795748859':{
    url:'https://video.twimg.com/amplify_video/2120858422228942848/vid/avc1/1280x720/CaNX-AgtY3d0VTED.mp4?tag=29',
    sha256:'c585d1caecb6d685912c91eb3c6f46765d73b2f0933a8b9e98a400f18c5fe4bd',
    width:1280,height:720,frames:288,fps:24,
    boxes:[[8,8,416,704],[432,8,416,704],[856,8,416,704]],ranges:[[0,288]],
    models:['GPT-6.1 Sol','GPT-6 Astra','GPT-6.1 Terra'],
    method:'ffmpeg:lossless-panel-preserve-color-and-timing'},
  'https://x.com/MOPS_PUGS/status/2120002841532125235':{
    url:'https://video.twimg.com/amplify_video/2120002345509814272/vid/avc1/1080x1350/-5EEoL5lUeDYek-K.mp4?tag=29',
    sha256:'a563f4f19e077c95e46d6fe119aca604c093865689e0b0cf6cdcd9e19a960496',
    width:1080,height:1350,frames:450,fps:30,
    boxes:[[58,490,470,294],[550,488,474,294]],ranges:[[15,165]],
    models:['Claude Fable 5.2','Claude Haiku 5.5'],
    method:'ffmpeg:lossless-panel-preserve-color-and-timing'},
  'https://x.com/YxzRainy/status/2117961593199992899':{
    url:'https://video.twimg.com/amplify_video/2117961511121612800/vid/avc1/1760x2346/KaerrS_ndvpuHlMT.mp4?tag=29',
    sha256:'5c707b21387a5b913f5914bb71df067e46629db32f6d39b0ba63bcafde3c1be9',
    width:1760,height:2346,frames:1423,fps:60,
    boxes:[[0,1160,1760,1186]],ranges:[[960,1392]],models:['Hy4'],
    format:'3d',method:'ffmpeg:lossless-panel-preserve-color-and-timing'},
  'https://x.com/JeffDean/status/2024525132266688757':{
    url:'https://video.twimg.com/amplify_video/2024525037299281920/vid/avc1/1920x1080/PTCLfky51Ho6U6v8.mp4?tag=21',
    sha256:'600080cae3d22c463e6bf369d0636b38bafab2536e3e93540a1ce3ad9ac08a91',
    width:1920,height:1080,frames:750,fps:25,
    boxes:[[36,140,908,680],[976,140,908,680]],ranges:[[0,135]],
    models:['Gemini 3 Pro','Gemini 3.1 Pro']},
  "https://x.com/leo114119/status/2118344638583255484":{"url":"https://video.twimg.com/amplify_video/2118344212668461056/vid/avc1/1080x1504/exX-LzByM5MNCFoH.mp4?tag=29","sha256":"9defc5970bc354b8fb31ce14f42982578fa462bba368833a2a3e1960176eb6a3","width":1080,"height":1504,"frames":462,"fps":30,"boxes":[[0,0,1080,754],[0,762,1080,742]],"ranges":[[0,462]]},
  "https://x.com/noclipepe/status/2118102232780480804":{"url":"https://video.twimg.com/amplify_video/2118100251852615680/vid/avc1/1200x1200/y9VXW4s3SeSlN_c5.mp4?tag=29","sha256":"931c297f41c1d820da5753acb011f9f249fff0e02a71b004ea0c8bb17c5b1bf5","width":1200,"height":1200,"frames":858,"fps":30,"boxes":[[52,86,530,532],[616,86,530,532],[52,632,530,534],[616,632,530,534]],"ranges":[[30,90]]},
  "https://x.com/bangbuilds/status/2117994190667997406/video/1":{"url":"https://video.twimg.com/amplify_video/2117993451765841920/vid/avc1/1838x1080/Q1ovM12OsMvPoLRw.mp4?tag=29","sha256":"1bf79e7a77cf4e4bba8acc2fa2eb057360ffb2d2f92b07813e84c928096611a2","width":1838,"height":1080,"frames":383,"fps":30.0,"boxes":[[784,214,1024,696]],"ranges":[[0,383]]},
  "https://x.com/bangbuilds/status/2117994190667997406/video/2":{"url":"https://video.twimg.com/amplify_video/2117993467049893889/vid/avc1/1894x1080/ePas7zaxbOwiwKdn.mp4?tag=29","sha256":"adba0648ed3d6921619e7151cf4982ec3283fac65900e8587ad9ed9ea256a113","width":1894,"height":1080,"frames":311,"fps":30.0,"boxes":[[978,296,888,618]],"ranges":[[0,311]]},
  "https://x.com/xueyu1125/status/2117951147239682360":{"url":"https://video.twimg.com/amplify_video/2117950927961485312/vid/avc1/1326x1068/TnBMnA7Xk_2Eiu7C.mp4?tag=29","sha256":"d4d0062beabf95f62dfb3da6c3ef7aa01764d1668aad91dfda4900a93d135506","width":1326,"height":1068,"frames":586,"fps":30.0,"boxes":[[0,0,674,440],[714,0,612,440],[0,554,680,400],[716,554,610,400]],"ranges":[[0,586]]},
  "https://x.com/china_stonerao/status/2117198598073192595":{"url":"https://video.twimg.com/amplify_video/2117198391939932160/vid/avc1/856x720/XYVvdVBQ9_JQXhzR.mp4?tag=14","sha256":"e3fffddcac14bc4552f8904d5f8c192c068e178ec51e35a89ce5f768cf23525a","width":856,"height":720,"frames":176,"fps":30,"boxes":[[0,0,428,360],[428,0,428,360],[0,360,428,360],[428,360,428,360]],"ranges":[[0,176]]},
  "https://x.com/Delroy715/status/2117259793669013728":{"url":"https://video.twimg.com/amplify_video/2117259526965698560/vid/avc1/1920x1080/2QuoHZ1j3lpx2m_9.mp4?tag=29","sha256":"ea3fad0005d4ce3dc7c030d67312dad5bf0463011173dceb5a2857c9cbe2a335","width":1920,"height":1080,"frames":300,"fps":30,"boxes":[[0,212,960,540]],"ranges":[[0,300]]},
  "https://x.com/evals_ag/status/2117148447983935908":{"url":"https://video.twimg.com/amplify_video/2117148361501626368/vid/avc1/1920x1080/xBKEuVpHiPbwuLY9.mp4?tag=29","sha256":"7f76bdce39da9094722548ee4c1de03edcf13e708f0347bc2ff75849480557d4","width":1920,"height":1080,"frames":360,"fps":30,"boxes":[[0,0,960,540],[960,0,960,540],[0,540,960,540],[960,540,960,540]],"ranges":[[0,360]]},
  "https://x.com/evals_ag/status/2117160278395936772":{"url":"https://video.twimg.com/amplify_video/2117159971846844416/vid/avc1/1920x1080/NsCgB1-uuhUy9UAV.mp4?tag=29","sha256":"b3be887e7cab11f2598d7c7a1c2978940551f144b90b6cc84201474b80213cd3","width":1920,"height":1080,"frames":360,"fps":30,"boxes":[[0,0,960,540],[960,0,960,540],[0,540,960,540],[960,540,960,540]],"ranges":[[0,360]]},
  "https://x.com/evals_ag/status/2117281079975711172":{"url":"https://video.twimg.com/amplify_video/2117280987050889217/vid/avc1/1920x1080/CsLtG1Jo-ZiSo-Z2.mp4?tag=29","sha256":"16af6bff38edb9b7b13a7dece26480067be72e3c91eaf39f0e0c0c8bb0d59e64","width":1920,"height":1080,"frames":360,"fps":30,"boxes":[[0,0,960,540],[960,0,960,540],[0,540,960,540],[960,540,960,540]],"ranges":[[0,360]]},
  'https://x.com/chetaslua/status/2113503273361777086':{
    url:'https://video.twimg.com/amplify_video/2113502609416036352/vid/avc1/848x480/BgL8fXrUzL96hdQz.mp4?tag=29',
    sha256:'b41cb1175ead9b1f82a236325ef1e405dd5d022ed164639607e5fe801b9434e5',
    width:848,height:480,frames:300,fps:30,
    boxes:[[0,0,424,480],[424,0,424,480]],ranges:[[0,300]]},
  'https://x.com/abhinavflac/status/2113218148837257546':{
    url:'https://video.twimg.com/amplify_video/2113218040074850304/vid/avc1/1080x1208/PJn2hSECRUcsA9M9.mp4?tag=29',
    sha256:'a184dddfecf8d335c455c13b551980c299898f7ce1f6c0677093ca6ff2d86532',
    width:1080,height:1208,frames:231,fps:30,
    boxes:[[0,0,1080,608],[0,608,1080,600]],ranges:[[0,231]]},
  'https://x.com/sakeroux/status/2112473098201284875':{
    url:'https://video.twimg.com/amplify_video/2112472766100520960/vid/avc1/1280x720/I7rrItn3X_wK41PE.mp4?tag=14',
    sha256:'efd624190f6962fcea0e6bff2384952bfeba7bcf16de8e4a6955548bed616c08',
    width:1280,height:720,frames:960,fps:30,
    boxes:[[0,0,640,360],[640,0,640,360],[0,360,640,360],[640,360,640,360]],ranges:[[0,360],[360,960]]},
  'https://x.com/AgentSpaceAI/status/2113012455894868375':{
    url:'https://video.twimg.com/amplify_video/2112853138575441920/vid/avc1/1080x1080/Ng_uZHpg7GqggdIY.mp4?tag=29',
    sha256:'4b7ea39781cfd9cf908b80e47dd572cf664e7cfcd9c58f43a948aac852c7f2e4',
    width:1080,height:1080,frames:1624,fps:60,
    boxes:[[0,0,540,1080],[540,0,540,1080]],ranges:[[0,1624]]},
  "https://x.com/xiangxiang103/status/2114902354449547443":{"url":"https://video.twimg.com/amplify_video/2114902215869747200/vid/avc1/1550x1296/wn1-5wRNiVnuA6Cb.mp4?tag=29","sha256":"52603f854e693567feb7f469fa97ec7f126e6411830bafb63ec00c439585465f","width":1550,"height":1296,"frames":384,"fps":24,"boxes":[[40,188,720,480],[790,188,720,480],[40,776,720,480],[790,776,720,480]],"ranges":[[0,384]]},
  "https://x.com/hiwise_aigc/status/2115130734944129251":{"url":"https://video.twimg.com/amplify_video/2115129317734916096/vid/avc1/1080x1920/kqjwczlAxE6FAW6S.mp4?tag=29","sha256":"b3ac84df65eff412af8f07e14a1c75945b19b3f57b262b52a1827937e1961041","width":1080,"height":1920,"frames":928,"fps":60,"boxes":[[0,288,1080,680],[0,1276,1080,644]],"ranges":[[0,928]]},
  "https://x.com/trypalomino/status/2115120801351627229":{"url":"https://video.twimg.com/amplify_video/2115120766144442368/vid/avc1/2160x2160/yTFKL3lOtbItEqyq.mp4?tag=29","sha256":"29add64d18c2dca65416dd7173150e091f12764c3b955996fdc19096bb75cff0","width":2160,"height":2160,"frames":360,"fps":30,"boxes":[[0,0,1080,1080],[1080,0,1080,1080],[0,1080,1080,1080],[1080,1080,1080,1080]],"ranges":[[0,360]]},
  "https://x.com/YxzRainy/status/2114972070996226190":{"url":"https://video.twimg.com/amplify_video/2114972041233543168/vid/avc1/1080x1440/Lc-YHQidf4H_6JsZ.mp4?tag=29","sha256":"002b4202fa22f31092bc55c2054a09edb12ba64e5b6755dbd0d3d3628a4b6a05","width":1080,"height":1440,"frames":414,"fps":60,"boxes":[[0,0,1080,720],[0,720,1080,720]],"ranges":[[0,414]]},
  "https://x.com/YxzRainy/status/2115048659343782307":{"url":"https://video.twimg.com/amplify_video/2115048557342490624/vid/avc1/1816x3228/KfU8HOtcPIYkR49I.mp4?tag=29","sha256":"866b6582d55c675ca610808a881a937ae534bce1d6249033ca83088302c1c2ae","width":1816,"height":3228,"frames":1657,"fps":60,"boxes":[[0,1076,1816,1076]],"ranges":[[0,1657]]},
  "https://x.com/gibbsfree8660/status/2114913998265061392":{"url":"https://video.twimg.com/tweet_video/HVmvBE3XwAAvMJb.mp4","sha256":"fb8ac4d544277b220bbc736d666d103e7964d3623a5e7ae02b9901334234e4dd","width":1200,"height":674,"frames":180,"fps":20,"boxes":[[104,270,396,190],[606,206,584,328]],"ranges":[[0,180]]}
};

export function validateVideoPanel(c,m,root){
  const spec=PANELS[c.sourceUrl],s=m.reviewedVideoPanel;
  const boxIndex=spec?.boxes.findIndex(box=>JSON.stringify(box)===JSON.stringify(s?.box));
  if(!spec || !s || m.url!==spec.url || s.sourceSha256!==spec.sha256 ||
     c.format!==(spec.format ?? 'animation') || m!==c.media[0] || m.detailOnly ||
     !c.evidence.includes(c.sourceUrl) || !c.evidence.includes(m.url) ||
     !/^[a-f0-9]{64}$/.test(m.sha256||'') || !m.filename.endsWith('.mp4') ||
     s.method!==(spec.method ?? 'ffmpeg-skill/crop.py+cut.py:lossless-preserve-color') ||
     boxIndex===-1 || (spec.models && c.model!==spec.models[boxIndex]) ||
     !spec.ranges.some(range=>JSON.stringify(range)===JSON.stringify(s.frames)) ||
     ['crop','hls','browserCapture','svgFromHardPrompts','svgFromTranscript','reviewedVideoSegment','reviewedVideoCrop'].some(k=>m[k]!==undefined))
    throw Error('Panel extraction requires the exact reviewed source, panel and frame range');
  cropPath(root,s.sourcePath);cropPath(root,s.capturePath);
  if(s.sourcePath===s.capturePath || !c.media.slice(1).some(x=>x.detailOnly===true &&
    x.url===spec.url && x.sha256===spec.sha256 && !x.reviewedVideoPanel && !x.crop && !x.reviewedVideoSegment && !x.reviewedVideoCrop))
    throw Error('Panel extraction must retain the complete original recording');
}

function run(binary,args){
  const r=spawnSync(binary,args,{encoding:'utf8',windowsHide:true,maxBuffer:8*1024*1024,timeout:120000});
  if(r.status!==0 || r.stderr.trim())throw Error('Panel verification failed: '+(r.error?.message||r.stderr));
  return r.stdout;
}
async function checked(root,value){
  const file=await fs.realpath(cropPath(root,value)),base=await fs.realpath(path.resolve(root,'pelican-archive/research'));
  if(!file.startsWith(base+path.sep) || !(await fs.stat(file)).isFile())throw Error('Panel path escapes research');
  return file;
}
function probe(file){
  return JSON.parse(run('ffprobe',['-v','error','-show_entries','format=duration:stream=codec_type,width,height,avg_frame_rate,nb_frames,pix_fmt','-of','json',file]));
}
function hashes(file,filter,timeBase){
  const args=['-v','error','-nostdin','-i',file,'-map','0:v:0'];
  if(filter)args.push('-vf',filter);
  if(timeBase)args.push('-enc_time_base:v',timeBase);
  args.push('-fps_mode','passthrough','-f','framehash','-hash','sha256','-');
  return run(process.env.PELICAN_FFMPEG||'ffmpeg',args).split(/\r?\n/).filter(x=>x && !x.startsWith('#')).map(x=>{
    const p=x.split(',').map(x=>x.trim());return {pts:Number(p[2]),duration:Number(p[3]),size:Number(p[4]),hash:p[5]};
  });
}
export async function readReviewedVideoPanel(m,original,root){
  const s=m.reviewedVideoPanel,spec=Object.values(PANELS).find(x=>x.url===m.url);
  if(!spec || digest(original)!==spec.sha256)throw Error('Panel remote source hash mismatch');
  const source=await checked(root,s.sourcePath),capture=await checked(root,s.capturePath);
  const bytes=await fs.readFile(capture);
  if(digest(await fs.readFile(source))!==spec.sha256 || digest(bytes)!==m.sha256)
    throw Error('Panel source/output bytes changed');
  const before=probe(source),after=probe(capture),v=after.streams.find(x=>x.codec_type==='video'),sv=before.streams.find(x=>x.codec_type==='video');
  const [left,top,width,height]=s.box,[start,end]=s.frames;
  if(sv.width!==spec.width || sv.height!==spec.height || Number(sv.nb_frames)!==spec.frames ||
     v.width!==width || v.height!==height || Number(v.nb_frames)!==end-start || v.pix_fmt!==sv.pix_fmt ||
     Math.abs(Number(after.format.duration)-(end-start)/spec.fps)>0.1)
    throw Error('Panel dimensions, duration or frame count changed');
  const expected=hashes(source,`trim=start_frame=${start}:end_frame=${end},crop=${width}:${height}:${left}:${top},setpts=PTS-STARTPTS`,spec.presentationTimeBase);
  const actual=hashes(capture,undefined,spec.presentationTimeBase);
  // For the reviewed variable-rate sources, reordered packets can attach a
  // decode duration to a different frame. Display intervals follow PTS.
  const normalize=rows=>rows.map((x,index)=>({...x,pts:x.pts-rows[0].pts,
    duration:spec.presentationTimeBase && index+1<rows.length ? rows[index+1].pts-x.pts : x.duration}));
  if(expected.length!==end-start || JSON.stringify(normalize(expected))!==JSON.stringify(normalize(actual)))
    throw Error('Panel decoded pixels or relative frame timing changed');
  return {bytes,extraction:{kind:'reviewed-video-panel',source:m.url,sourceSha256:spec.sha256,
    box:{left,top,width,height},startFrame:start,endFrame:end,sourceFrames:spec.frames,
    sourceFps:spec.fps,method:s.method,decodedFrames:actual.length,
    decodedFrameHashesSha256:digest(Buffer.from(JSON.stringify(normalize(actual))))}};
}
