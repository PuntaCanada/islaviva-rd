import {readFileSync} from 'node:fs';
import {strict as assert} from 'node:assert';
import vm from 'node:vm';
const js=readFileSync('assets/home-app.js','utf8');
const code=js.slice(js.indexOf('function renderFuelPrices(){'),js.indexOf('async function loadFuelPrices(){'));
const labels={es:'Tráfico en directo',de:'Live-Verkehr',en:'Live traffic',fr:'Trafic en direct',ht:'Trafik an dirèk'};
for(const [lang,label] of Object.entries(labels)){
 const html=readFileSync(lang==='es'?'index.html':lang+'/index.html','utf8');
 const pos=id=>html.indexOf('id="'+id+'"');
 assert.ok(pos('actualidad')<pos('verkehr')&&pos('verkehr')<pos('alltag'));
 assert.ok(pos('traffic-quick-link')<pos('actualidad')&&pos('fuel-quick-link')<pos('actualidad'));
 assert.ok(html.includes('data-t="trafficlink">'+label));
 assert.match(html,/id="traffic-quick-link" href="#verkehr"/);
 assert.match(html,/id="fuel-quick-link" href="#kraftstoff"/);
 assert.equal((html.match(/id="kraftstoff"/g)||[]).length,1);
 const elements=new Map();
 const document={getElementById(id){if(!elements.has(id))elements.set(id,{_html:'',hidden:true,get textContent(){return this._html.replace(/<[^>]*>/g,' ')},set textContent(v){this._html=v},get innerHTML(){return this._html},set innerHTML(v){this._html=v}});return elements.get(id)}};
 const t={regular:'Regular',premium:'Premium',gallon:'per gallon',valid:'Valid',outdated:'Outdated',loading:'Loading'};
 const context=vm.createContext({document,lang,tfTranslations:{[lang]:t},fuelPricesData:{valid_from:'2000-01-01',valid_until:'2099-12-31',regular:317.5,premium:362.1},fuelPricesFailed:false,fuelUsdDopRate:null,esc:String});
 vm.runInContext(code+'\nrenderFuelPrices()',context);
 const el=document.getElementById('fuel-quick-value');
 assert.equal(el.hidden,false);
 assert.ok(el.innerHTML.includes('<strong>RD$ '+(317.5).toLocaleString(lang,{minimumFractionDigits:2,maximumFractionDigits:2})+'</strong>'));
 assert.ok(el.innerHTML.includes('quick-regular')&&el.innerHTML.includes('quick-premium'));
 assert.ok(el.textContent.includes('Premium')&&el.textContent.includes('per gallon'));
 context.fuelPricesData.valid_until='2000-01-02';
 vm.runInContext('renderFuelPrices()',context);
 assert.equal(el.hidden,true);assert.equal(el.textContent,'');
 context.fuelPricesData=null;
 vm.runInContext('renderFuelPrices()',context);
 assert.equal(el.hidden,true);
 console.log('PASS '+lang+' — news first, quick links, localized price, expired/missing price hidden');
}

const health=js.slice(js.indexOf('function getPilotHealth('),js.indexOf('const sourceHosts='));
for(const lang of Object.keys(labels)){
 const node={dataset:{},textContent:''};
 const document={getElementById(id){return id==='news-feed-health'||id==='news-controls'?node:null}};
 const now=Date.now(),date=new Date(now-300000).toISOString();
 const meta={updated:date,source_status:'ok',source_diagnostics:{feeds_configured:18,feeds_successful:18,feeds_with_fresh_headlines:7}};
 const context=vm.createContext({document,lang,newsFeedMetadata:meta});
 vm.runInContext(health+'\nrenderNewsFeedHealth()',context);
 assert.equal(node.dataset.status,'complete');assert.ok(node.textContent.includes('(RD)'));assert.ok(!/GitHub|Cloudflare|RSS|18\/18/.test(node.textContent));
 meta.updated='2000-01-01';vm.runInContext('renderNewsFeedHealth()',context);
 assert.equal(node.dataset.status,'stale');assert.ok(!node.textContent.includes('(RD)'));
 meta.worker_pilot={updated:date,newest_published:date,sources:2};vm.runInContext('renderNewsFeedHealth()',context);
 assert.equal(node.dataset.status,'complete');assert.ok(node.textContent.includes('(RD)'));
 console.log('PASS '+lang+' — compact visitor status, delayed update, healthy fast import');
}
