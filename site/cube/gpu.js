// The CPU keeps the projected quad for hit-testing. One instanced draw submits
// those same quads in their existing depth order. A failed or lost GL context
// falls through to the identical 2-D projection without changing any IDs.
const vertex=`#version 300 es
precision highp float;
layout(location=0) in vec4 box;
layout(location=1) in vec4 uvBox;
layout(location=2) in vec4 pose;
layout(location=3) in vec4 tint;
uniform vec2 viewport;
out vec2 local;
flat out vec4 source;
flat out vec4 style;
flat out vec4 rim;
flat out vec2 extent;
void main(){
  vec2 signUV=vec2((gl_VertexID&1)==0?-1.:1.,(gl_VertexID&2)==0?-1.:1.);
  float halo=pose.z>.64?min(11.,box.z*.085)+2.:1.35;
  vec2 delta=signUV*(box.zw*.5+halo);
  vec2 p=box.xy+mat2(1.,pose.x,pose.y,1.)*delta;
  gl_Position=vec4((p/viewport*2.-1.)*vec2(1.,-1.),0.,1.);
  local=delta;
  extent=box.zw;
  source=uvBox;
  style=pose;
  rim=tint;
}`;
const fragment=`#version 300 es
precision highp float;
uniform sampler2D seed;
uniform float paper;
uniform sampler2D rest;
in vec2 local;
flat in vec4 source;
flat in vec4 style;
flat in vec4 rim;
flat in vec2 extent;
out vec4 frag;
void main(){
  vec2 edge=abs(local)-.5*extent;
  float dist=max(edge.x,edge.y);
  float level=style.z;
  vec2 point=source.xy+source.zw*clamp(local/extent+.5,vec2(0.),vec2(1.));
  vec3 rgb=(style.w<.5?textureLod(seed,point,rim.w):textureLod(rest,point,rim.w)).rgb;
  float light=clamp(.083+level*level*1.225,.085,1.);
  vec3 under=mix(vec3(.004,.023,.024),vec3(.922,.902,.846),paper);
  vec3 card=mix(under,rgb,light);
  float near=smoothstep(.61,.92,level);
  float aa=.49;
  float cover=1.-smoothstep(-aa,aa,dist);
  float shade=1.-smoothstep(.56,1.19,dist);
  float glow=near*.45*exp(-max(0.,dist-1.)*.34);
  float specular=near*(.15+.16*(1.-smoothstep(-.47,.02,local.y/extent.y)));
  vec3 outline=mix(mix(vec3(.003,.016,.017),vec3(.67,.65,.56),paper),rim.rgb,specular*shade);
  vec3 color=mix(outline,card,cover);
  float alpha=max(shade,glow);
  frag=vec4(color*alpha,alpha);
}`;

