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
