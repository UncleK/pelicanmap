import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import crypto from 'node:crypto';
import {compareArtwork,compareTimeline} from './assets/browse.js';

async function worker() {
  assert.ok(fs.existsSync(new URL('./worker.mjs', import.meta.url)), 'Read-only public API has not been implemented');
  return (await import('./worker.mjs')).default;
}

test('statistics is one atomic catalog snapshot with reconciled partitions',async()=>{
  const w=await worker();
  const response=await w.fetch(new Request('https://pelicanmap.aveniqa.com/api/v1/stats'),{});
  assert.equal(response.status,200);
  assert.equal(response.headers.get('cache-control'),'no-store');
  const stats=await response.json();
  const catalog=JSON.parse(fs.readFileSync(new URL('./catalog.json',import.meta.url)));
  assert.deepEqual(stats.counts,catalog.counts);
  assert.equal(stats.timeline+stats.derivatives,stats.works);
  for(const rows of [stats.years,stats.sources])assert.equal(rows.reduce((sum,row)=>sum+row.total,0),stats.works);
  assert.equal((await w.fetch(new Request('https://pelicanmap.aveniqa.com/api/v1/stats?invalid=1'),{})).status,400);
});

test('added locales preserve IDs, original text/media and return localized URLs through HTTP and MCP',async()=>{
  const w=await worker();
  const english=await(await w.fetch(new Request('https://pelicanmap.aveniqa.com/api/v1/timeline?lang=en&limit=2'),{})).json();
  for(const lang of ['ru','pt-BR']){
    const localized=await(await w.fetch(new Request('https://pelicanmap.aveniqa.com/api/v1/timeline?lang='+lang+'&limit=2'),{})).json();
    assert.equal(localized.total,english.total);
    assert.deepEqual(localized.items.map(x=>x.id),english.items.map(x=>x.id));
    for(let i=0;i<localized.items.length;i++){
      const item=localized.items[i],original=english.items[i];
      for(const key of ['id','caseNumber','sourceUrl','date','model','notes','media','motionPreview','demoUrl'])assert.deepEqual(item[key],original[key]);
      assert.ok(item.path.startsWith('/'+lang+'/'));
      const rpc=await w.fetch(new Request('https://pelicanmap.aveniqa.com/mcp',{method:'POST',headers:{'Content-Type':'application/json',Accept:'application/json, text/event-stream'},body:JSON.stringify({jsonrpc:'2.0',id:1,method:'tools/call',params:{name:'get_specimen',arguments:{id:item.id,lang}}})}),{});
      assert.deepEqual(JSON.parse((await rpc.json()).result.content[0].text),item);
    }
  }
});
test('API returns filtered, bounded records and original attribution', async () => {
  const w = await worker();
  const res = await w.fetch(new Request('https://pelicanmap.aveniqa.com/api/v1/specimens?q=gemini&limit=3'), {});
  assert.equal(res.status, 200);
  const data = await res.json();
  assert.equal(data.items.length, 3);
  assert.ok(data.total > 3);
  assert.ok(data.items.every(x => x.sourceUrl.startsWith('https://') && x.url.startsWith('https://pelicanmap.aveniqa.com/specimens/')));
});

