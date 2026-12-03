import {test} from 'node:test';
import assert from 'node:assert/strict';
import {combine} from './combined.mjs';
const source = {id:1,name:'Fixture',enabled:true,rights:'approved',technical:'verified',feed:'https://example.com/feed',url:'https://example.com'};
function fixture(registry){
  const calls=[];
  const weather={scheduled:async()=>calls.push('weather'),fetch:async()=>new Response('weather')};
  const radar=ss=>({scheduled:async()=>calls.push(ss.map(s=>s.id)),fetch:async()=>Response.json({lastSuccess:new Date().toISOString(),items:[{source:'Fixture',published:new Date().toISOString()},{source:'Unapproved',published:new Date().toISOString()},{source:'Fixture',published:'2000-01-01'}]})});
  return {calls,worker:combine(weather,radar,registry)};
}
test('no permission: no radar work, weather preserved',async()=>{const {worker,calls}=fixture([{...source,rights:'pending'}]);await worker.scheduled({scheduledTime:0},{},{});assert.deepEqual(calls,['weather']);assert.equal((await (await worker.fetch(new Request('https://example.com/api/live-radar'),{})).json()).status,'disabled');});
test('one eligible source per tick, all sources reached',async()=>{const {worker,calls}=fixture([source,{...source,id:2},{...source,id:3}]);for(let i=0;i<3;i++)await worker.scheduled({scheduledTime:i*300000},{},{});assert.deepEqual(calls,['weather',[1],'weather',[2],'weather',[3]]);});
test('weather path unchanged',async()=>{const {worker}=fixture([]);assert.equal(await (await worker.fetch(new Request('https://example.com/weather'),{})).text(),'weather');});
test('read only and filter expired and unapproved articles',async()=>{const {worker}=fixture([source]);const url='https://example.com/api/live-radar';assert.equal((await worker.fetch(new Request(url,{method:'POST'}),{})).status,405);const result=await worker.fetch(new Request(url),{});assert.equal(result.headers.get('Access-Control-Allow-Origin'),'https://islaviva-rd.pages.dev');assert.equal((await result.json()).items.length,1);});