const stride=16;
function create(canvas,sheets,onLost){
  const options={alpha:true,antialias:false,depth:false,stencil:false,
    preserveDrawingBuffer:false,premultipliedAlpha:true,powerPreference:'default'};
  const fast=canvas.getContext('webgl2',{...options,failIfMajorPerformanceCaveat:true});
  const gl=fast||canvas.getContext('webgl2',options);
  const software=!fast;
  if(!gl||gl.getParameter(gl.MAX_TEXTURE_SIZE)<4096){canvas.dataset.quality='canvas2d';return}
  canvas.dataset.quality=software?'adaptive':'native';
  canvas.addEventListener('webglcontextlost',e=>{e.preventDefault();onLost()},{once:true});
  const program=gl.createProgram();
  for(const [type,source] of [[gl.VERTEX_SHADER,vertex],[gl.FRAGMENT_SHADER,fragment]]){
    const shader=gl.createShader(type);
    gl.shaderSource(shader,source);gl.compileShader(shader);
    if(!gl.getShaderParameter(shader,gl.COMPILE_STATUS))throw Error(gl.getShaderInfoLog(shader));
    gl.attachShader(program,shader);gl.deleteShader(shader);
  }
  gl.linkProgram(program);
  if(!gl.getProgramParameter(program,gl.LINK_STATUS))throw Error(gl.getProgramInfoLog(program));
  gl.useProgram(program);
  const paper=gl.getUniformLocation(program,'paper');
  const viewport=gl.getUniformLocation(program,'viewport');
  const buffer=gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER,buffer);
  for(let i=0;i<4;i++){
    gl.enableVertexAttribArray(i);
    gl.vertexAttribPointer(i,4,gl.FLOAT,false,4*stride,i*16);
    gl.vertexAttribDivisor(i,1);
  }
  gl.enable(gl.BLEND);gl.blendFunc(gl.ONE,gl.ONE_MINUS_SRC_ALPHA);
  gl.clearColor(0,0,0,0);
  const textures=[gl.createTexture(),gl.createTexture()];
  const loaded=[];
  for(let k=0;k<2;k++){
    gl.activeTexture(gl.TEXTURE0+k);
    gl.bindTexture(gl.TEXTURE_2D,textures[k]);
    gl.uniform1i(gl.getUniformLocation(program,k?'rest':'seed'),k);
    gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_S,gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_T,gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MAG_FILTER,gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.LINEAR_MIPMAP_LINEAR);
    gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,1,1,0,gl.RGBA,gl.UNSIGNED_BYTE,new Uint8Array(4));
  }
  let pool=new Float32Array(0);
  return function render(tiles,w,h,dpr){
    if(gl.isContextLost())return false;
    for(let k=0;k<2;k++){
      const image=sheets[k];
      if(!image||loaded[k]===image)continue;
      gl.activeTexture(gl.TEXTURE0+k);
      gl.bindTexture(gl.TEXTURE_2D,textures[k]);
      gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MAX_LEVEL,2);
      gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,gl.RGBA,gl.UNSIGNED_BYTE,image);
      gl.generateMipmap(gl.TEXTURE_2D);
      if(gl.getError()!==gl.NO_ERROR)return false;
      loaded[k]=image;
    }
    if(software)dpr=Math.min(dpr,Math.sqrt(530000/(w*h)));
    const width=Math.round(w*dpr),height=Math.round(h*dpr);
    if(canvas.width!==width||canvas.height!==height){canvas.width=width;canvas.height=height}
    gl.viewport(0,0,width,height);
    gl.uniform2f(viewport,w,h);
    gl.uniform1f(paper,document.documentElement.dataset.theme==='gold'?0:1);
    gl.clear(gl.COLOR_BUFFER_BIT);
    if(pool.length<stride*tiles.length){
      pool=new Float32Array(stride*Math.max(4096,Math.ceil(tiles.length*1.2)));
      gl.bufferData(gl.ARRAY_BUFFER,pool.byteLength,gl.DYNAMIC_DRAW);
    }
    let k=0;
    for(const t of tiles){
      const row=t.item,sheet=sheets[row.bank],rect=row.rect;
      const sw=sheet.naturalWidth,sh=sheet.naturalHeight;
      pool[k++]=t.x;pool[k++]=t.y;pool[k++]=t.w;pool[k++]=t.h;
      pool[k++]=(rect[0]+.35)/sw;pool[k++]=(rect[1]+.35)/sh;
      pool[k++]=(rect[2]-.7)/sw;pool[k++]=(rect[3]-.7)/sh;
      pool[k++]=t.theta;pool[k++]=t.skew;pool[k++]=t.level;pool[k++]=row.bank;
      const rgb=tints[row.tone||row.q];
      pool[k++]=rgb[0];pool[k++]=rgb[1];pool[k++]=rgb[2];
      pool[k++]=Math.min(1.8,Math.max(0,Math.log2(rect[2]/(dpr*t.w))-.22));
    }
    if(k){
      gl.bufferSubData(gl.ARRAY_BUFFER,0,pool,0,k);
      gl.drawArraysInstanced(gl.TRIANGLE_STRIP,0,4,tiles.length);
    }
    return true;
  };
}
const tints=[null,[1,.61,.32],[.33,.89,.91],[.65,.91,.63],[1,.84,.55]];
let renderer;
export function gpu(canvas,tiles,sheets,w,h,dpr,refresh){
  if(renderer===false)return false;
  const fallback=()=>{
    renderer=false;canvas.hidden=true;refresh();
  };
  try{
    if(!renderer)renderer=create(canvas,sheets,fallback);
    if(!renderer||!renderer(tiles,w,h,dpr)){renderer=false;return false}
    return true;
  }catch(error){
    console.warn('Using the canvas renderer.',error.message);
    renderer=false;return false;
  }
}
