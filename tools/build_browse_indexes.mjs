import fs from 'node:fs';
import path from 'node:path';
import {createHash} from 'node:crypto';
import {gzipSync} from 'node:zlib';
import {browsePart,browseParts,isCase,groupRecords, groupModelRecords, modelGroupMembers, selectRecords} from '../site/assets/browse.js';

const output=process.argv[2];
const fields=['id','title','path','thumbnail','date','datePrecision','motionPreview','modelNames','model',
  'caseNumber','notes','author','formatLabel','sourceLabel','topicTags','isBatch','previews','matchingSamples','modelTimeline'];
const card=row=>{
  const result=Object.fromEntries(fields.filter(key=>Object.hasOwn(row,key)).map(key=>[key,row[key]]));
  if(row.isBatch) {
    const {id,path,title,models,total}=row.batch;
    result.batch={id,path,title,models,total};
  }
  return result;
};
const write=(target,bytes)=>{
  fs.mkdirSync(path.dirname(target),{recursive:true});
  if(!fs.existsSync(target)||!fs.readFileSync(target).equals(bytes))fs.writeFileSync(target,bytes);
};
const sha=bytes=>createHash('sha256').update(bytes).digest('hex').slice(0,12);
function publish(root,file,data) {
  const bytes=Buffer.from(data);
  write(path.join(root,file+'.json'),bytes);
  write(path.join(root,file+'.bin'),gzipSync(bytes,{level:7}));
}
const browseFields=[...fields,'timelineVisible','caseVisible','referenceOnly','kind','batch','media','canonicalId',
  'interactive','demoUrl','source','format','modelFamilies','promptCategory','modelRunGroup','representativeOf',
  'variantIds','authorDefault','originalLevel','ordinal'];
function tables(directory,items) {
  const parts=Array.from({length:browseParts},()=>[]);
  for (const [ordinal,x] of items.entries()){
    if(!isCase(x) && (x.referenceOnly||!x.interactive||!x.demoUrl))continue;
    const timeline=x.modelTimeline;
    const row={...x,ordinal,media:x.batch?[x.media[0]]:undefined,
      modelTimeline:timeline && Object.fromEntries(['key','sortDate','releaseDate','latestArtworkDate','latestArtworkId']
        .filter(k=>Object.hasOwn(timeline,k)).map(k=>[k,timeline[k]]))};
    parts[browsePart(x)].push(browseFields.map(name=>row[name]));
  }
  const version=sha(JSON.stringify([browseFields,parts]));
  for(const [part,rows] of parts.entries()) {
    const packet={schema:1,version,part,parts:browseParts,fields:browseFields,rows};
    publish(directory,'table-'+part,JSON.stringify(packet));
  }
  return version;
}
for(const lang of ['','en','ru','pt-BR']){
  const root=path.join(output,lang);
  const items=JSON.parse(fs.readFileSync(path.join(root,'data/catalog.json'),'utf8')).items;
  const folder=path.join(output,'data/browse',lang||'zh');
  const edition=tables(folder,items);
  for(const [name,scope] of [['specimens',''],['timeline','timeline'],['derivatives','derivative'],['play','play']]){
    const selected=groupRecords(selectRecords(items,{scope}),scope==='play');
    const rows=scope==='timeline'?groupModelRecords(selected):selected;
    const cards=rows.slice(0,120).map(row=>{
      if(!row.modelMembers) return card(row);
      const members=modelGroupMembers(row);
      return {...card(members[0]),modelMemberCount:members.length,groupKey:row.modelTimeline?.key};
    });
    const data=JSON.stringify({version:edition,cards,total:rows.length,cases:selected.length});
    if(gzipSync(data).length>=100000) throw Error('Oversized browse bootstrap: '+lang+'/'+name);
    const url='data/browse/'+(lang||'zh')+'/'+name+'/catalog.json';
    publish(folder,name+'/catalog',data);
    const version=createHash('sha256').update(data).digest('hex').slice(0,12);
    const html=path.join(root,name,'index.html');
    const original=fs.readFileSync(html,'utf8');
    const attribute=' data-browse-index="/'+url+'?v='+version+'"';
    const next=original.replace(/ data-browse-index="[^"]*"/,'').replace(/\bdata-browser(?:="")?(?=\s|>)/,match=>match+attribute);
    if(next===original&&!next.includes(attribute))throw Error('Missing browse root: '+html);
    if(next!==original)fs.writeFileSync(html,next);
  }
}
