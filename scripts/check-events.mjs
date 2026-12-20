import {normalize,selectEvents,todayDR} from '../assets/events.mjs';
import fs from 'node:fs';
import assert from 'node:assert/strict';
const raw=JSON.parse(fs.readFileSync('data/events.json'));
const d=normalize(raw);
assert.equal(d.events.length,raw.events.length,'invalid or duplicate feed rows');
const f={date:'all',city:'all',genre:'all',price:'all',sort:'date'};
const sample=[{...d.events[0],id:'sample1',date:'2026-12-20',time:'19:00',city:'Higüey',genre:'bachata',price:500,currency:'DOP'},{...d.events[0],id:'sample2',date:'2026-12-21',time:'20:00',city:'Santiago',genre:'salsa',price:60,currency:'USD'},{...d.events[0],id:'sample3',date:'2026-12-20',time:null,city:'Higüey',genre:'bachata',price:null,currency:null}];
assert.equal(selectEvents(sample,f,'2026-12-20').length,3);
assert.equal(selectEvents(sample,{...f,city:'Higüey'},'2026-12-20').length,2);
assert.equal(selectEvents(sample,{...f,city:'Santiago',genre:'bachata'},'2026-12-20').length,0);
assert.deepEqual(selectEvents(sample,{...f,price:'1000'},'2026-12-20').map(e=>e.id),['sample1']);
assert.deepEqual(selectEvents(sample,{...f,sort:'price'},'2026-12-20').map(e=>e.id),['sample1','sample3','sample2']);
assert.equal(selectEvents(sample,{...f,price:'unknown'},'2026-12-20').length,1);
assert.equal(selectEvents(sample,{...f,price:'usd'},'2026-12-20').length,1);
assert.equal(selectEvents(sample,{...f,date:'weekend'},'2026-12-20').length,2);
assert.equal(selectEvents(sample,f,'2027-01-01').length,0);
assert.equal(todayDR(new Date('2026-12-20T01:00Z')),'2026-12-19');
assert.equal(normalize({...raw,events:[...sample,{...sample[0],id:'bad',url:'javascript:alert(1)'}]}).events.length,3);
for(const lang of ['es','de','en','fr','ht']){
 const html=fs.readFileSync((lang==='es'?'':lang+'/')+'index.html','utf8');
 for(const key of ['city','date','genre','price','sort','results','status','more'])assert.ok(html.includes('id="iv-event-'+key+'"'));
 assert.ok(html.includes('href="#eventos"'));
 assert.ok(html.includes('src="/assets/events.mjs" type="module"'));
 assert.ok(html.includes('href="/assets/events.css"'));
 assert.ok(html.includes('id="eventos"'));
 assert.equal((html.match(/id="eventos"/g)||[]).length,1);
}
console.log('PASS: event feed, date, city, genre, currency, expiry, unsafe URL rejection and five localized homepage integrations.');

const base='https://islaviva-rd.pages.dev', sitemap=fs.readFileSync('sitemap.xml','utf8');
for(const lang of ['es','de','en','fr','ht']){
 const prefix=lang==='es'?'':lang+'/',page=fs.readFileSync(prefix+'eventos/index.html','utf8'),home=fs.readFileSync(prefix+'index.html','utf8'),url=base+'/'+prefix+'eventos/';
 assert.ok(page.includes('<html lang="'+lang+'">'));
 assert.ok(page.includes('<link rel="canonical" href="'+url+'">'));
 assert.ok(page.includes('name="robots" content="index,follow"'));
 assert.equal((page.match(/<h1\b/g)||[]).length,1);
 assert.ok(page.includes('id="eventos" data-events-expanded'));
 assert.ok(!page.includes('id="iv-event-page-link"'));
 assert.ok(home.includes('id="iv-event-page-link" href="/'+prefix+'eventos/"'));
 assert.ok(sitemap.includes('<loc>'+url+'</loc>'));
 for(const target of ['es','de','en','fr','ht','x-default']){
  const alt=base+'/'+(['es','x-default'].includes(target)?'':target+'/')+'eventos/';
  assert.ok(page.includes('hreflang="'+target+'" href="'+alt+'"'));
  assert.ok(sitemap.includes('<xhtml:link rel="alternate" hreflang="'+target+'" href="'+alt+'"/>'));
 }
}
console.log('PASS: five indexable event landing pages, internal links, canonical, hreflang and sitemap.');

const {holidayForDate,renderDailyHoliday}=await import('../assets/events.mjs');
for(const lang of ['es','de','en','fr','ht']){
 for(const date of ['2026-12-25','2027-01-01','2027-01-04','2027-01-06','2027-01-21','2027-01-25','2027-01-26','2027-02-27','2027-03-26','2027-05-01','2027-05-27','2027-08-16','2027-09-24','2027-11-06','2027-12-25']){
  const h=holidayForDate(date,lang);assert.ok(h?.title&&h.label&&h.note&&h.sourceLabel&&h.source.startsWith('https://'),date+' '+lang);
 }
 assert.equal(holidayForDate('2027-02-26',lang),null);
 assert.equal(holidayForDate('2027-02-28',lang),null);
 assert.equal(holidayForDate('2028-02-27',lang),null);
 assert.equal(holidayForDate('2027-02-30',lang),null);
}
assert.equal(holidayForDate('2027-02-27','de').title,'Tag der nationalen Unabhängigkeit');
assert.match(holidayForDate('2027-01-06','de').note,/04\/01\/2027/);
assert.match(holidayForDate('2027-01-04','de').note,/06\/01\/2027/);
assert.equal(todayDR(new Date('2027-02-27T03:59Z')),'2027-02-26');
assert.equal(todayDR(new Date('2027-02-27T04:00Z')),'2027-02-27');

// Small DOM test double: checks placement, duplicate prevention, language and day rollover.
let mounted=null;
const el=tag=>({tag,dataset:{},children:[],append(...children){this.children.push(...children)},remove(){mounted=null},replaceWith(other){mounted=other}});
const doc={documentElement:{lang:'de'},querySelector:()=>({after(card){mounted=card}}),getElementById:()=>mounted,createElement:el};
renderDailyHoliday(doc,new Date('2027-02-27T04:00Z'));
assert.equal(mounted.id,'iv-daily-holiday');assert.equal(mounted.children[1].textContent,'Tag der nationalen Unabhängigkeit');
const first=mounted;
renderDailyHoliday(doc,new Date('2027-02-27T12:00Z'));assert.equal(mounted,first);
doc.documentElement.lang='en';renderDailyHoliday(doc,new Date('2027-02-27T12:00Z'));assert.equal(mounted.children[1].textContent,'National Independence Day');
renderDailyHoliday(doc,new Date('2027-02-28T04:00Z'));assert.equal(mounted,null);
const eventCSS=fs.readFileSync('assets/events.css','utf8');
assert.match(eventCSS,/\.iv-events \.sectionhead \.underlink\{[^}]*white-space:normal[^}]*overflow-wrap:anywhere/);
assert.match(eventCSS,/@media\(max-width:650px\)\s*\{\s*\.iv-events \.sectionhead\{[^}]*flex-direction:column/);
console.log('PASS: official holiday dates, shifted days, five languages, DR midnight, DOM notice lifecycle and responsive CSS guards.');
