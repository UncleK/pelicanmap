// The edge deployment has a bundled fallback. The origin service imports
// api.mjs directly and reads exactly one release from its mounted site.
import catalog from './catalog.json' with {type:'json'};
import englishCatalog from './catalog.en.json' with {type:'json'};
import atlas from './atlas.json' with {type:'json'};
import api from './api.mjs';

const bundled={zh:catalog,en:englishCatalog,atlas};
export default {
  fetch(request,env={}){
    return api.fetch(request,{CATALOGS:env.CATALOGS||bundled,ASSETS:env.ASSETS});
  }
};
