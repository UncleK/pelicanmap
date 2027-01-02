import { z } from 'zod';
import { localeKeys } from './locales.mjs';
import { isCase, inTimeline, compareArtwork } from './assets/browse.js';

const forms=['static','motion','3d-game','unknown'];
export const overviewSchema=z.object({
  lang:z.enum(localeKeys).default('zh'),
  scope:z.enum(['collection','standard','derivative']).default('collection'),
  family:z.string().trim().max(80).default(''),
  form:z.enum(['',...forms]).default(''),
  year:z.string().regex(/^(?:\d{4})?$/).default(''),
  quarter:z.coerce.number().int().min(1).max(4).optional(),
  limit:z.coerce.number().int().min(1).max(50).default(12),
  offset:z.coerce.number().int().min(0).max(100000).default(0)
}).strict();

export class EditionMismatch extends Error {}
const indexes=new WeakMap();
function index(catalogs){
  if(indexes.has(catalogs))return indexes.get(catalogs);
  const {zh,atlas}=catalogs;
  if(!atlas||atlas.schema!==1||!Array.isArray(atlas.coordinates)||atlas.updated!==zh.updated||
      atlas.count!==atlas.coordinates.length||atlas.count!==zh.counts.cases)
    throw new EditionMismatch('Overview is not available for this edition');
  const byID=new Map(atlas.coordinates.map(([id,family,form])=>[id,{family,form}]));
  const works=zh.items.filter(isCase);
  if(works.length!==byID.size||works.length!==atlas.count)
    throw new EditionMismatch('Inconsistent overview size');
  const entries=works.sort(compareArtworkByDate).map(work=>{
    const pair=byID.get(work.id);
    if(!pair?.family||!forms.includes(pair.form)||!/^\d{4}-(?:0[1-9]|1[0-2])/.test(work.date))
      throw new EditionMismatch('Unknown work in overview');
    byID.delete(work.id);
    return {id:work.id,...pair,year:work.date.slice(0,4),quarter:Math.ceil(Number(work.date.slice(5,7))/3),
      scope:inTimeline(work)?'standard':'derivative'};
  });
  const result={entries,labels:new Map()};
  indexes.set(catalogs,result);
  return result;
}
function compareArtworkByDate(a,b){return compareArtwork(a,b,'newest');}
function partition(rows,key) {
  const counts=new Map();
  for(const row of rows)counts.set(row[key],(counts.get(row[key])||0)+1);
  return [...counts].map(([value,total])=>({key:value,total})).sort((a,b)=>
    key==='family'?b.total-a.total||String(a.key).localeCompare(String(b.key),'en'):a.key<b.key?-1:a.key>b.key?1:0);
}
function link(p){
  const fragment=new URLSearchParams({view:'front'});
  if(p.scope!=='collection')fragment.set('set',p.scope);
  if(p.family){fragment.set('pool','custom');fragment.set('f',p.family);}
  if(p.year)fragment.set('year',p.year);
  if(p.quarter)fragment.set('Z',p.quarter);
  if(p.form)fragment.set('Y',p.form);
  return 'https://pelicanmap.aveniqa.com'+(p.lang==='zh'?'':'/'+p.lang)+'/#'+fragment;
}

export function overview(params,catalogs) {
  const p=overviewSchema.parse(params);
  if(p.quarter&&!p.year) throw new z.ZodError([{code:'custom',path:['quarter'],message:'Select an artwork year for a quarter'}]);
  const {entries,labels}=index(catalogs);
  if(!labels.has(p.lang))labels.set(p.lang,new Map(catalogs[p.lang].items.map(x=>[x.id,x])));
  const page=labels.get(p.lang);
  const rows=entries.filter(x=>(p.scope==='collection'||p.scope===x.scope)&&(!p.year||p.year===x.year)&&
    (!p.quarter||p.quarter===x.quarter)&&(!p.form||p.form===x.form)&&(!p.family||p.family===x.family));
  const items=rows.slice(p.offset,p.offset+p.limit).map(entry=>{
    const work=page.get(entry.id);
    if(!work||!isCase(work))throw new EditionMismatch('Inconsistent localized work');
    const {title,date,datePrecision,model,caseNumber,url,sourceUrl}=work;
    return {...entry,title,date,datePrecision,model,caseNumber,url,sourceUrl};
  });
  return {version:catalogs.zh.version,updated:catalogs.zh.updated,lang:p.lang,basis:'artwork-date',
    axes:{X:'family',Y:'form',Z:p.year?'quarter':'year'},viewUrl:rows.length?link(p):null,
    filters:{scope:p.scope,family:p.family,form:p.form,year:p.year,quarter:p.quarter??null},
    total:rows.length,offset:p.offset,limit:p.limit,
    facets:{years:partition(rows,'year'),families:partition(rows,'family'),forms:partition(rows,'form'),
      scopes:partition(rows,'scope'),...(p.year?{quarters:partition(rows,'quarter')}:{})},items};
}
