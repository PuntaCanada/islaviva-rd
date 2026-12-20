const LANGS={
 es:{all:'Todas',allRegions:'Toda República Dominicana',national:'Nacional',types:['Investigaciones y detenciones','Prevención y seguridad','Rescates y asistencia','Tránsito'],count:'comunicados',reviewed:'Revisión editorial',empty:'No hay comunicados recientes registrados para estos filtros. Esto no significa que no haya incidentes.',error:'No se pudieron cargar los comunicados. Consulta las fuentes oficiales.',stale:'La revisión editorial tiene más de 2 días.',source:'Fuente original',more:'Ver todos',less:'Ver menos'},
 de:{all:'Alle',allRegions:'Ganze DomRep',national:'Landesweit',types:['Ermittlungen & Festnahmen','Prävention & Sicherheit','Rettung & Hilfe','Verkehr'],count:'Meldungen',reviewed:'Redaktionell geprüft',empty:'Für diese Filter sind keine neueren Meldungen erfasst. Das bedeutet nicht, dass es keine Vorfälle gibt.',error:'Die Meldungen konnten nicht geladen werden. Siehe offizielle Quellen.',stale:'Die letzte redaktionelle Prüfung liegt mehr als 2 Tage zurück.',source:'Originalquelle',more:'Alle anzeigen',less:'Weniger anzeigen'},
 en:{all:'All',allRegions:'Entire Dominican Republic',national:'Nationwide',types:['Investigations & arrests','Prevention & safety','Rescue & assistance','Traffic'],count:'notices',reviewed:'Editorial review',empty:'No recent notices recorded for these filters. This does not mean there are no incidents.',error:'Could not load notices. See official sources.',stale:'The editorial review is more than 2 days old.',source:'Original source',more:'Show all',less:'Show fewer'},
 fr:{all:'Tous',allRegions:'Toute la République dominicaine',national:'National',types:['Enquêtes et arrestations','Prévention et sécurité','Secours et assistance','Circulation'],count:'communiqués',reviewed:'Vérification éditoriale',empty:'Aucun communiqué récent enregistré pour ces filtres. Cela ne signifie pas qu’il n’y a aucun incident.',error:'Impossible de charger les communiqués. Consultez les sources officielles.',stale:'La dernière vérification éditoriale date de plus de 2 jours.',source:'Source originale',more:'Tout afficher',less:'Afficher moins'},
 ht:{all:'Tout',allRegions:'Tout Repiblik Dominikèn',national:'Tout peyi a',types:['Ankèt ak arestasyon','Prevansyon ak sekirite','Sekou ak asistans','Trafik'],count:'kominike',reviewed:'Verifikasyon editoryal',empty:'Pa gen kominike resan ki anrejistre pou filtè sa yo. Sa pa vle di pa gen ensidan.',error:'Nou pa ka chaje kominike yo. Gade sous ofisyèl yo.',stale:'Dènye verifikasyon editoryal la fèt sa gen plis pase 2 jou.',source:'Sous orijinal',more:'Montre tout',less:'Montre mwens'}
};
const TYPES=['investigation','prevention','rescue','traffic'];
const CITIES=['RD','Higüey','Bávaro','Punta Cana','La Romana','El Seibo','Santiago','Santo Domingo','Santo Domingo Este','Puerto Plata','Samaná','Sosúa','Las Terrenas','Boca Chica'];
const DOMAINS=new Set(['policianacional.gob.do','www.policianacional.gob.do','presidencia.gob.do','www.presidencia.gob.do','911.gob.do','www.911.gob.do','digesett.gob.do','www.digesett.gob.do','coe.gob.do','www.coe.gob.do','dncd.gob.do','www.dncd.gob.do','politur.gob.do','www.politur.gob.do','centralnoticias.gob.do','intrant.gob.do','www.intrant.gob.do']);
const TZ='America/Santo_Domingo';
export function todayDR(now=new Date()){
 const parts=new Intl.DateTimeFormat('en-US',{timeZone:TZ,year:'numeric',month:'2-digit',day:'2-digit'}).formatToParts(now);
 return ['year','month','day'].map(k=>parts.find(p=>p.type===k).value).join('-');
}
function validDate(v){
 if(typeof v!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(v))return false;
 const d=new Date(v+'T12:00:00Z');return Number.isFinite(+d)&&d.toISOString().slice(0,10)===v;
}
function ageInDays(date,today){return (Date.parse(today+'T12:00:00Z')-Date.parse(date+'T12:00:00Z'))/86400000;}
export function normalize(data){
 if(!data||data.method!=='editorial-public-sources'||!validDate(data.checked)||!Array.isArray(data.items))throw Error('Invalid safety notices');
 const ids=new Set(),urls=new Set();
 const items=data.items.filter(e=>{
  if(!e||typeof e.id!=='string'||!e.id||ids.has(e.id)||typeof e.source!=='string'||!e.source.trim()||!validDate(e.published)||e.published>data.checked||!TYPES.includes(e.type)||!Array.isArray(e.regions)||!e.regions.length||!e.regions.every(r=>typeof r==='string'&&r.trim())||!Object.keys(LANGS).every(l=>typeof e.title?.[l]==='string'&&e.title[l].trim()))return false;
  try{const u=new URL(e.url);if(u.protocol!=='https:'||u.port||u.username||u.password||!DOMAINS.has(u.hostname)||u.pathname==='/')return false;if(urls.has(u.href))return false;urls.add(u.href);}catch{return false;}
  ids.add(e.id);return true;
 });
 return {checked:data.checked,items};
}
export function selectNotices(items,{region='all',type='all'}={},today=todayDR()){
 return items.filter(e=>ageInDays(e.published,today)>=0&&ageInDays(e.published,today)<=14&&(region==='all'||e.regions.includes(region))&&(type==='all'||e.type===type)).sort((a,b)=>b.published.localeCompare(a.published)||a.id.localeCompare(b.id));
}
async function mount(){
 const root=document.getElementById('seguridad');if(!root)return;
 const lang=document.documentElement.lang,t=LANGS[lang]||LANGS.es;
 const get=id=>document.getElementById('iv-safety-'+id);
 const region=get('region'),type=get('type'),status=get('status'),grid=get('results'),more=get('more');let expanded=false;
 const node=(tag,cls,value)=>{const e=document.createElement(tag);if(cls)e.className=cls;if(value!==undefined)e.textContent=value;return e};
 const fill=(el,rows)=>{el.replaceChildren(...rows.map(([v,n])=>new Option(n,v)));el.disabled=false;};
 const fmt=new Intl.DateTimeFormat(lang==='ht'?'fr':lang,{timeZone:TZ,day:'numeric',month:'short',year:'numeric'});
 const dateLabel=v=>lang==='ht'?v.split('-').reverse().join('/'):fmt.format(new Date(v+'T12:00:00-04:00'));
 const labelRegion=r=>r==='RD'?t.national:r;
 let data;
 try{const r=await fetch('/data/safety.json',{cache:'no-cache',signal:AbortSignal.timeout(8000)});if(!r.ok)throw Error('HTTP '+r.status);data=normalize(await r.json());if(data.checked>todayDR())throw Error('Future review');}
 catch{status.textContent=t.error;return;}
 fill(region,[['all',t.allRegions],...[...new Set([...CITIES,...data.items.flatMap(e=>e.regions)])].map(r=>[r,labelRegion(r)])]);
 fill(type,[['all',t.all],...TYPES.map((v,i)=>[v,t.types[i]])]);
 function render(){
  const today=todayDR();const selected=selectNotices(data.items,{region:region.value,type:type.value},today);
  const singular={es:'comunicado',de:'Meldung',en:'notice',fr:'communiqué',ht:'kominike'};
  status.textContent=selected.length+' '+(selected.length===1?(singular[lang]||singular.es):t.count)+' · '+t.reviewed+': '+dateLabel(data.checked)+(ageInDays(data.checked,today)>2?' · '+t.stale:'');
  grid.replaceChildren();
  if(!selected.length)grid.append(node('p','iv-safety-empty',t.empty));
  for(const entry of (expanded?selected:selected.slice(0,3))){
   const card=node('article','iv-safety-card');
   card.append(node('p','iv-safety-meta',dateLabel(entry.published)+' · '+t.types[TYPES.indexOf(entry.type)]),node('h3','',entry.title[lang]||entry.title.es),node('p','','📍 '+entry.regions.map(labelRegion).join(' · ')));
   const a=node('a','',t.source+' · '+entry.source+' ↗');a.href=entry.url;a.target='_blank';a.rel='noopener noreferrer';card.append(a);grid.append(card);
  }
  more.hidden=selected.length<=3;more.textContent=expanded?t.less:t.more;more.setAttribute('aria-expanded',String(expanded));
 }
 for(const field of [region,type])field.addEventListener('change',()=>{expanded=true;render()});
 more.addEventListener('click',()=>{expanded=!expanded;render()});render();
}
if(typeof document!=='undefined')mount();
