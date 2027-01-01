const vm=require('node:vm'),assert=require('node:assert/strict'),fs=require('node:fs');const source=fs.readFileSync(__dirname+'/../assets/holiday-greeting.js','utf8');
function test(opts={}){
 const children=[],head=[],timers=[],storage=opts.storage||new Map();
 function element(tag){return {tag,children:[],className:'',style:{setProperty(){}},attrs:{},appendChild(el){el.parentNode=this;this.children.push(el)},removeChild(el){this.children.splice(this.children.indexOf(el),1);el.parentNode=null},setAttribute(n,v){this.attrs[n]=v}}}
 const body=element('body'),h=element('head'),events={};let date=opts.date||'2027-01-01T04:00:00Z';class D extends Date {constructor(...a){super(...(a.length?a:[date]))}static now(){return +new Date(date)}}
 const store={getItem:k=>storage.get(k)||null,setItem:(k,v)=>storage.set(k,v)};
 const doc={hidden:false,body,head:h,documentElement:{lang:opts.lang||'es'},readyState:'complete',createElement:element,addEventListener:(n,v)=>events[n]=v,removeEventListener:n=>delete events[n]};
 const win={localStorage:store,sessionStorage:store,matchMedia:()=>({matches:!!opts.reduced})};
 if(opts.blocked){Object.defineProperty(win,'localStorage',{get(){throw Error()}});Object.defineProperty(win,'sessionStorage',{get(){throw Error()}})}
 vm.runInNewContext(source,{window:win,document:doc,location:{hostname:opts.host||'by-maria-beauty-store.pages.dev'},Date:D,Intl,setTimeout:(fn,ms)=>timers.push({fn,ms})});
 return {body,h,timers,storage};
}
let t=test();assert.equal(t.body.children.length,1);assert.equal(t.body.children[0].children.length,13);assert.ok(t.body.children[0].className.includes('maria'));assert.equal(t.timers[0].ms,3000);assert.ok(t.body.children[0].children[0].textContent.includes('2027'));t.timers[0].fn();assert.equal(t.body.children.length,0);assert.equal(t.h.children.length,0);assert.equal(test({storage:t.storage}).body.children.length,0);
t=test({reduced:true,lang:'ht',host:'islaviva-rd.pages.dev'});assert.equal(t.body.children[0].children.length,1);assert.ok(t.body.children[0].children[0].textContent.startsWith('Bòn ane'));assert.ok(!t.body.children[0].className.includes('maria'));
assert.equal(test({blocked:true}).body.children.length,0);assert.equal(test({date:'2027-01-05T05:00:00Z'}).body.children.length,0);assert.equal(test({date:'2027-01-06T05:00:00Z'}).body.children[0].children[0].textContent,'¡Feliz Día de Reyes!');
console.log('DOM simulation: date, themes, three-second removal, same-day suppression, reduced motion and blocked-storage fallback passed');