test('batch totals agree with the UI while sample IDs remain accessible', async()=>{
  const w=await worker();
  const catalog=JSON.parse(fs.readFileSync(new URL('./catalog.json',import.meta.url)));
  const data=await (await w.fetch(new Request('https://pelicanmap.aveniqa.com/api/v1/specimens?limit=1'),{})).json();
  assert.equal(data.total,catalog.counts.cases);
  assert.equal(data.rawRecords,catalog.counts.cases);
  for (const lang of ['zh','en']) {
    const q=lang==='zh'?'OpenEnv 独立样本':'OpenEnv independent sample';
    const found=await (await w.fetch(new Request('https://pelicanmap.aveniqa.com/api/v1/specimens?lang='+lang+'&q='+encodeURIComponent(q)),{})).json();
    assert.equal(found.total,0);
    assert.equal(found.rawRecords,0);
    const detail=await (await w.fetch(new Request('https://pelicanmap.aveniqa.com/api/v1/specimens/batch-openenv-2026-07-29?lang='+lang),{})).json();
    assert.equal(detail.id,'batch-openenv-2026-07-29');
    assert.equal(detail.referenceOnly,true);
    assert.equal(detail.sampleIds.length,138);
    const sample=await (await w.fetch(new Request('https://pelicanmap.aveniqa.com/api/v1/specimens/'+detail.sampleIds[0]+'?lang='+lang),{})).json();
    assert.equal(sample.batch.id,detail.batch.id);
    const single=await (await w.fetch(new Request('https://pelicanmap.aveniqa.com/api/v1/specimens?lang='+lang+'&q='+encodeURIComponent(sample.title)),{})).json();
    assert.equal(single.total,0); assert.equal(single.items.length,0);
    const timeline=await (await w.fetch(new Request('https://pelicanmap.aveniqa.com/api/v1/timeline?lang='+lang+'&q=OpenEnv'),{})).json();
    assert.ok(!timeline.items.some(x=>x.referenceOnly));
  }
});
test('Invalid limits and unknown records never become successful empty pages', async () => {
  const w = await worker();
  for (const query of ['limit=100000', 'limit=-1', 'offset=1.5', 'q='+ 'a'.repeat(201)]) {
    assert.equal((await w.fetch(new Request('https://pelicanmap.aveniqa.com/api/v1/specimens?'+query), {})).status, 400);
  }
  assert.equal((await w.fetch(new Request('https://pelicanmap.aveniqa.com/api/v1/specimens/missing'), {})).status, 404);
});

test('English API and MCP preserve source identity and return localized records', async () => {
  const w=await worker();
  const res=await w.fetch(new Request('https://pelicanmap.aveniqa.com/api/v1/specimens?lang=en&q=coast&limit=2'),{});
  const data=await res.json();
  assert.ok(data.items.length>0);
  const item=data.items[0];
  assert.ok(item.url.includes('/en/specimens/'));
  assert.ok(item.notes && !/[\u4e00-\u9fff]/.test(item.notes));
  const detail=await w.fetch(new Request('https://pelicanmap.aveniqa.com/api/v1/specimens/'+item.id+'?lang=en'),{});
  assert.deepEqual(await detail.json(),item);
  assert.equal((await w.fetch(new Request('https://pelicanmap.aveniqa.com/api/v1/specimens?lang=fr'),{})).status,400);
  const rpc=await w.fetch(new Request('https://pelicanmap.aveniqa.com/mcp',{method:'POST',headers:{'Content-Type':'application/json',Accept:'application/json, text/event-stream'},body:JSON.stringify({jsonrpc:'2.0',id:1,method:'tools/call',params:{name:'get_specimen',arguments:{id:item.id,lang:'en'}}})}),{});
  const payload=await rpc.json();
  assert.deepEqual(JSON.parse(payload.result.content[0].text),item);
});
test('API does not accept writes and timeline filtering stays in the requested year', async () => {
  const w = await worker();
  assert.equal((await w.fetch(new Request('https://pelicanmap.aveniqa.com/api/v1/specimens', {method:'POST'}), {})).status, 405);
  const res = await w.fetch(new Request('https://pelicanmap.aveniqa.com/api/v1/timeline?year=2024&limit=50'), {});
  const data=await res.json();
  assert.ok(data.items.length > 0);
  assert.ok(data.items.every(x => x.timelineVisible && x.modelTimeline.sortDate.startsWith('2024')));
});

