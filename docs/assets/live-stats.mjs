const API = 'https://pelicanmap.aveniqa.com/api/v1/';
const sourceLabels = {
  ru: {origin:'Исходный эксперимент',zoo:'Pelican Zoo',wtf:'pelicans.wtf',community:'Сообщество · X, форумы и GitHub'},
  'pt-BR': {origin:'Experimento original',zoo:'Pelican Zoo',wtf:'pelicans.wtf',community:'Comunidade · X, fóruns e GitHub'},
  en: {origin:'Original experiment', zoo:'Pelican Zoo', wtf:'pelicans.wtf', community:'Community · X, forums & GitHub'},
  zh: {origin:'原点实验', zoo:'Pelican Zoo', wtf:'pelicans.wtf', community:'社区 · X、论坛与 GitHub'}
};

export function validateSummary(summary) {
  if (!Number.isSafeInteger(summary.total) || summary.total < 0 || !/^\d{4}-\d{2}-\d{2}$/.test(summary.updated)) throw Error('Invalid collection summary');
  return summary;
}

export async function loadLiveStats(fetcher = fetch) {
  const response=await fetcher(new URL('stats',API),{signal:AbortSignal.timeout(15000),credentials:'omit',cache:'no-store'});
  if(!response.ok)throw Error('Collection summary unavailable');
  const result=await response.json();
  validateSummary({total:result.works,updated:result.updated});
  const validNumber=value=>Number.isSafeInteger(value)&&value>=0;
  if(!validNumber(result.timeline)||!validNumber(result.derivatives)||result.timeline+result.derivatives!==result.works||result.counts?.cases!==result.works||result.counts?.timeline!==result.timeline||[result.years,result.sources].some(rows=>!Array.isArray(rows)||rows.some(row=>!validNumber(row.total))||rows.reduce((sum,row)=>sum+row.total,0)!==result.works))throw Error('Collection release changed during refresh');
  return result;
}

function chart(container, rows, lang, total) {
  const list = document.createElement('ul');
  list.className = 'stat-bars';
  for (const row of rows) {
    const item = document.createElement('li');
    const link = document.createElement('a');
    const destination = new URL((lang==='zh'?'':'/'+lang)+'/specimens/', 'https://pelicanmap.aveniqa.com');
    destination.searchParams.set(container.dataset.chart==='years'?'year':'source', row.key);
    destination.searchParams.set('view','images');
    link.href = destination;
    const label = document.createElement('span');
    label.textContent = sourceLabels[lang][row.key] || row.key;
    const count = document.createElement('strong');
    count.textContent = row.total.toLocaleString(lang==='zh'?'zh-CN':lang);
    const track = document.createElement('span');
    track.className = 'bar-track';
    track.setAttribute('aria-hidden','true');
    const fill = document.createElement('span');
    fill.style.width = `${total ? row.total/total*100 : 0}%`;
    track.append(fill);
    link.append(label,count,track);
    item.append(link);
    list.append(item);
  }
  container.replaceChildren(list);
}

export function startLiveStats() {
  const section = document.querySelector('[data-live-stats]');
  if (!section) return;
  const lang=Object.hasOwn(sourceLabels,document.documentElement.lang)?document.documentElement.lang:'zh';
  const status = document.querySelector('[data-stats-status]');
  const button = document.querySelector('[data-refresh-stats]');
  let busy = false, loaded = false;
  async function refresh() {
    if (busy) return;
    busy = true;
    button.disabled = true;
    section.setAttribute('aria-busy','true');
    try {
      const result = await loadLiveStats();
      const values = {cases:result.works,timeline:result.timeline,sourceCategories:result.sources.filter(r=>r.total>0).length,years:result.years.filter(r=>r.total>0).length};
      for (const [key,value] of Object.entries(values)) section.querySelector(`[data-stat="${key}"]`).textContent=value.toLocaleString(lang==='zh'?'zh-CN':lang);
      for (const kind of ['years','sources']) chart(section.querySelector(`[data-chart="${kind}"]`), result[kind],lang,result.works);
      const time = new Date().toLocaleTimeString(lang==='zh'?'zh-CN':lang,{hour:'2-digit',minute:'2-digit'});
      status.textContent = lang==='ru'?`Каталог от ${result.updated} · проверено в ${time}`:lang==='pt-BR'?`Catálogo de ${result.updated} · atualizado às ${time}`:lang==='en'?`Live data · catalog ${result.updated} · checked ${time}`:`在线数据 · 目录 ${result.updated} · ${time} 已同步`;
      status.dataset.state = 'live';
      loaded = true;
    } catch {
      status.textContent = lang==='ru'?'Данные на момент последней проверки · повторим через 5 минут':lang==='pt-BR'?'Últimos dados disponíveis · nova tentativa em 5 minutos':lang==='en'?(loaded?'Last successful update · retrying in 5 minutes':`Snapshot ${section.dataset.snapshot} · live data temporarily unavailable`):(loaded?'保留上次同步结果 · 5 分钟后重试':`${section.dataset.snapshot} 快照 · 在线数据暂不可用`);
      status.dataset.state = 'snapshot';
    } finally {
      section.removeAttribute('aria-busy');
      button.disabled = false;
      busy = false;
    }
  }
  button.addEventListener('click',refresh);
  refresh();
  setInterval(()=>{if(!document.hidden)refresh();},300000);
}

if (typeof document !== 'undefined') startLiveStats();
