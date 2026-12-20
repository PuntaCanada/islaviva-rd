import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {normalize,selectNotices,todayDR} from '../assets/safety.mjs';
const raw=JSON.parse(readFileSync('data/safety.json','utf8')), data=normalize(raw);
assert.equal(data.items.length,raw.items.length,'all editorial items must be valid and unique');
const sample={id:'fixture',published:'2026-12-19',type:'rescue',regions:['Santiago'],source:'Policía Nacional',url:'https://www.policianacional.gob.do/test-article/',title:{es:'Prueba',de:'Test',en:'Test',fr:'Essai',ht:'Tès'}};
const fixture=normalize({checked:'2026-12-20',method:'editorial-public-sources',items:[sample,{...sample,id:'national',type:'prevention',regions:['RD'],url:'https://presidencia.gob.do/noticias/test/'},{...sample,id:'old',published:'2026-12-05',url:'https://www.policianacional.gob.do/old/'},{...sample,id:'future',published:'2026-12-21',url:'https://www.policianacional.gob.do/future/'},{...sample,id:'bad',url:'https://evil.example/evil/'},{...sample,id:'duplicate'},{...sample,id:'missinglang',url:'https://www.policianacional.gob.do/missing/',title:{es:'Prueba'}}]});
assert.equal(fixture.items.length,3);
assert.equal(selectNotices(fixture.items,{},'2026-12-20').length,2);
assert.equal(selectNotices(fixture.items,{region:'Santiago'},'2026-12-20').length,1);
assert.equal(selectNotices(fixture.items,{region:'Higüey'},'2026-12-20').length,0);
assert.equal(selectNotices(fixture.items,{region:'RD',type:'prevention'},'2026-12-20').length,1);
assert.equal(selectNotices(fixture.items,{type:'traffic'},'2026-12-20').length,0);
assert.equal(selectNotices(fixture.items,{},'2027-01-05').length,0);
assert.equal(todayDR(new Date('2026-12-21T02:00:00Z')),'2026-12-20');
for(const lang of ['es','de','en','fr','ht']){
 const html=readFileSync(lang==='es'?'index.html':lang+'/index.html','utf8');
 for(const id of ['seguridad','iv-safety-title','iv-safety-region','iv-safety-type','iv-safety-status','iv-safety-results','iv-safety-more'])assert.equal((html.match(new RegExp('id="'+id+'"','g'))||[]).length,1,lang+' '+id);
 assert.ok(html.includes('href="#seguridad"'));
 assert.ok(html.includes('src="/assets/safety.mjs"'));
 assert.ok(html.includes('href="/assets/safety.css"'));
}
console.log('PASS: safety snapshot, valid government URLs, translations, filters, date, expiry, duplicate rejection and five localized homepage integrations.');
