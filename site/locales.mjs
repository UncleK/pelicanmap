import locales from './i18n/locales.json' with {type:'json'};
export const localeKeys=Object.keys(locales);
export function editionInstructions(lang,counts){
  if(lang!=='ru'&&lang!=='pt-BR')return '';
  const summary=lang==='ru'?
    `В архиве PelicanMap ${counts.cases} работ. В классическую хронологию входят ${counts.timeline} из них. В обзоре используйте год работы, в хронологии — позицию модели.`:
    `O PelicanMap reúne ${counts.cases} obras. Desse total, ${counts.timeline} integram a linha do tempo clássica. A visão geral usa o ano da obra e a linha do tempo usa a posição do modelo.`;
  return [summary,...locales[lang].editorial.developers.paragraphs,''].join('\n\n');
}
const cache=new WeakMap();
export function editions(catalogs){
  if(cache.has(catalogs))return cache.get(catalogs);
  const result={...catalogs};
  for(const lang of localeKeys.filter(x=>!result[x])){
    // Keep heavy read-only evidence, frame lists and media shared. Clone only
    // the labels, links and batch object which this edition actually rewrites.
    const data={...catalogs.en,items:catalogs.en.items.map(item=>item.batch?
      {...item,batch:{...item.batch}}:{...item})},prefix=locales[lang].prefix;
    const rewrite=value=>value?.replace(/^(https:\/\/pelicanmap\.aveniqa\.com)?\/en\//,(_,host)=>(host||'')+prefix+'/');
    Object.assign(data,{language:lang,recordTextLanguage:'en',translationScope:'interface; archival descriptions retain their existing English translation or source language',translationNotice:locales[lang].notice,benchmarkUrl:prefix+'/tags/benchmark/'});
    for(const item of data.items){
      for(const key of ['path','url','markdown'])if(item[key])item[key]=rewrite(item[key]);
      for(const key of ['sourceLabel','formatLabel'])item[key]=locales[lang].strings[item[key]]||item[key];
      if(item.batch)item.batch.path=rewrite(item.batch.path);
    }
    result[lang]=data;
  }
  cache.set(catalogs,result);cache.set(result,result);return result;
}
export function statistics(catalog){
  const works=catalog.items.filter(x=>!x.referenceOnly&&x.caseVisible!==false);
  const partition=key=>{
    const map=new Map();for(const x of works){const value=key(x);map.set(value,(map.get(value)||0)+1);}
    return [...map].sort(([a],[b])=>a<b?-1:a>b?1:0).map(([key,total])=>({key,total}));
  };
  if(works.length!==catalog.counts.cases)throw Error('Invalid catalog work count');
  return {version:catalog.version,collectionVersion:catalog.collectionVersion??null,updated:catalog.updated,counts:catalog.counts,works:works.length,timeline:catalog.counts.timeline,derivatives:works.filter(x=>x.topicTags?.includes('derivative')).length,years:partition(x=>x.date?.slice(0,4)||'unknown'),sources:partition(x=>x.source)};
}
