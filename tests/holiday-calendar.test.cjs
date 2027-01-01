const assert=require('node:assert/strict');
const h=require('../assets/holiday-greeting.js'),ref={"2027": "2027-03-28", "2028": "2028-04-16", "2029": "2029-04-01", "2030": "2030-04-21", "2031": "2031-04-13", "2032": "2032-03-28", "2033": "2033-04-17", "2034": "2034-04-09", "2035": "2035-03-25", "2036": "2036-04-13", "2037": "2037-04-05", "2038": "2038-04-25", "2039": "2039-04-10", "2040": "2040-04-01", "2041": "2041-04-21", "2042": "2042-04-06", "2043": "2043-03-29", "2044": "2044-04-17", "2045": "2045-04-09", "2046": "2046-03-25", "2047": "2047-04-14", "2048": "2048-04-05", "2049": "2049-04-18", "2050": "2050-04-10"};
const fixed=[[1,1,'newyear'],[1,2,'newyear'],[1,3,'newyear'],[1,6,'kings'],[1,21,'altagracia'],[1,26,'duarte'],[2,14,'valentine'],[2,27,'independence'],[5,1,'labor'],[8,16,'restoration'],[9,24,'mercedes'],[11,6,'constitution'],[12,24,'christmas'],[12,25,'christmas'],[12,26,'christmas'],[12,31,'nye']];
let days=0;
for(let y=2027;y<=2050;y++){
 const e=Date.parse(ref[y]+'T00:00:00Z');assert.equal(h.easter(y),e);
 const expected=new Map();const put=(m,d,id)=>expected.set(Date.UTC(y,m-1,d),id);
 for(const [m,d,id] of fixed)put(m,d,id);
 for(let m of [5,7]){
  let s=0;for(let n=1;n<=31;n++)if(new Date(Date.UTC(y,m-1,n)).getUTCDay()===0)s=n;
  assert.equal(h.lastSunday(y,m),s);put(m,s,m===5?'mother':'father');
 }
 for(let d=-7;d<=0;d++)expected.set(e+d*86400000,'easter');
 expected.set(e+60*86400000,'corpus');
 assert.equal(new Set(expected.values()).size,16);
 for(let t=Date.UTC(y,0,1);t<Date.UTC(y+1,0,1);t+=86400000){
   const date=new Date(t),d={y,m:date.getUTCMonth()+1,d:date.getUTCDate()};
   const id=h.eventFor(d);assert.equal(id,expected.get(t)||null);
   for(const hour of [3,4,12,23]) {
     const dt=new Date(t+hour*3600000);
     assert.deepEqual(h.civilDate(dt),h.civilDate(dt,true));
   }
   if(id)for(const lang of ['es','en','de','fr','ht'])assert.ok(h.greeting(d,lang,id));
   days++;
 }
}
assert.deepEqual(h.civilDate(new Date('2027-01-01T03:59:59Z')),{y:2026,m:12,d:31});
assert.deepEqual(h.civilDate(new Date('2027-01-01T04:00:00Z')),{y:2027,m:1,d:1});
assert.ok(h.greeting({y:2050,m:1,d:1},'es','newyear').includes('2050'));
console.log(days+' calendar days, 16 occasions/year, 5 languages, '+(days*4)+' Santo Domingo timezone checks passed');
