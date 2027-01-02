import {build} from 'esbuild';
const graph=await build({metafile:true,entryPoints:['site/start.mjs'],outfile:'deploy-build/server.mjs',bundle:true,platform:'node',format:'esm',target:'node24',banner:{js:"import {createRequire} from 'node:module'; const require=createRequire(import.meta.url);"}});
const snapshots=Object.keys(graph.metafile.inputs).filter(file=>/(?:^|\/)(?:catalog(?:\.en)?|atlas)\.json$/.test(file));
if(snapshots.length)throw Error('Server must read the active site, found bundled catalogs: '+snapshots.join(', '));
