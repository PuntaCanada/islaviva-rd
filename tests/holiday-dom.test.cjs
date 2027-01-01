const vm=require('node:vm'),assert=require('node:assert/strict'),fs=require('node:fs');const source=fs.readFileSync(__dirname+'/../assets/holiday-greeting.js','utf8');
function test(opts={}){
 const timers=[],storage=opts.storage||new Map();
 function element(tag){return {tag,children:[],className:'',style:{},attrs:{},appendChild(el){el.parentNode=this;this.children.push(el)},insertBefore(el,before){el.parentNode=this;this.children.splice(this.children.indexOf(before),0,el)},removeChild(el){this.children.splice(this.children.indexOf(el),1);el.parentNode=null},setAttribute(n,v){this.attrs[n]=v},getAttribute(n){return this.attrs[n]||null},querySelectorAll(sel){return this.children.filter(c=>c.className===sel.slice(1))}}}
 const body=element('body'),h=element('head'),main=element('main'),script=element('script'),events={};body.appendChild(main);main.appendChild(script);script.setAttribute('data-holiday-placement','main');script.setAttribute('data-holiday-site',opts.maria===false?'isla':'maria');
 let date=opts.date||'2027-01-01T04:00:00Z';class D extends Date {constructor(...a){super(...(a.length?a:[date]))}static now(){return +new Date(date)}}
 const store={getItem:k=>storage.get(k)||null,setItem:(k,v)=>storage.set(k,v)};
 const doc={hidden:false,body,head:h,currentScript:opts.fallback?null:script,scripts:[script],documentElement:{lang:opts.lang||'es'},readyState:'loading',createElement:element,addEventListener:(n,v)=>events[n]=v};
 if(opts.late){delete script.attrs['data-holiday-placement'];doc.readyState='complete';}
 const win={localStorage:store,sessionStorage:store,matchMedia:()=>({matches:!!opts.reduced})};
 if(opts.blocked)Object.defineProperty(win,'localStorage',{get(){throw Error()}});
 vm.runInNewContext(source,{window:win,document:doc,location:{hostname:opts.maria===false?'islaviva-rd.pages.dev':'by-maria-beauty-store.pages.dev'},Date:D,Intl,setTimeout:(fn,ms)=>{timers.push({fn,ms});return timers.length},clearTimeout:()=>{}});
 return {body,main,h,timers,storage,card:opts.late?body.children[1]:main.children[0],events,doc};
}
let t=test();assert.equal(t.main.children.length,2);assert.equal(t.card.children.length,12);assert.ok(t.card.className.includes('maria'));assert.equal(t.timers[0].ms,3000);assert.ok(t.card.children[0].textContent.includes('2027'));t.timers[0].fn();assert.equal(t.main.children.length,2);assert.equal(t.card.children.length,4);assert.equal(t.h.children.length,1);assert.equal(test({storage:t.storage}).card.children.length,4);
t=test({reduced:true,lang:'ht',maria:false});assert.equal(t.card.children.length,4);assert.ok(t.card.children[0].textContent.startsWith('Bòn ane'));assert.ok(!t.card.className.includes('maria'));
assert.equal(test({blocked:true}).card.children.length,4);assert.equal(test({date:'2027-01-05T05:00:00Z'}).main.children.length,1);assert.equal(test({date:'2027-01-06T05:00:00Z'}).card.children[0].textContent,'¡Feliz Día de Reyes!');
assert.equal(test({fallback:true}).main.children.length,2);assert.equal(test({late:true}).body.children.length,2);t=test();t.doc.hidden=true;t.events.visibilitychange();assert.equal(t.card.children.length,4);
const calendar=require('../assets/holiday-greeting.js');const seen={};for(let day=1;day<=365;day++){let d=new Date(Date.UTC(2027,0,day));let id=calendar.eventFor({y:d.getUTCFullYear(),m:d.getUTCMonth()+1,d:d.getUTCDate()});if(id&&!seen[id]){let x=test({date:d.toISOString().slice(0,10)+'T12:00:00Z',reduced:true});assert.ok(x.card.className.includes('do-holiday-'+id));seen[id]=x.h.children[0].textContent}}
assert.equal(Object.keys(seen).length,16);assert.equal(new Set(Object.values(seen)).size,16);
console.log('PASS: 16 designs, parser placement, persistent greeting, animation cleanup, same-day suppression, reduced motion, blocked storage, legacy fallback and late placement');
