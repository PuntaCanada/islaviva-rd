// A small local-only layer for navigation, reader preferences and public holidays.
// Official Ministry calendar reproduced in Senate bulletin 6 Nov 2026, p. 15.
// Dates are the actual non-working holidays, including moved dates; the original
// commemoration date is recorded for the two moved holidays. No network request.
export const holidayCalendar = [
 ['2027-01-01',null,['Año Nuevo','Neujahr','New Year’s Day','Jour de l’An','Joudlan']],
 ['2027-01-04','2027-01-06',['Día de los Reyes','Heilige Drei Könige','Three Kings’ Day','Épiphanie','Jou Twa Wa']],
 ['2027-01-21',null,['Nuestra Señora de la Altagracia','Tag der Jungfrau von Altagracia','Our Lady of Altagracia','Notre-Dame d’Altagracia','Notre-Dame d’Altagracia']],
 ['2027-01-25','2027-01-26',['Día de Duarte','Duarte-Tag','Duarte Day','Jour de Duarte','Jou Duarte']],
 ['2027-02-27',null,['Independencia Nacional','Unabhängigkeitstag','Independence Day','Jour de l’indépendance','Jou Endepandans']],
 ['2027-03-26',null,['Viernes Santo','Karfreitag','Good Friday','Vendredi saint','Vandredi Sen']],
 ['2027-05-01',null,['Día del Trabajo','Tag der Arbeit','Labour Day','Fête du Travail','Fèt Travay']],
 ['2027-05-27',null,['Corpus Christi','Fronleichnam','Corpus Christi','Fête-Dieu','Fèt Dye']],
 ['2027-08-16',null,['Restauración','Tag der Restauration','Restoration Day','Jour de la Restauration','Jou Restorasyon']],
 ['2027-09-24',null,['Nuestra Señora de las Mercedes','Tag der Jungfrau von Las Mercedes','Our Lady of Mercedes','Notre-Dame de la Merci','Notre-Dame de las Mercedes']],
 ['2027-11-06',null,['Constitución','Verfassungstag','Constitution Day','Jour de la Constitution','Jou Konstitisyon']],
 ['2027-12-25',null,['Navidad','Weihnachten','Christmas Day','Noël','Nwèl']]
];
export const holidayLocales=['es','de','en','fr','ht'];
export function dateInRD(now=new Date()){
 const parts=new Intl.DateTimeFormat('en-CA',{timeZone:'America/Santo_Domingo',year:'numeric',month:'2-digit',day:'2-digit'}).formatToParts(now);
 const part=p=>parts.find(x=>x.type===p).value;return `${part('year')}-${part('month')}-${part('day')}`;
}
export function upcomingHoliday(day){
 const entry=holidayCalendar.find(x=>x[0]>=day);
 if(!entry)return null;
 const days=(Date.parse(entry[0])-Date.parse(day))/86400000;
 return days>=0&&days<=7?{date:entry[0],commemoration:entry[1],names:entry[2],days}:null;
}
const text={es:['Feriado hoy en RD','Próximo feriado','Fecha original'],de:['Heute Feiertag in der DomRep','Nächster Feiertag','Ursprüngliches Datum'],en:['Public holiday today in the DR','Next public holiday','Original date'],fr:['Jour férié aujourd’hui en RD','Prochain jour férié','Date d’origine'],ht:['Jodi a se jou ferye nan RD','Pwochen jou ferye','Dat orijinal']};
export function initQuality(doc,storage){
 const root=doc.documentElement,locale=holidayLocales.includes(root.lang)?root.lang:'es';
 const buttons=[...doc.querySelectorAll('button[data-reading]')];
 const levels=['normal','large','xlarge'];
 const key='islaviva-reading-size';
 const setSize=value=>{const level=levels.includes(value)?value:'normal';root.dataset.reading=level;buttons.forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.reading===level)));};
 let saved;try{saved=storage?.getItem(key)}catch{}setSize(saved);
 buttons.forEach(b=>b.addEventListener('click',()=>{setSize(b.dataset.reading);try{storage?.setItem(key,b.dataset.reading)}catch{}}));
 const menu=doc.getElementById('iv-mobile-more');
 menu?.querySelectorAll('a').forEach(a=>a.addEventListener('click',()=>{menu.open=false;}));
 doc.addEventListener('keydown',e=>{if(e.key==='Escape'&&menu?.open){menu.open=false;menu.querySelector('summary').focus();}});
 doc.addEventListener('click',e=>{if(menu?.open&&!menu.contains(e.target))menu.open=false;});
 const box=doc.getElementById('iv-holiday');
 const updateHoliday=()=>{
  if(!box)return;const holiday=upcomingHoliday(dateInRD());box.hidden=!holiday;if(!holiday)return;
  const fmt=d=>new Intl.DateTimeFormat(locale,{dateStyle:'long',timeZone:'UTC'}).format(new Date(d+'T12:00:00Z'));
  doc.getElementById('iv-holiday-label').textContent=text[locale][holiday.days===0?0:1];
  doc.getElementById('iv-holiday-name').textContent=holiday.names[holidayLocales.indexOf(locale)];
  const date=doc.getElementById('iv-holiday-date');date.dateTime=holiday.date;date.textContent=fmt(holiday.date)+(holiday.commemoration?' · '+text[locale][2]+': '+fmt(holiday.commemoration):'');
 };
 updateHoliday();doc.addEventListener('visibilitychange',()=>{if(doc.visibilityState==='visible')updateHoliday();});
 // Only local clock checks, no added request or background service.
 return updateHoliday;
}
if(typeof document!=='undefined'){
 let storage;try{storage=window.localStorage}catch{}
 const update=initQuality(document,storage);setInterval(update,60000);
}
