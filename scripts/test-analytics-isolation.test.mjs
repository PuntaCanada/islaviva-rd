import test from 'node:test';
import assert from 'node:assert/strict';
import {isAnalytics,trackingFreeContext} from './test-analytics-isolation.mjs';
test('only analytics endpoints blocked',()=>{
 for(const u of ['https://static.cloudflareinsights.com/beacon.min.js','https://cloudflareinsights.com/cdn-cgi/rum','https://islaviva-rd.pages.dev/cdn-cgi/rum?x=1'])assert.equal(isAnalytics(u),true);
 for(const u of ['https://islaviva-rd.pages.dev/data/weather.json','https://challenges.cloudflare.com/turnstile/v0/api.js','https://static.cloudflareinsights.com.example.org/'])assert.equal(isAnalytics(u),false);
});
test('context registers route before navigation',async()=>{
 let handler;
 const context={route:async(pattern,fn)=>{assert.equal(pattern,'**/*');handler=fn}};
 const browser={newContext:async opts=>{assert.equal(opts.serviceWorkers,'block');return context}};
 assert.equal(await trackingFreeContext(browser,{}),context);
 for(const [url,expected] of [['https://static.cloudflareinsights.com/beacon.min.js','abort'],['https://islaviva-rd.pages.dev/','continue']]){
 let actual;await handler({request:()=>({url:()=>url}),abort:()=>{actual='abort'},continue:()=>{actual='continue'}});assert.equal(actual,expected);
 }
});
