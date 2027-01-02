import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {restoreState,makeState,buildCube,inPool,setYear,serialize,selectPool,setSlice} from './cube/model.js';
import {directions} from './cube/orientation.js';
import {timeline} from './cube/motion.js';
import {sampleGrid} from './cube/particles.js';
import {overview} from './overview.mjs';
import {editions} from './locales.mjs';

const load=name=>JSON.parse(readFileSync(new URL(name,import.meta.url)));
const zh=load('catalog.json'),atlas=load('atlas.json');
const byId=new Map(zh.items.map(x=>[x.id,x]));
const rows=atlas.coordinates.map(([id,family,form])=>{
  const work=byId.get(id);
  return {id,family,form,n:work.caseNumber,year:work.date.slice(0,4),date:work.date,
    q:Math.ceil(Number(work.date.slice(5,7))/3),points:1,scope:work.timelineVisible?'standard':'derivative'};
});
const resolve=state=>buildCube(inPool(rows,state),state);
const unique=cube=>[...new Set(cube.cells.flatMap(x=>x.items.map(row=>row.id)))].sort();
const ids=rows=>rows.map(x=>x.id).sort();

test('Initial sample links do not strand visitors on a frozen subset',()=>{
  for(const hash of ['','#pool=initial','#pool=focus','#pool=custom']){
    const state=restoreState(hash);
    assert.equal(state.pool,'all');
    assert.equal(state.year,'all');
    assert.deepEqual(unique(resolve(state)),ids(rows));
  }
});
test('Every public camera and each year/quarter preserve all work identities',()=>{
  assert.equal(rows.length,zh.counts.cases);
  for(const view of ['free','front','side','top']){
    const state=restoreState('#view='+view);
    let cube=resolve(state);
    assert.deepEqual(unique(cube),ids(rows));
    assert.equal(cube.cells.reduce((n,x)=>n+x.len,0),rows.length);
    assert.deepEqual(state.axes,['family','form','year']);
    for(const year of new Set(rows.map(r=>r.year))){
      setYear(state,year);
      assert.deepEqual(state.axes,['family','form','q']);
      cube=resolve(state);
      assert.deepEqual(unique(cube),ids(rows.filter(x=>x.year===year)));
      const periods=timeline(cube);
      assert.equal(periods.groups.length,cube.cells.length);
      for(const [i,cell] of cube.cells.entries()){
        for(const [phase,subset] of periods.groups[i]){
          assert.ok(subset.every(x=>periods.unit(x)===phase));
          assert.ok(subset.every(x=>cell.items.includes(x)));
        }
      }
    }
    setYear(state,'all');assert.deepEqual(unique(resolve(state)),ids(rows));
  }
});
test('A custom family selection keeps individual labels and all works on successive pages',()=>{
  const state=makeState(),all=resolve(state);
  const selected=state.members.filter(x=>x!=='Other').slice(0,13);
  assert.ok(all.axes[0].ids.some(x=>x.startsWith('tail-')));
  selectPool(state,'custom',selected);
  const first=resolve(state);
  assert.deepEqual(first.axes[0].ids,selected);
  assert.deepEqual(first.axes[0].shown,selected.slice(0,10));
  state.pages[0]=1;
  const next=resolve(restoreState(serialize(state,'zh-CN')));
  assert.deepEqual(next.axes[0].shown,selected.slice(10));
  assert.deepEqual([...unique(first),...unique(next)].sort(),ids(rows.filter(r=>selected.includes(r.family))));
});
test('Stable primary family and axis filters round-trip with view, date and pause',()=>{
  const state=makeState();
  state.view='side';state.paused=true;
  setYear(state,'2026');selectPool(state,'custom',['Claude','GPT']);
  setSlice(state,1,'static');setSlice(state,2,'2');
  const copy=restoreState(serialize(state,'zh-CN'));
  assert.equal(copy.paused,true);
  assert.equal(copy.view,state.view);
  assert.deepEqual(unique(resolve(copy)),ids(rows.filter(x=>x.year==='2026'&&x.q===2&&x.form==='static'&&state.include.includes(x.family))));
});
test('HTTP and MCP view URLs select exactly the reported cells, including a family outside the first seven',()=>{
  const catalogs=editions({zh,en:load('catalog.en.json'),atlas});
  const family=overview({},catalogs).facets.families.find((x,i)=>i>10&&x.key!=='Other').key;
  for(const params of [{},{family},{family:'Other'},{scope:'derivative'},{scope:'standard',year:'2026',quarter:1},{year:'2026',quarter:3,family:'GPT',form:'motion'}]){
    const result=overview(params,catalogs);
    assert.ok(result.total>0);
    const state=restoreState(new URL(result.viewUrl).hash);
    const cube=resolve(state);
    assert.equal(cube.visible.length,result.total);
    assert.ok(result.items.every(x=>cube.visible.some(y=>x.id===y.id)));
  }
});
test('Camera compass remains an orthonormal basis at every sampled orientation',()=>{
  for(const yaw of [-3,-1,0,1,2,3])for(const pitch of [-1.57,-.5,0,.8,1.57]){
    const axes=directions(yaw,pitch);
    for(const [i,v] of axes.entries())for(const [j,w] of axes.entries())
      assert.ok(Math.abs(v.reduce((n,k,m)=>n+k*w[m],0)-Number(i===j))<1e-9);
  }
});
test('Particle density omits untraced works and gives each measured work equal weight',()=>{
  const a={n:1,q:1,points:2,grid:[20,20],aspect:1,byteStart:0,align:[1,1,0,0]},
    b={...a,n:2,q:2,points:1,byteStart:2};
  const cell={items:[a,b,{...a,n:3,points:0}],traced:2,cover:b};
  const result=sampleGrid(cell,{align:true,emphasis:true},100,new Uint8Array([52,17,77]));
  assert.equal(result.hits,3);assert.equal(result.samples,3);
  assert.equal(result.reference.length,2);
  assert.equal(result.weights.reduce((n,v)=>n+v,0),2);
});
