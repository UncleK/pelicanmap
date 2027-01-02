import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createArchiveServer} from './server.mjs';

test('Node transport serves API, MCP, HEAD and bounds request size',async()=>{
  const server=createArchiveServer();
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
  const base=`http://127.0.0.1:${server.address().port}`;
  try {
    const response=await fetch(base+'/api/v1/specimens?limit=1');
    assert.equal(response.status,200);
    assert.equal((await response.json()).items.length,1);
    assert.equal(await (await fetch(base+'/api/v1/specimens',{method:'HEAD'})).text(),'');
    const mcp=await fetch(base+'/mcp',{method:'POST',headers:{'Content-Type':'application/json',Accept:'application/json, text/event-stream',Origin:'https://pelicanmap.aveniqa.com'},body:JSON.stringify({jsonrpc:'2.0',id:1,method:'initialize',params:{protocolVersion:'2025-03-26',capabilities:{},clientInfo:{name:'transport-test',version:'1'}}})});
    assert.equal(mcp.status,200);
    assert.equal((await mcp.json()).result.serverInfo.name,'pelican-map');
    assert.equal((await fetch(base+'/mcp',{method:'POST',body:'x'.repeat(32769)})).status,413);
    assert.equal((await fetch(base+'/private')).status,404);
  } finally {await new Promise(resolve=>server.close(resolve));}
});

test('Origin picks up label and language changes together from the mounted release',async()=>{
  const fs=await import('node:fs/promises'),os=await import('node:os'),path=await import('node:path');
  const root=await fs.mkdtemp(path.join(os.tmpdir(),'pelican-editions-'));
  const prev=process.env.PELICAN_CATALOG_ROOT;
  const server=createArchiveServer();
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
  const base='http://127.0.0.1:'+server.address().port;
  try{
    for(const [key,family] of [['first','GPT'],['second','Claude']]){
      const next=path.join(root,key);
      await fs.mkdir(path.join(next,'data/atlas'),{recursive:true});
      await fs.mkdir(path.join(next,'en/data'),{recursive:true});
      const item={id:key,caseNumber:1,title:key,sourceUrl:'https://example.org/'+key,url:'https://pelicanmap.aveniqa.com/specimens/'+key+'/',date:'2026-08-01',timelineVisible:true};
      const doc={version:'1.3',counts:{cases:1,timeline:1},updated:'2027-01-02',items:[item]};
      await fs.writeFile(path.join(next,'data/catalog.json'),JSON.stringify(doc));
      await fs.writeFile(path.join(next,'en/data/catalog.json'),JSON.stringify({...doc,items:[{...item,title:'English '+key,url:item.url.replace('/specimens/','/en/specimens/')}]}));
      await fs.writeFile(path.join(next,'data/atlas/coordinates.json'),JSON.stringify({schema:1,count:1,updated:doc.updated,coordinates:[[key,family,'static']]}));
      process.env.PELICAN_CATALOG_ROOT=next;
      for(const lang of ['zh','en','ru','pt-BR']){
        const response=await fetch(base+'/api/v1/overview?lang='+lang);
        assert.equal(response.status,200);
        const result=await response.json();
        assert.equal(result.total,1);
        assert.equal(result.items[0].family,family);
        assert.equal(result.items[0].title,lang==='zh'?key:'English '+key);
        assert.ok(result.items[0].url.includes((lang==='zh'?'':'/'+lang)+'/specimens/'+key+'/'));
      }
    }
  }finally{
    await new Promise(resolve=>server.close(resolve));
    if(prev===undefined)delete process.env.PELICAN_CATALOG_ROOT;
    else process.env.PELICAN_CATALOG_ROOT=prev;
    await fs.rm(root,{recursive:true});
  }
});