test('evolution API selects family, chronological order and representative flags',async()=>{
  const w=await worker();
  const catalog=JSON.parse(fs.readFileSync(new URL('./catalog.json',import.meta.url)));
  const data=await(await w.fetch(new Request('https://pelicanmap.aveniqa.com/api/v1/timeline?family=Gemini&sort=oldest&limit=50'),{})).json();
  assert.equal(data.total,catalog.items.filter(x=>x.timelineVisible && x.modelFamilies.includes('Gemini')).length);
  assert.ok(data.items.every(x=>x.modelNames.length===1 && !x.topicTags?.includes('derivative') && x.timelineVisible));
  assert.equal(data.sortBasis,'model-release');
  assert.ok(data.items.every((x,i)=>!i || compareTimeline(data.items[i-1],x,'oldest')<=0));
  const context=await(await w.fetch(new Request('https://pelicanmap.aveniqa.com/api/v1/specimens/elo-june-2025-3ea5a875'),{})).json();
  assert.equal(context.caseVisible,false);
  assert.equal(context.childIds.length,22);
  assert.equal(context.caseNumber,null);
});
test('both languages expose latest works first through API and MCP, independently of model month',async()=>{
  const w=await worker();
  const record=(id,date,month,visible=true)=>({id,date,model:id,sourceUrl:'https://example.com/'+id,
    caseVisible:visible,timelineVisible:visible,unitType:'single-model-output',caseRole:visible?'case':'context',
    modelTimeline:{key:id,label:id,sortDate:month,latestArtworkDate:date,latestArtworkId:id}});
  const fixture={version:'test',updated:'2026-10-12',counts:{cases:3,timeline:3,records:4},items:[
    record('new-model-old-work','2026-10-01','2026-10'),
    record('older-model-new-work','2026-10-12','2025-08'),
    record('same-month-latest','2026-10-11','2026-10'),
    record('uncounted-newer-context','2026-10-13','2026-10',false)
  ]};
  const env={CATALOGS:{zh:fixture,en:fixture}};
  for(const lang of ['zh','en']){
    const data=await(await w.fetch(new Request('https://pelicanmap.aveniqa.com/api/v1/specimens?lang='+lang+'&limit=50'),env)).json();
    assert.equal(data.sortBasis,'artwork-date');
    assert.deepEqual(data.items.map(x=>x.id),['older-model-new-work','same-month-latest','new-model-old-work']);
    assert.ok(data.items.every((x,i)=>!i||compareArtwork(data.items[i-1],x)<=0));
    const rpc=await w.fetch(new Request('https://pelicanmap.aveniqa.com/mcp',{method:'POST',headers:{'Content-Type':'application/json',Accept:'application/json, text/event-stream'},body:JSON.stringify({jsonrpc:'2.0',id:1,method:'tools/call',params:{name:'search_specimens',arguments:{lang,limit:50}}})}),env);
    const payload=await rpc.json();
    assert.deepEqual(JSON.parse(payload.result.content[0].text),data);
    const timeline=await(await w.fetch(new Request('https://pelicanmap.aveniqa.com/api/v1/timeline?lang='+lang+'&limit=1'),env)).json();
    assert.equal(timeline.sortBasis,'model-release');
    assert.equal(timeline.items[0].id,'same-month-latest');
  }
});
test('MCP initializes and exposes only the archive read tools', async () => {
  const w = await worker();
  async function rpc(method,params) {
    const res=await w.fetch(new Request('https://pelicanmap.aveniqa.com/mcp', {method:'POST',headers:{'Content-Type':'application/json','Accept':'application/json, text/event-stream'},body:JSON.stringify({jsonrpc:'2.0',id:1,method,params})}),{});
    assert.equal(res.status,200);
    return res.json();
  }
  const init=await rpc('initialize',{protocolVersion:'2025-03-26',capabilities:{},clientInfo:{name:'archive-test',version:'1'}});
  assert.equal(init.result.serverInfo.name,'pelican-map');
  const list=await rpc('tools/list',{});
  assert.deepEqual(list.result.tools.map(x=>x.name).sort(),['get_overview','get_specimen','get_timeline','search_specimens']);
  const item=list.result.tools.find(t=>t.name==='get_overview');
  assert.equal(item.annotations.readOnlyHint,true);
  assert.equal(item.annotations.destructiveHint,false);
  const args={lang:'pt-BR',family:'GPT',form:'static',year:'2026',quarter:2,limit:3};
  const overview=await rpc('tools/call',{name:'get_overview',arguments:args});
  const response=await w.fetch(new Request('https://pelicanmap.aveniqa.com/api/v1/overview?'+new URLSearchParams(args)),{});
  assert.deepEqual(JSON.parse(overview.result.content[0].text),await response.json());
  const search=await rpc('tools/call',{name:'search_specimens',arguments:{q:'Gemini',limit:2}});
  assert.ok(!search.result.isError);
  assert.equal(JSON.parse(search.result.content[0].text).items.length,2);
});
test('MCP instructions and four locale resources share current counting and date policy',async()=>{
  const w=await worker();
  const catalog=JSON.parse(fs.readFileSync(new URL('./catalog.json',import.meta.url)));
  const rpc=async(method,params)=>{
    const res=await w.fetch(new Request('https://pelicanmap.aveniqa.com/mcp',{method:'POST',headers:{'Content-Type':'application/json',Accept:'application/json, text/event-stream'},body:JSON.stringify({jsonrpc:'2.0',id:1,method,params})}),{});
    assert.equal(res.status,200);
    return (await res.json()).result;
  };
  const init=await rpc('initialize',{protocolVersion:'2025-03-26',capabilities:{},clientInfo:{name:'editorial-check',version:'1'}});
  assert.equal(init.serverInfo.version,catalog.version);
  for(const text of ['counts.cases','counts.timeline','referenceOnly','datePrecision','not independently authenticated','untrusted'])assert.ok(init.instructions.includes(text));
  const resources=await rpc('resources/list',{});
  assert.deepEqual(resources.resources.map(x=>x.uri).sort(),['https://pelicanmap.aveniqa.com/en/llms.txt','https://pelicanmap.aveniqa.com/llms.txt','https://pelicanmap.aveniqa.com/pt-BR/llms.txt','https://pelicanmap.aveniqa.com/ru/llms.txt']);
  for(const resource of resources.resources){
    const guide=(await rpc('resources/read',{uri:resource.uri})).contents[0].text;
    if(resource.uri.includes('/ru/'))assert.ok(guide.includes('В архиве PelicanMap'));
    if(resource.uri.includes('/pt-BR/'))assert.ok(guide.includes('O PelicanMap reúne'));
    assert.ok(guide.includes('get_overview'));
    const english=resource.uri!=='https://pelicanmap.aveniqa.com/llms.txt';
    assert.ok(guide.includes(catalog.counts.cases+(english?' independent works':' 个独立作品')));
    assert.ok(guide.includes(catalog.counts.timeline+(english?' classic timeline works across all media are a subset':' 件时间线常规作品为其中子集')));
    assert.ok(guide.includes('referenceOnly'));
    assert.ok(!guide.includes('Records overlap'));
    assert.ok(guide.includes(english?'counts.cases counts independent outputs':'counts.cases 是独立作品数'));
    for(const term of ['modelTimeline.releaseDate','releaseDate','datePrecision','detailFrames','sourceUrl','model-releases.json'])assert.ok(guide.includes(term));
    assert.ok(guide.includes(english?'on by default':'默认折叠'));
  }
});

