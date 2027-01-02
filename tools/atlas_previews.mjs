// Build the same grouping and density as the viewer, once per catalog edition.
import {readFileSync,writeFileSync,renameSync,existsSync} from 'node:fs';
import {join} from 'node:path';
import {gzipSync,gunzipSync} from 'node:zlib';
import {createHash} from 'node:crypto';
import {makeState,buildCube,inPool} from '../site/cube/model.js';
import {sampleGrid,encodeDensity} from '../site/cube/particles.js';

const dir=process.argv[2];
const hash=b=>createHash('sha256').update(b).digest('hex');
const source=readFileSync(join(dir,'index.json'));
const index=JSON.parse(source);
const compressed=readFileSync(join(dir,'points.bin'));
if(hash(compressed)!==index.pointsHash)throw Error('Stale point bank');
const raw=gunzipSync(compressed);
if(raw.length!==index.rawBytes)throw Error('Truncated point bank');
const rows=index.rows.map((v,i)=>{
  const r=Object.fromEntries(index.fields.map((k,j)=>[k,v[j]]));
  return {...r,end:index.rows[i+1]?.[index.fields.indexOf('byteStart')]??raw.length,
    year:r.date.slice(0,4),q:Math.ceil(+r.date.slice(5,7)/3)};
});
const projections={};
for(const view of ['front','side','top']){
  const state=makeState();state.view=view;state.points=true;
  const cube=buildCube(inPool(rows,state),state);
  const side=view==='side'?192:144, cells=[], payload=[];
  let traced=0,samples=0;
  for(const cell of cube.cells){
    if(!cell.traced)continue;
    const grid=sampleGrid(cell,state,side,raw);
    traced+=cell.traced;samples+=grid.samples;
    const {n,grid:shape,align,flip,byteStart,end}=cell.cover;
    const ref=grid.reference?raw.subarray(byteStart,end):Buffer.alloc(0);
    cells.push({key:cell.key,stamp:cell.stamp,n,hits:grid.hits,samples:grid.samples,
      traced:cell.traced,bytes:ref.length,grid:shape,align,flip});
    payload.push(encodeDensity(grid,side,cell.traced),ref);
  }
  if(samples!==index.samples||traced!==rows.filter(x=>x.points).length||cube.visible.length!==index.total)
    throw Error('Incomplete '+view+' projection');
  const header=Buffer.from(JSON.stringify({version:1,view,side,cells})+'\n');
  const data=gzipSync(Buffer.concat([header,...payload]),{level:9});
  const path=join(dir,view+'.bin');
  const digest=hash(data);
  if(!existsSync(path)||hash(readFileSync(path))!==digest){
    writeFileSync(path+'.tmp',data);renameSync(path+'.tmp',path);
  }
  projections[view]=digest;
}
process.stdout.write(JSON.stringify(projections));
