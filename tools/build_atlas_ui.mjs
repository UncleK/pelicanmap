import { build } from 'esbuild';
import { readFile, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../', import.meta.url));
const { outputFiles } = await build({
  absWorkingDir:root, entryPoints:{atlas:'site/cube/app.js', layout:'site/cube/cube.css'},
  outdir:'site/assets', bundle:true, platform:'browser',format:'iife',minify:true,write:false,
  charset:'utf8',target:['chrome110','firefox112','safari16.4'],supported:{nesting:false},
  legalComments:'none',logLevel:'warning'
});
for (const file of outputFiles) {
  const target = file.path.replace(/layout\.css$/,'atlas.css');
  const old = await readFile(target).catch(()=>null);
  if (!old?.equals(file.contents)) {
    if (process.argv.includes('--check')) throw new Error('Run npm run build:atlas to refresh '+target);
    await writeFile(target,file.contents);
  }
}
