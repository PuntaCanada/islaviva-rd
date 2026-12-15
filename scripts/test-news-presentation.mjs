import {readFileSync} from 'node:fs';
import vm from 'node:vm';
import assert from 'node:assert/strict';
const js=readFileSync('assets/home-app.js','utf8');new vm.Script(js);
const context=vm.createContext({Date,Number,Math});
for(const [name,next] of [['getPilotHealth','getHeadlineAge'],['getHeadlineAge','renderNewsFeedHealth'],['rankNewsByDate','renderNewsPortal']]){const a=js.indexOf('function '+name+'('),b=js.indexOf('function '+next+'(',a);vm.runInContext(js.slice(a,b),context)}
const {getPilotHealth,getHeadlineAge,rankNewsByDate}=context;
const now=Date.parse('2026-12-15T00:10:00Z'),at=h=>new Date(now-h*3600000).toISOString();
const old={published:at(28),regions:['Higüey']},latest={published:at(.25),regions:[]};
assert.equal(rankNewsByDate([old,latest])[0],latest);assert.equal(rankNewsByDate([old,latest],1).length,1);assert.equal(rankNewsByDate([{published:'bad'},latest]).length,1);
const p={worker_pilot:{updated:at(.1),newest_published:at(.3),sources:2}};
assert.equal(getPilotHealth(p,now),'complete');assert.equal(getPilotHealth({worker_pilot:{...p.worker_pilot,sources:1}},now),'partial');assert.equal(getPilotHealth({},now),'unknown');assert.equal(getPilotHealth({worker_pilot:{...p.worker_pilot,updated:at(2)}},now),'stale');assert.equal(getPilotHealth({worker_pilot:{...p.worker_pilot,newest_published:at(7)}},now),'stale');
assert.equal(getHeadlineAge(at(.5),now).value,30);assert.equal(getHeadlineAge(at(1),now).unit,'hour');
console.log('PASS: chronological news, separate pilot health, relative age');
