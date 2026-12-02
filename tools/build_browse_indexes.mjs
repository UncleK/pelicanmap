import fs from 'node:fs';
import path from 'node:path';
import {createHash} from 'node:crypto';
import {gzipSync} from 'node:zlib';
import {groupRecords, groupModelRecords, modelGroupMembers, selectRecords} from '../site/assets/browse.js';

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
for(const lang of ['','en','ru','pt-BR']){
  const root=path.join(output,lang);
  const items=JSON.parse(fs.readFileSync(path.join(root,'data/catalog.json'),'utf8')).items;
  for(const [name,scope] of [['specimens',''],['timeline','timeline'],['derivatives','derivative'],['play','play']]){
    const selected=groupRecords(selectRecords(items,{scope}),scope==='play');
    const rows=scope==='timeline'?groupModelRecords(selected):selected;
    const cards=rows.slice(0,120).map(row=>{
      if(!row.modelMembers) return card(row);
      const members=modelGroupMembers(row);
      return {...card(members[0]),modelMemberCount:members.length,groupKey:row.modelTimeline?.key};
    });
    const data=JSON.stringify({cards,total:rows.length,cases:selected.length});
    if(gzipSync(data).length>=100000) throw Error('Oversized browse bootstrap: '+lang+'/'+name);
    const url='data/browse/'+(lang||'zh')+'/'+name+'/catalog.json';
    const target=path.join(output,url);
    fs.mkdirSync(path.dirname(target),{recursive:true});
    if(!fs.existsSync(target)||fs.readFileSync(target,'utf8')!==data)fs.writeFileSync(target,data);
    const version=createHash('sha256').update(data).digest('hex').slice(0,12);
    const html=path.join(root,name,'index.html');
    const original=fs.readFileSync(html,'utf8');
    const attribute=' data-browse-index="/'+url+'?v='+version+'"';
    const next=original.replace(/ data-browse-index="[^"]*"/,'').replace(/\bdata-browser(?:="")?(?=\s|>)/,match=>match+attribute);
    if(next===original&&!next.includes(attribute))throw Error('Missing browse root: '+html);
    if(next!==original)fs.writeFileSync(html,next);
  }
}