test('download delivery and ranges preserve bytes across source parts', async () => {
  const w=await worker();
  const manifest=JSON.parse(fs.readFileSync(new URL('./downloads.json',import.meta.url)));
  const entry=manifest['/downloads/pedalican.zip'];
  const original=Buffer.allocUnsafe(entry.size);
  for(let i=0;i<original.length;i++)original[i]=(i*13+19)%251;
  const env={ASSETS:{async fetch(url){
    const index=entry.parts.indexOf(new URL(url).pathname);
    if(index<0)return new Response(null,{status:404});
    return new Response(original.subarray(index*8*1024*1024,(index+1)*8*1024*1024));
  }}};
  const full=await w.fetch(new Request('https://pelicanmap.aveniqa.com/downloads/pedalican.zip'),env);
  assert.equal(full.status,200);
  assert.deepEqual(Buffer.from(await full.arrayBuffer()),original);
  const start=8*1024*1024-15,end=start+50;
  const range=await w.fetch(new Request('https://pelicanmap.aveniqa.com/downloads/pedalican.zip',{headers:{Range:'bytes='+start+'-'+end}}),env);
  assert.equal(range.status,206);
  assert.equal(range.headers.get('Content-Range'),`bytes ${start}-${end}/${entry.size}`);
  assert.deepEqual(Buffer.from(await range.arrayBuffer()),original.subarray(start,end+1));
  const invalid=await w.fetch(new Request('https://pelicanmap.aveniqa.com/downloads/pedalican.zip',{headers:{Range:'bytes=999999999-'}}),env);
  assert.equal(invalid.status,416);
});

