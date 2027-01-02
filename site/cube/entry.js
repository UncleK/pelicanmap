// Geometry and collection axes are sufficient for navigation. Defer URLs and
// high-resolution contour offsets until the first interactive frame is visible.
async function read(url,packed,priority){
  const options={priority};
  if(AbortSignal.timeout)options.signal=AbortSignal.timeout(45000);
  const res=await fetch(url,options);
  if(!res.ok)throw Error('Missing atlas');
  const body=packed?new Response(res.body.pipeThrough(new DecompressionStream('gzip'))):res;
  const bytes=await body.arrayBuffer();
  if(globalThis.crypto?.subtle){
    const hash=await crypto.subtle.digest('SHA-256',bytes);
    const actual=Array.from(new Uint8Array(hash),x=>x.toString(16).padStart(2,'0')).join('').slice(0,12);
    if(new URL(url,location.href).searchParams.get('v')!==actual)throw Error('Mismatched atlas index');
  }
  return JSON.parse(new TextDecoder().decode(bytes));
}

export async function entryData(launch,getVisible,refresh){
  const {index,quick,total}=launch.dataset;
  const packed=typeof DecompressionStream==='function';
  const complete=async priority=>{
    const plain=()=>read(index.replace('index.bin','index.json'),false,priority);
    const data=await (packed?read(index,true,priority).catch(plain):plain());
    data.rows=data.rows.map(values=>Object.fromEntries(data.fields.map((key,i)=>[key,values[i]])));
    return data;
  };
  if(!quick||!packed)return complete('high');
  try{
    const data=await read(quick,true,'high');
    if(data.version!==new URL(index,location.href).searchParams.get('v')||data.total!==Number(total))
      throw Error('Stale preview');
    const columns=Object.entries(data.columns);
    if(!columns.length||columns.some(([,c])=>c.length!==data.total))throw Error('Incomplete columns');
    data.rows=Array.from({length:data.total},(_,i)=>Object.fromEntries(columns.map(([key,c])=>[key,c[i]])));
    delete data.columns;
    let pending;
    data.hydrate=(priority='auto')=>pending??=complete(priority).then(full=>{
      if(full.total!==data.total||full.pointsHash!==data.pointsHash||full.rows.length!==data.rows.length||
        full.rows.some((r,i)=>r.id!==data.rows[i].id||r.n!==data.rows[i].n))throw Error('Atlas detail mismatch');
      const byNumber=new Map(full.rows.map(r=>[r.n,r]));
      const extend=row=>{
        const detail=byNumber.get(row.n);
        for(const field of full.fields)if(!(field in row))row[field]=detail[field];
      };
      data.rows.forEach(extend);
      // A filtered projection can have shallow copies with its own period colors.
      getVisible()?.forEach(extend);
      data.hydrated=true;
      refresh();
    }).catch(e=>{pending=null;throw e});
    return data;
  }catch{return complete('high')}
}
