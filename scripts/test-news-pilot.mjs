import {readFileSync} from 'node:fs';
import vm from 'node:vm';
import assert from 'node:assert/strict';
const app=readFileSync('assets/home-app.js','utf8');
new vm.Script(app);
const src=app.slice(app.indexOf('function workerTitleTranslations('),app.indexOf('async function loadAutoNews(){'));
const merge=vm.runInNewContext(src+'\nmergePilotNews',{URL,Date,Map,Set,Object,Number,Array,Math});
const proxy=vm.runInNewContext(readFileSync('functions/api/news-pilot.js','utf8').split('export async function')[0]+'\ngetPilotResponse',{URL,Request,Response,AbortSignal,fetch});
const now=Date.parse('2026-12-15T00:02:00Z'),stamp=new Date(now-60000).toISOString(),pub=new Date(now-22*60000).toISOString();
const old={title:'Old',source:'El Día',url:'https://eldia.com.do/old/',published:pub,translations:{de:'Alt'},image:'https://example.org/a.jpg',category:'Política'};
const item={title:'Noticias de Higüey y Bávaro',url:'https://bavarodigital.net/new/',source:'Bávaro Digital',published:pub};
const b={items:[old],updated:stamp,source_status:'ok'},p={pilot:true,stale:false,updated:stamp,last_attempt:stamp,source_status:'ok',sources:[{source:'El Día',ok:true},{source:'Bávaro Digital',ok:true}],items:[{...old,url:'https://www.eldia.com.do/old/?utm_source=test',title:'Changed'},item]};
let count=0;async function test(name,fn){await fn();count++;console.log('PASS',name)}
const m=merge(b,p,now);
await test('merge, dedup and old metadata',()=>{assert.equal(m.items.length,2);assert.equal(m.items[0],old);assert.equal(m.items[0].translations.de,'Alt')});
await test('regional labels and original time',()=>{assert.equal(m.items[1].regions.join(','),'Higüey,Punta Cana');assert.equal(m.items[1].published,pub);assert.equal(m.items[1].image,'');assert.equal(Object.keys(m.items[1].translations).length,0)});
await test('independent source timestamps',()=>{assert.equal(m.updated,b.updated);assert.equal(m.worker_pilot.added,1)});
for(const [name,bad] of Object.entries({stale:{...p,stale:true},unavailable:{...p,source_status:'unavailable'},old:{...p,updated:'2026-12-14T00:00:00Z'},foreign:{...p,items:[{...item,url:'https://evil.example/x'}]},future:{...p,items:[{...item,published:'2026-12-16T00:00:00Z'}]},credentials:{...p,items:[{...item,url:'https://user@bavarodigital.net/x'}]},missing:null,oldContent:{...p,items:[{...item,published:'2026-12-14T00:00:00Z'}]}}))await test('fallback '+name,()=>assert.equal(JSON.stringify(merge(b,bad,now)),JSON.stringify(b)));
await test('partial sources',()=>assert.equal(merge(b,{...p,source_status:'partial',sources:[{source:'El Día',ok:true},{source:'Bávaro Digital',ok:false}]},now).items.length,1));
await test('one source delayed does not report both current',()=>{const r=merge(b,{...p,items:[p.items[0],{...item,published:new Date(now-24*3600000).toISOString()}]},now);assert.equal(r.worker_pilot.sources,1);assert.equal(r.items.length,2)});
const dedupe=vm.runInNewContext(src+'\ndedupeNewsAliases',{URL,Date,Map,Set,Object,Number,Array,Math,JSON});
await test('WordPress alias duplicate keeps pretty link and existing translation',()=>{
 const a={...old,url:'https://eldia.com.do/?p=1993979'},b={...old,url:'https://eldia.com.do/pretty/',translations:{en:'English'}};
 for(const pairs of [[a,b],[b,a]]){const r=dedupe(pairs);assert.equal(r.length,1);assert.equal(r[0].url,b.url);assert.equal(r[0].translations.de,'Alt');assert.equal(r[0].translations.en,'English')}
 assert.equal(dedupe([a,{...b,published:'2026-12-15T00:01:00Z'}]).length,2);
});
await test('pilot without static',()=>assert.equal(merge(null,p,now).items.length,2));
let saved=null,calls=0;const cache={match:async()=>saved?.clone()||null,put:async(k,v)=>{saved=v.clone()}},req=new Request('https://islaviva-rd.pages.dev/api/news-pilot?x=1'),fetcher=async(url,opt)=>{calls++;assert.ok(url.endsWith('/news-pilot'));assert.equal(opt.redirect,'manual');return Response.json(p)};
await test('proxy success',async()=>{const r=await proxy(req,cache,fetcher);assert.equal(r.status,200);assert.equal((await r.json()).pilot,true)});
await test('proxy cache hit',async()=>{await proxy(req,cache,fetcher);assert.equal(calls,1)});
saved=null;await test('proxy redirect rejection',async()=>assert.equal((await proxy(req,cache,async()=>new Response('redirect',{status:302}))).status,503));
await test('proxy invalid schema',async()=>assert.equal((await proxy(req,cache,async()=>Response.json({items:[]}))).status,503));
await test('proxy network failure',async()=>assert.equal((await proxy(req,cache,async()=>{throw Error('network')})).status,503));
await test('stale not cached',async()=>{const r=await proxy(req,cache,async()=>Response.json({...p,stale:true}));assert.equal(r.headers.get('Cache-Control'),'no-store');assert.equal(saved,null)});
console.log(count+' tests passed');