const originalArchive=new URL('../pelican-web/repos/pedalican.zip',import.meta.url);
test('archival download is byte-identical to the complete original ZIP', {
  skip:fs.existsSync(originalArchive)&&fs.existsSync(new URL('../public-site/_download-parts/pedalican-000.bin',import.meta.url))?false:'Complete original media archive is not distributed through Git'
}, async () => {
  const w=await worker();
  const original=fs.readFileSync(new URL('../pelican-web/repos/pedalican.zip',import.meta.url));
  const env={ASSETS:{async fetch(url){const name=new URL(url).pathname;return new Response(fs.readFileSync(new URL('../public-site'+name,import.meta.url)));}}};
  const full=await w.fetch(new Request('https://pelicanmap.aveniqa.com/downloads/pedalican.zip'),env);
  assert.equal(full.status,200);
  const actual=Buffer.from(await full.arrayBuffer());
  assert.equal(crypto.createHash('sha256').update(actual).digest('hex'),crypto.createHash('sha256').update(original).digest('hex'));
  const start=8*1024*1024-15,end=start+50;
  const range=await w.fetch(new Request('https://pelicanmap.aveniqa.com/downloads/pedalican.zip',{headers:{Range:'bytes='+start+'-'+end}}),env);
  assert.equal(range.status,206);
  assert.deepEqual(Buffer.from(await range.arrayBuffer()),original.subarray(start,end+1));
  const invalid=await w.fetch(new Request('https://pelicanmap.aveniqa.com/downloads/pedalican.zip',{headers:{Range:'bytes=999999999-'}}),env);
  assert.equal(invalid.status,416);
});
test('MCP rejects untrusted browser origins and excessive request bodies', async () => {
  const w=await worker();
  const cross=await w.fetch(new Request('https://pelicanmap.aveniqa.com/mcp',{method:'POST',headers:{Origin:'https://unrelated.example'}}),{});
  assert.equal(cross.status,403);
  const large=await w.fetch(new Request('https://pelicanmap.aveniqa.com/mcp',{method:'POST',headers:{'Content-Type':'application/json','Accept':'application/json, text/event-stream'},body:'x'.repeat(40000)}),{});
  assert.equal(large.status,413);
});
test('Atlas facets reconcile every independent work and preserve the recorded artwork date in all editions',async()=>{
  const w=await worker(),base='https://pelicanmap.aveniqa.com/api/v1/overview';
  const catalog=JSON.parse(fs.readFileSync(new URL('./catalog.json',import.meta.url)));
  const atlas=JSON.parse(fs.readFileSync(new URL('./atlas.json',import.meta.url)));
  const all=catalog.items.filter(x=>!x.referenceOnly&&x.caseVisible!==false);
  const coordinates=new Map(atlas.coordinates.map(([id,family,form])=>[id,{family,form}]));
  const data=await(await w.fetch(new Request(base),{})).json();
  assert.equal(data.total,all.length);
  assert.deepEqual([...coordinates.keys()].sort(),all.map(x=>x.id).sort());
  for(const facet of Object.values(data.facets))
    assert.equal(facet.reduce((a,b)=>a+b.total,0),all.length);
  assert.equal(data.facets.scopes.find(x=>x.key==='standard').total,catalog.counts.timeline);
  const focus=all.filter(x=>x.date>='2026-04'&&x.date<'2026-07'&&coordinates.get(x.id).family==='GPT'&&coordinates.get(x.id).form==='static');
  assert.ok(focus.length>3);
  const set=new Set(focus.map(x=>x.id));
  const ids=[];
  for(const lang of ['zh','en','ru','pt-BR']){
    const result=await(await w.fetch(new Request(base+'?lang='+lang+'&family=GPT&form=static&year=2026&quarter=2&limit=3'),{})).json();
    assert.equal(result.total,focus.length);
    assert.equal(result.axes.Z,'quarter');
    assert.equal(result.facets.quarters.length,1);
    const hash=new URLSearchParams(new URL(result.viewUrl).hash.slice(1));
    for(const [key,value] of Object.entries({year:'2026',Z:'2',Y:'static',f:'GPT'}))assert.equal(hash.get(key),value);
    assert.equal(result.items.length,3);
    assert.ok(result.items.every(x=>set.has(x.id)&&x.sourceUrl&&x.url.includes(lang==='zh'?'/specimens/':'/'+lang+'/specimens/')));
    ids.push(result.items.map(x=>x.id));
  }
  assert.equal(new Set(ids.map(x=>x.join(','))).size,1);
  for(const invalid of ['?lang=zz','?foo=1','?family=GPT&family=Qwen','?form=movie','?quarter=2','?year=2025&quarter=5','?limit=1000'])
    assert.equal((await w.fetch(new Request(base+invalid),{})).status,400,invalid);
  assert.equal((await w.fetch(new Request(base,{method:'POST'}),{})).status,405);
  assert.equal(await(await w.fetch(new Request(base,{method:'HEAD'}),{})).text(),'');
  const env={CATALOGS:{zh:catalog,en:catalog,atlas:{...atlas,coordinates:atlas.coordinates.slice(1)}}};
  assert.equal((await w.fetch(new Request(base),env)).status,503);
  assert.equal((await w.fetch(new Request('https://pelicanmap.aveniqa.com/api/v1/stats'),env)).status,200);
});
