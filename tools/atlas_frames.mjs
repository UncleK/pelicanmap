// Render just the first frame of a reviewed, self-contained SVG using libvips.
import fs from 'node:fs/promises';
import crypto from 'node:crypto';
import sharp from 'sharp';

const chunks=[];
for await(const x of process.stdin)chunks.push(x);
for(const {source,sha,target} of JSON.parse(Buffer.concat(chunks).toString('utf8'))){
  const bytes=await fs.readFile(source),xml=bytes.toString('utf8');
  if(crypto.createHash('sha256').update(bytes).digest('hex')!==sha)throw Error('Changed source');
  if(/<(?:script|foreignObject|!DOCTYPE|!ENTITY)\b|\b(?:xlink:)?href\s*=\s*['"]\s*(?!#)|@import\b|url\(\s*['"]?(?:https?:|file:|\/\/)/i.test(xml)){
    throw Error('Unsupported external or active SVG. Supply a reviewed safe poster instead.');
  }
  const {width,height}=await sharp(bytes).metadata();
  const density=Math.max(1,Math.min(900,Math.round(72*820/Math.max(width,height))));
  await sharp(bytes,{density,limitInputPixels:60_000_000}).resize({width:800,height:800,fit:'inside'}).png().toFile(target);
}
