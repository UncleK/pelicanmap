import http from 'node:http';
import {Readable} from 'node:stream';
import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import api from './api.mjs';

// In production the symlink to the release can change without restarting Node.
// Resolve once per request so a switch never mixes languages or coordinate tables.
const here=fileURLToPath(new URL('.',import.meta.url));
let loadedCatalogs,loadedVersion;
function liveCatalogs(){
  const root=process.env.PELICAN_CATALOG_ROOT;
  // Both a packaged runtime beside /site and a source checkout work offline.
  const sibling=path.resolve(here,'../site');
  const real=fs.realpathSync(root||sibling);
  const source=!root&&!fs.existsSync(path.join(real,'data/catalog.json'));
  const file=path.join(real,source?'catalog.json':'data/catalog.json');
  const translated=path.join(real,source?'catalog.en.json':'en/data/catalog.json');
  const coordinates=path.join(real,source?'atlas.json':'data/atlas/coordinates.json');
  const stat=fs.statSync(coordinates,{throwIfNoEntry:false});
  const version=[real,fs.statSync(file).mtimeMs,fs.statSync(translated).mtimeMs,stat?.mtimeMs].join(':');
  if(version!==loadedVersion){
    const zh=JSON.parse(fs.readFileSync(file,'utf8'));
    const en=JSON.parse(fs.readFileSync(translated,'utf8'));
    if(zh.items.length!==en.items.length || zh.updated!==en.updated || zh.counts.cases!==en.counts.cases)
      throw Error('Catalog editions do not match');
    // A previous release can still serve the other endpoints without an atlas.
    const atlas=stat?JSON.parse(fs.readFileSync(coordinates,'utf8')):null;
    loadedCatalogs={zh,en,atlas};loadedVersion=version;
  }
  return loadedCatalogs;
}

// Only Nginx can reach this loopback service; never derive canonical URLs from Host.
export function createArchiveServer(){
  return http.createServer({requestTimeout:15000,headersTimeout:10000},async(req,res)=>{
    try {
      if(!req.url.startsWith('/api/')&&req.url.split('?')[0]!=='/mcp'){
        res.writeHead(404);res.end();return;
      }
      const chunks=[];let size=0;
      for await(const chunk of req){
        size+=chunk.length;
        if(size>32768){res.writeHead(413,{'Connection':'close'});res.end('Request too large');return;}
        chunks.push(chunk);
      }
      const method=req.method||'GET';
      const request=new Request('https://pelicanmap.aveniqa.com'+req.url,{
        method,headers:req.headers,
        ...(['GET','HEAD'].includes(method)?{}:{body:Buffer.concat(chunks)})
      });
      const response=await api.fetch(request,{CATALOGS:liveCatalogs(),ASSETS:{fetch:()=>new Response(null,{status:404})}});
      res.writeHead(response.status,Object.fromEntries(response.headers));
      if(!response.body||method==='HEAD'){res.end();return;}
      Readable.fromWeb(response.body).on('error',()=>res.destroy()).pipe(res);
    } catch(err){
      console.error(JSON.stringify({event:'request_error',message:err.message}));
      if(!res.headersSent)res.writeHead(500,{'Content-Type':'application/json'});
      res.end('{"error":"Internal error"}');
    }
  });
}
