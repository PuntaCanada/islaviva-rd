const LANGS={
es:{all:'Todos',allCities:'Toda República Dominicana',today:'Hoy',tomorrow:'Mañana',week:'Próximos 7 días',weekend:'Fin de semana',month:'Próximos 30 días',free:'Gratis',unknown:'Sin precio publicado',usd:'Precio en US$',max:'Hasta',date:'Próxima fecha',sortPrice:'Precio en RD$ (menor primero)',sortCity:'Ciudad (A–Z)',source:'Ver fuente',checked:'Consultado',updated:'Agenda revisada',unknownTime:'Hora por confirmar',restricted:'Ver condiciones de acceso',from:'Desde',results:'eventos',none:'No hay eventos publicados para esta selección.',error:'No se pudo cargar la agenda. Consulta las fuentes abajo.',show:'Mostrar todos',less:'Mostrar menos',genres:['Música en vivo','Merengue','Bachata','Salsa','Típico','Música urbana','Tropical','Fiesta / DJ','Electrónica','Rock','Jazz','Góspel','Otros']},
de:{all:'Alle',allCities:'Ganze DomRep',today:'Heute',tomorrow:'Morgen',week:'Nächste 7 Tage',weekend:'Wochenende',month:'Nächste 30 Tage',free:'Kostenlos',unknown:'Kein Preis veröffentlicht',usd:'Preis in US$',max:'Bis',date:'Nächster Termin',sortPrice:'Preis in RD$ (aufsteigend)',sortCity:'Ort (A–Z)',source:'Zur Quelle',checked:'Geprüft',updated:'Agenda geprüft',unknownTime:'Uhrzeit offen',restricted:'Zugangsbedingungen prüfen',from:'Ab',results:'Veranstaltungen',none:'Für diese Auswahl sind keine Veranstaltungen eingetragen.',error:'Die Agenda konnte nicht geladen werden. Siehe Quellen unten.',show:'Alle anzeigen',less:'Weniger anzeigen',genres:['Live-Musik','Merengue','Bachata','Salsa','Típico','Urbane Musik','Tropische Musik','Party / DJ','Elektronische Musik','Rock','Jazz','Gospel','Sonstiges']},
en:{all:'All',allCities:'Entire Dominican Republic',today:'Today',tomorrow:'Tomorrow',week:'Next 7 days',weekend:'Weekend',month:'Next 30 days',free:'Free',unknown:'Price not published',usd:'Price in US$',max:'Up to',date:'Upcoming first',sortPrice:'RD$ price (lowest first)',sortCity:'City (A–Z)',source:'View source',checked:'Checked',updated:'Agenda reviewed',unknownTime:'Time to be confirmed',restricted:'Check access conditions',from:'From',results:'events',none:'No events listed for this selection.',error:'Could not load events. See the sources below.',show:'Show all',less:'Show fewer',genres:['Live music','Merengue','Bachata','Salsa','Típico','Urban music','Tropical','Party / DJ','Electronic','Rock','Jazz','Gospel','Other']},
fr:{all:'Tous',allCities:'Toute la République dominicaine',today:'Aujourd’hui',tomorrow:'Demain',week:'7 prochains jours',weekend:'Week-end',month:'30 prochains jours',free:'Gratuit',unknown:'Prix non publié',usd:'Prix en US$',max:'Jusqu’à',date:'Date la plus proche',sortPrice:'Prix en RD$ (croissant)',sortCity:'Ville (A–Z)',source:'Voir la source',checked:'Consulté',updated:'Agenda vérifié',unknownTime:'Heure à confirmer',restricted:'Vérifiez les conditions d’accès',from:'À partir de',results:'événements',none:'Aucun événement publié pour cette sélection.',error:'Impossible de charger les événements. Consultez les sources ci-dessous.',show:'Tout afficher',less:'Afficher moins',genres:['Musique live','Merengue','Bachata','Salsa','Típico','Musique urbaine','Tropical','Fête / DJ','Électronique','Rock','Jazz','Gospel','Autre']},
ht:{all:'Tout',allCities:'Tout Repiblik Dominikèn',today:'Jodi a',tomorrow:'Demen',week:'7 jou k ap vini yo',weekend:'Wikenn',month:'30 jou k ap vini yo',free:'Gratis',unknown:'Pri a pa pibliye',usd:'Pri an US$',max:'Jiska',date:'Dat ki pi pre a',sortPrice:'Pri an RD$ (pi ba an premye)',sortCity:'Vil (A–Z)',source:'Gade sous la',checked:'Verifye',updated:'Dènye verifikasyon',unknownTime:'Lè a poko konfime',restricted:'Verifye kondisyon antre',from:'Apati',results:'evènman',none:'Pa gen evènman pou seleksyon sa a.',error:'Nou pa ka chaje evènman yo. Gade sous ki anba yo.',show:'Montre tout',less:'Montre mwens',genres:['Mizik an dirèk','Merengue','Bachata','Salsa','Típico','Mizik iben','Twopikal','Fèt / DJ','Elektwonik','Rock','Jazz','Gospel','Lòt']}
};
const genres=['live','merengue','bachata','salsa','tipico','urban','tropical','party','electronic','rock','jazz','gospel','other'];
const cities=['Higüey','Bávaro','Punta Cana','La Romana','El Seibo','Santiago','Santo Domingo','Santo Domingo Este','Puerto Plata','Samaná','Sosúa','Las Terrenas','Boca Chica'];
const tz='America/Santo_Domingo';
export function todayDR(now=new Date()){
 const parts=new Intl.DateTimeFormat('en-US',{timeZone:tz,year:'numeric',month:'2-digit',day:'2-digit'}).formatToParts(now);
 const part=k=>parts.find(p=>p.type===k).value;
 return part('year')+'-'+part('month')+'-'+part('day');
}
function addDays(date,n){const d=new Date(date+'T12:00:00Z');d.setUTCDate(d.getUTCDate()+n);return d.toISOString().slice(0,10)}
function validDate(v){if(typeof v!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(v))return false;const d=new Date(v+'T12:00:00Z');return Number.isFinite(d.getTime())&&d.toISOString().slice(0,10)===v}
export function normalize(data){
 if(!data||!validDate(data.updated)||!Array.isArray(data.events))throw Error('Invalid event feed');
 const seen=new Set();
 const events=data.events.filter(e=>{
  if(!e||!['id','title','city','venue','source'].every(k=>typeof e[k]==='string'&&e[k].trim())||!validDate(e.date)||!validDate(e.checked)||!genres.includes(e.genre)||seen.has(e.id))return false;
  if(e.time!==null&&!/^([01]\d|2[0-3]):[0-5]\d$/.test(e.time))return false;
  if(e.price!==null&&(!Number.isFinite(e.price)||e.price<0||!['DOP','USD'].includes(e.currency)))return false;
  try{const u=new URL(e.url);if(u.protocol!=='https:'||u.username||u.password)return false}catch{return false}
  seen.add(e.id);return true;
 });
 return {updated:data.updated,events};
}
export function selectEvents(events,filters,today){
 let start=today,end=null;
 if(filters.date==='today')end=today;
 if(filters.date==='tomorrow')start=end=addDays(today,1);
 if(filters.date==='week')end=addDays(today,6);
 if(filters.date==='month')end=addDays(today,29);
 if(filters.date==='weekend'){
  const dow=new Date(today+'T12:00:00Z').getUTCDay();
  const fri=dow===0?-2:dow===6?-1:(5-dow+7)%7;
  start=addDays(today,Math.max(0,fri));end=addDays(today,fri+2);
 }
 let out=events.filter(e=>e.date>=start&&(!end||e.date<=end)&&
  (filters.city==='all'||e.city===filters.city)&&
  (filters.genre==='all'||e.genre===filters.genre)&&
  (filters.price==='all'||(filters.price==='free'&&e.price===0)||(filters.price==='unknown'&&e.price===null)||(filters.price==='usd'&&e.currency==='USD'&&e.price!==null)||
   (/^\d+$/.test(filters.price)&&e.currency==='DOP'&&e.price!==null&&e.price<=Number(filters.price))));
 const dateOrder=(a,b)=>a.date.localeCompare(b.date)||(a.time||'99:99').localeCompare(b.time||'99:99')||a.title.localeCompare(b.title);
 const price=e=>e.price===0?0:e.currency==='DOP'&&e.price!==null?e.price:Infinity;
 out.sort((a,b)=>filters.sort==='price'?(price(a)-price(b)||dateOrder(a,b)):filters.sort==='city'?(a.city.localeCompare(b.city)||dateOrder(a,b)):dateOrder(a,b));
 return out;
}
async function mount(){
 const root=document.querySelector('#eventos');if(!root)return;
 const lang=document.documentElement.lang,t=LANGS[lang]||LANGS.es;
 const get=id=>document.getElementById('iv-event-'+id);
 const field=Object.fromEntries(['city','date','genre','price','sort'].map(k=>[k,get(k)]));
 const status=get('status'),grid=get('results'),more=get('more');let expanded=root.hasAttribute('data-events-expanded');
 const fmt=new Intl.DateTimeFormat(lang,{timeZone:tz,day:'numeric',month:'short',weekday:'short'});
 const dateLabel=date=>lang==='ht'?date.split('-').reverse().join('/'):fmt.format(new Date(date+'T12:00:00-04:00'));
 const num=new Intl.NumberFormat(lang,{maximumFractionDigits:2});
 const fill=(el,rows)=>{el.replaceChildren(...rows.map(([value,name])=>new Option(name,value)));el.disabled=false;};
 const node=(tag,cls,value)=>{const e=document.createElement(tag);if(cls)e.className=cls;if(value!==undefined)e.textContent=value;return e};
 let data;
 try{
  const response=await fetch('/data/events.json',{cache:'no-cache'});if(!response.ok)throw Error('HTTP '+response.status);
  data=normalize(await response.json());
 }catch(e){status.textContent=t.error;return}
 fill(field.city,[['all',t.allCities],...[...new Set([...cities,...data.events.map(e=>e.city)])].map(c=>[c,c])]);
 fill(field.date,[['all',t.all],['today',t.today],['tomorrow',t.tomorrow],['weekend',t.weekend],['week',t.week],['month',t.month]]);
 fill(field.genre,[['all',t.all],...genres.map((g,i)=>[g,t.genres[i]])]);
 fill(field.price,[['all',t.all],['free',t.free],...['500','1000','2000','5000'].map(n=>[n,t.max+' RD$ '+num.format(Number(n))]),['usd',t.usd],['unknown',t.unknown]]);
 fill(field.sort,[['date',t.date],['price',t.sortPrice],['city',t.sortCity]]);
 function render(){
  const filters=Object.fromEntries(Object.entries(field).map(([k,e])=>[k,e.value]));
  const matches=selectEvents(data.events,filters,todayDR());
  status.textContent=matches.length+' '+(matches.length===1?({es:'evento',de:'Veranstaltung',en:'event',fr:'événement',ht:'evènman'}[lang]||'evento'):t.results)+' · '+t.updated+': '+dateLabel(data.updated);
  grid.replaceChildren();
  if(!matches.length)grid.append(node('p','iv-event-status',t.none));
  for(const e of (expanded?matches:matches.slice(0,3))){
   const card=node('article','iv-event-card');
   card.append(node('p','iv-event-date',dateLabel(e.date)+' · '+(e.time||t.unknownTime)),node('span','iv-event-genre',t.genres[genres.indexOf(e.genre)]),node('h3','',e.title),node('p','','📍 '+e.city+' · '+e.venue));
   const price=e.price===null?t.unknown:e.price===0?t.free:t.from+' '+(e.currency==='USD'?'US$ ':'RD$ ')+num.format(e.price);
   card.append(node('p','iv-event-price',price));
   if(e.restricted)card.append(node('p','',t.restricted));
   card.append(node('p','',t.checked+': '+dateLabel(e.checked)));
   const a=node('a','',t.source+' · '+e.source+' ↗');a.href=e.url;a.target='_blank';a.rel='noopener noreferrer';card.append(a);
   grid.append(card);
  }
  more.hidden=matches.length<=3;more.textContent=expanded?t.less:t.show;more.setAttribute('aria-expanded',String(expanded));more.setAttribute('aria-controls',grid.id);
 }
 for(const e of Object.values(field))e.addEventListener('change',()=>{expanded=true;render()});
 more.addEventListener('click',()=>{expanded=!expanded;render()});
 render();
}
if(typeof document!=='undefined')mount();
