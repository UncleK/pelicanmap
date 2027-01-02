/** Check the public checkout's paths and bilingual catalog semantics. */
import fs from 'node:fs';
import path from 'node:path';
import assert from 'node:assert/strict';
import {fileURLToPath} from 'node:url';
import {isCase,inTimeline} from '../site/assets/browse.js';
const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..');
const read=p=>fs.readFileSync(path.join(root,p),'utf8');
// Language switches use the destination language's own name.
const withoutChineseSwitch=doc=>doc.replace(/<a\b[^>]*\blang="zh-CN"[^>]*>[\s\S]*?<\/a>/g,'');
const zh=JSON.parse(read('site/catalog.json'));
const en=JSON.parse(read('site/catalog.en.json'));
assert.deepEqual(zh.counts,en.counts);
assert.deepEqual(zh.items.map(x=>x.id).sort(),en.items.map(x=>x.id).sort());
assert.equal(zh.items.filter(isCase).length,zh.counts.cases);
assert.equal(zh.items.filter(inTimeline).length,zh.counts.timeline);
assert.equal(new Set(zh.items.map(x=>x.id)).size,zh.items.length);
let links=0;
for(const file of ['docs/index.html','docs/en/index.html','docs/zh/index.html','docs/ru/index.html','docs/pt-BR/index.html']){
  const doc=read(file);
  assert.match(doc,/<html lang="(?:zh-CN|en|ru|pt-BR)"/);
  if(!file.includes('/zh/'))assert.ok(!/[\u3400-\u9fff]/.test(withoutChineseSwitch(doc)),'English page contains Chinese text: '+file);
  assert.match(doc,/name="viewport"/);
  assert.match(doc,/data-theme-toggle/);
  assert.match(doc,/get_overview/);
  assert.match(doc,/api\/v1\/overview/);
  for(const lang of ['zh-CN','en','ru','pt-BR'])assert.ok(doc.includes('hreflang="'+lang+'"'));
  for(const match of doc.matchAll(/(?:href|src)="([^"#]+)"/g)){
    const target=match[1];
    if(/^(?:https?:|data:|mailto:)/.test(target))continue;
    assert.ok(!target.startsWith('/'),'Pages assets must support the repository subpath: '+target);
    let local=path.resolve(root,path.dirname(file),target.split('?')[0]);
    if(fs.existsSync(local)&&fs.statSync(local).isDirectory())local=path.join(local,'index.html');
    assert.ok(fs.existsSync(local),file+' → '+target);
    links++;
  }
  for(const key of ['cases','timeline'])assert.ok(doc.includes('>'+zh.counts[key].toLocaleString('en-US')+'</strong>'));
  assert.match(doc,/data-live-stats/);
  assert.match(doc,/data-chart="sources"/);
  assert.match(doc,/live-stats\.mjs/);
  assert.match(doc,/llms\.txt/);
  assert.match(doc,/model-releases\.json/);
}
for(const p of ['README.md','README.en.md','README.zh-CN.md','NOTICE.md','CONTRIBUTING.md','LICENSE','docs/assets/github-cover-en.svg','docs/assets/social-preview-en.png'])assert.ok(fs.existsSync(path.join(root,p)),p);
for(const p of ['README.md','README.en.md','NOTICE.md','CONTRIBUTING.md','SECURITY.md','docs/DEVELOPMENT.md','docs/INTEGRATIONS.md'])assert.ok(!/[\u3400-\u9fff]/.test(withoutChineseSwitch(read(p))),'English documentation contains Chinese text: '+p);
assert.equal(read('README.md'),read('README.en.md'));
for(const file of ['README.md','README.en.md','README.zh-CN.md']){
  const block=read(file).match(/<!-- collection-stats:start -->([\s\S]*?)<!-- collection-stats:end -->/);
  assert.ok(block,file+' missing generated statistics');
  const derivatives=zh.items.filter(x=>isCase(x)&&x.topicTags?.includes('derivative')).length;
  for(const number of [zh.counts.cases,zh.counts.timeline,derivatives])assert.ok(block[1].includes('**'+number.toLocaleString('en-US')+'**'),file+' has stale statistics');
  for(const locale of ['ru','pt-BR'])assert.ok(block[1].includes('/'+locale+'/'),file+' missing locale '+locale);
}
for(const p of ['docs/INTEGRATIONS.md','docs/INTEGRATIONS.zh-CN.md']){
  for(const term of ['model-release','artwork-date','releaseDate','detailFrames','referenceOnly','Streamable HTTP','tools/list','resources/list'])assert.ok(read(p).includes(term),p+' missing '+term);
}
assert.match(read('NOTICE.md'),/does not relicense/);
console.log(JSON.stringify({editions:4,works:zh.counts.cases,timeline:zh.counts.timeline,records:zh.items.length,localPageLinks:links}));
