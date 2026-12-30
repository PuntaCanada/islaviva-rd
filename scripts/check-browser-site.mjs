// Real-browser regression test of the deployed multilingual portal.
// Requires Playwright Chromium, installed in the dedicated GitHub workflow.
import {chromium} from 'playwright';
import {trackingFreeContext} from './test-analytics-isolation.mjs';
const BASE='https://islaviva-rd.pages.dev';
const languages=['es','de','en','fr','ht'];
const home=lang=>BASE+'/'+(lang==='es'?'':lang+'/');
const WEATHER_WORKER='https://islaviva-rd-updater.marc-rosemann1.workers.dev/weather';
const WEATHER_STATIC=BASE+'/data/weather.json';
async function stubWeather(context,{staleHiguey=false}={}){
 const now=Date.now();
 const record=(temperature_c,offset=0)=>({temperature_c,updated:new Date(now-offset).toISOString(),
  forecast_for:new Date(now).toISOString(),symbol:'clearsky_day'});
 const stale=7*3600000;
 const served=new Set();
 const fixtures=[
  [WEATHER_WORKER,{cities:{'Higüey':staleHiguey?record(31,stale):record(25),'Punta Cana':record(25)}}],
  [WEATHER_STATIC,{cities:{'Higüey':record(32,stale)}}]
 ];
 for(const [url,json] of fixtures){
  await context.route(url,async route=>{
   served.add(url);
   await route.fulfill({json,headers:{'access-control-allow-origin':'*'}});
  });
 }
 return served;
}
const isFixtureReading=()=>/^(25 °C|77 °F)$/.test(document.querySelector('#weather-temp')?.textContent?.trim()||'');
let failures=0;
const browser=await chromium.launch({headless:true});
async function verify(lang){
 const context=await trackingFreeContext(browser,{locale:lang==='ht'?'fr-FR':lang==='es'?'es-DO':lang==='en'?'en-US':lang==='de'?'de-DE':'fr-FR'});
 const servedWeather=await stubWeather(context);
 const page=await context.newPage();
 page.setDefaultTimeout(8000);
 const errors=[];
 const newsRequests={};
 const newsPath=url=>{const u=new URL(url);return u.origin===BASE&&['/data/news.json','/api/news-pilot','/api/news-rotation'].includes(u.pathname)?u.pathname:null;};
 page.on('response',r=>{const path=newsPath(r.url());if(path)newsRequests[path]={status:r.status()};});
 page.on('requestfailed',r=>{const path=newsPath(r.url());if(path)newsRequests[path]={error:r.failure()?.errorText||'request failed'};});
 let stage='loading';
 page.on('pageerror',e=>errors.push(e.message));
 try{
  stage="loading homepage";
  const response=await page.goto(home(lang),{waitUntil:'domcontentloaded',timeout:35000});
  if(await page.locator('#city-welcome').count())throw Error('Unexpected blocking city welcome modal');
  // Direct flag buttons plus three languages in the secondary picker.
  if((await page.locator('[data-set-language="es"]').count())!==1||(await page.locator('[data-set-language="en"]').count())!==1)throw Error('Missing visible Spanish/English flag shortcuts');
  if((await page.locator('#language .language-more-list [data-set-language]').count())!==3)throw Error('Additional language menu must contain exactly three languages');
  for(const language of ['de','fr','ht'])if((await page.locator('#language [data-set-language="'+language+'"] img[src="/assets/flags/'+language+'.svg"]').count())!==1)throw Error('Missing menu flag '+language);
  await page.waitForFunction(()=>[...document.querySelectorAll('.language-flag')].every(img=>img.complete&&img.naturalWidth>0),null,{timeout:12000});
  const quick=page.locator('#city-quick-select');
  await quick.waitFor({timeout:10000});
  await quick.click();
  await page.locator('#city-chooser:not([hidden])').waitFor({timeout:8000});
  if((await page.locator('#city-chooser-grid [data-choose-city]').count())!==7)throw Error('City dialog must show seven supported cities');
  if((await page.evaluate(()=>localStorage.getItem('islaviva-city')))!==null)throw Error('Opening city dialog must not store a city');
  await page.locator('#city-chooser-grid [data-choose-city="Higüey"]').click();
  await page.locator('#city-chooser').waitFor({state:'hidden'});
  if((await page.evaluate(()=>localStorage.getItem('islaviva-city')))!=='Higüey')throw Error('Chosen city must be saved');
  await page.locator('#weather-city-change').click();
  await page.locator('#city-chooser:not([hidden])').waitFor();
  await page.locator('#city-chooser-grid [data-choose-city="Punta Cana"]').click();
  await page.waitForFunction(()=>document.querySelector('#city-status')?.textContent==='Punta Cana',null,{timeout:8000});
  await page.locator('#weather-city-change').click();
  await page.locator('#city-chooser-grid [data-choose-city="Higüey"]').click();
  if(response?.status()!==200)throw Error('Homepage returned HTTP '+response?.status());
  stage="waiting for weather";
  await page.waitForFunction(isFixtureReading,null,{timeout:8000});
  if(servedWeather.size!==2)throw Error('Both controlled forecast sources must be requested');
  const temp=await page.locator('#weather-temp').innerText();
  const renderedLang=await page.locator('html').getAttribute('lang');
  if(renderedLang!==lang)throw Error('Wrong rendered language '+renderedLang);
  stage='waiting for news';
  await page.waitForFunction(()=>document.querySelectorAll('#news-grid .story').length>0,null,{timeout:10000}).catch(()=>{throw Error('News cards missing (neither preview nor live entries)');});
  await page.locator('#news-personalize-button').click();
  const gamingInterest=page.locator('#news-preferences-choices [data-interest="gaming"]');
  if((await gamingInterest.count())!==1)throw Error('Gaming & Tech news interest missing');
  if(!(await gamingInterest.isChecked()))throw Error('Gaming & Tech should be enabled by default');
  for(const topic of ['health','science','education','safety','traffic']){
   const checkbox=page.locator('#news-preferences-choices [data-interest="'+topic+'"]');
   if((await checkbox.count())!==1)throw Error('Missing new news interest '+topic);
   if(!(await checkbox.isChecked()))throw Error('New interest '+topic+' should be enabled by default');
  }
  // User-selected preferences must be saved and respected.
  const healthCheckbox=page.locator('#news-preferences-choices [data-interest="health"]');
  await healthCheckbox.uncheck();
  const stored=await page.evaluate(()=>JSON.parse(localStorage.getItem('islaviva-news-interests-v3')||'null'));
  if(!Array.isArray(stored)||stored.includes('health')||!stored.includes('science'))throw Error('New interests are not saved correctly');
  await healthCheckbox.check();

  await page.locator('#news-personalize-button').click();
  const gta=page.locator('#news-grid .story').filter({hasText:'GTA VI'});
  if(await gta.count()){
   const actual=await gta.first().innerText();
   const expected={es:'Gaming y tecnología',de:'Gaming & Technik',en:'Gaming & Tech',fr:'Jeux vidéo & tech',ht:'Jwèt videyo & teknoloji'}[lang];
   if(!actual.includes(expected))throw Error('GTA VI should appear under '+expected);
  }

  if((await page.locator('#compras .iv-brand').count())!==3)throw Error('Expected exactly three merchant cards');
  // Local links must reflect the selected municipality, with no invented live status.
  await page.waitForFunction(()=>document.querySelectorAll('#regional-sources-grid .regional-source-card').length>=3);
  if(!(await page.locator('#regional-sources-grid').innerHTML()).includes('ayuntamientohiguey.gob.do'))throw Error('Missing Higüey municipal sources');
  if((await page.locator('#regional-sources-grid .regional-source-card').count())!==5)throw Error('Higüey should display two local and three national sources');
  stage="selecting Punta Cana";
  await page.locator('#city').selectOption('Punta Cana');
  await page.waitForFunction(()=>document.querySelector('#city-status')?.textContent==='Punta Cana');
  await page.waitForFunction(()=>document.querySelector('#regional-sources-grid')?.textContent?.includes('') && [...document.querySelectorAll('#regional-sources-grid a')].some(a=>a.href.includes('avpc.gob.do')));
  if((await page.locator('#regional-sources-grid .regional-source-card').count())!==5)throw Error('Punta Cana should display two local and three national sources');
  if((await page.locator('#regional-sources-grid a[href*="ayuntamientohiguey.gob.do"]').count())!==0)throw Error('Higüey-only authority shown for Punta Cana');
  stage="selecting Santiago";
  await page.locator('#city').selectOption('Santiago');
  await page.waitForFunction(()=>document.querySelector('#city-status')?.textContent==='Santiago');
  if((await page.locator('#regional-sources-grid .regional-source-card').count())!==3)throw Error('Other cities should only display national authority links');
  await page.locator('#city').selectOption('Punta Cana');
  await page.waitForFunction(()=>document.querySelector('#weather-temp')?.textContent?.includes('°'));
  if(!(await page.locator('#shopping-guide-link').getAttribute('href'))?.includes((lang==='es'?'/':'/'+lang+'/')+'ofertas-supermercados-rd.html'))throw Error('Wrong localized shopping link');
  stage="mobile reader and quick navigation";
  const originalViewport=page.viewportSize();
  await page.setViewportSize({width:390,height:844});
  const nav=page.locator('.iv-mobile-nav');await nav.waitFor({state:'visible'});
  await page.locator('#iv-mobile-more summary').click();
  await page.locator('#iv-mobile-more[open] .iv-mobile-menu a[href="#iv-reading"]').click();
  if(await page.locator('#iv-mobile-more').getAttribute('open')!==null)throw Error('Quick menu did not close');
  const before=await page.locator('#news-grid .compact-story h3').first().evaluate(e=>parseFloat(getComputedStyle(e).fontSize));
  await page.locator('button[data-reading="large"]').click();
  const middle=await page.locator('#news-grid .compact-story h3').first().evaluate(e=>parseFloat(getComputedStyle(e).fontSize));
  if(!(middle>before))throw Error('Large reader setting did not enlarge news');
  await page.locator('button[data-reading="xlarge"]').click();
  const after=await page.locator('#news-grid .compact-story h3').first().evaluate(e=>parseFloat(getComputedStyle(e).fontSize));
  if(!(after>middle))throw Error('Reader setting did not enlarge news');
  if(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth+3))throw Error('Horizontal mobile overflow');
  await page.locator('button[data-reading="normal"]').click();
  if(originalViewport)await page.setViewportSize(originalViewport);
  if(errors.length)throw Error('Uncaught browser errors: '+errors.slice(0,3).join('; '));
  console.log('OK',lang,'weather',temp,'news, merchant cards, city choice, guide link');
  if(lang==='es'){
   // The language switch intentionally preserves the active section and query.
   const initialURL=new URL(page.url());
   if(initialURL.hash!=='#iv-reading')throw Error('Quick navigation did not preserve the reading anchor');
   const suffix=initialURL.search+initialURL.hash;
   async function ready(expected){
    await page.waitForURL(home(expected)+suffix,{waitUntil:'domcontentloaded',timeout:15000});
    if((await page.locator('html').getAttribute('lang'))!==expected)throw Error('Wrong language after switch to '+expected);
    await page.locator('#city-quick-select').waitFor({state:'visible'});
    await page.waitForFunction(()=>document.querySelector('#city-status')?.textContent==='Punta Cana');
    await page.waitForFunction(isFixtureReading);
    await page.waitForFunction(()=>document.querySelectorAll('#news-grid .story').length>0);
    await page.waitForFunction(()=>[...document.querySelectorAll('.language-flag')].every(img=>img.complete&&img.naturalWidth>0),null,{timeout:12000});
   }
   stage='switching Spanish to English';
   await page.locator('[data-set-language="en"]').click();
   await ready('en');
   stage='switching English to Spanish';
   await page.locator('[data-set-language="es"]').click();
   await ready('es');
   stage='switching Spanish to German';
   await page.locator('#language summary').click();
   await page.locator('#language [data-set-language="de"]').click();
   await ready('de');
   if(errors.length)throw Error('Uncaught browser errors: '+errors.slice(0,3).join('; '));
   console.log('OK language navigation es → en → es → de, anchor, city, weather and news retained');
  }
 }catch(e){
  failures++;
  const snapshot=await page.evaluate(()=>({
    url:location.href,
    ready:document.readyState,
    path:location.pathname,
    city:document.querySelector('#city-status')?.textContent,
    temperature:document.querySelector('#weather-temp')?.textContent,
    regionalCards:document.querySelectorAll('#regional-sources-grid .regional-source-card').length,
    newsCards:document.querySelectorAll('#news-grid .story').length,
    newsEmpty:document.querySelectorAll('#news-grid .news-empty').length
  })).catch(()=>({}));
  console.error('FAIL',lang,'stage='+stage,e.message,'state='+JSON.stringify(snapshot),'newsRequests='+JSON.stringify(newsRequests),'browserErrors='+errors.join('; '));
 }
 finally{await context.close()}
}
for(const lang of languages)await verify(lang);
{
 const context=await trackingFreeContext(browser,{locale:'es-DO'});
 await context.addInitScript(()=>localStorage.setItem('islaviva-city','Punta Cana'));
 const servedWeather=await stubWeather(context,{staleHiguey:true});
 const page=await context.newPage();
 page.setDefaultTimeout(8000);
 try{
  await page.goto(home('es'),{waitUntil:'domcontentloaded',timeout:35000});
  await page.waitForFunction(isFixtureReading);
  // A fresh Punta Cana reading proves both responses finished processing.
  if(servedWeather.size!==2)throw Error('Both controlled forecast sources must be requested');
  await page.locator('#city').selectOption('Higüey');
  const temp=await page.locator('#weather-temp').innerText();
  if(temp!=='--°')throw Error('Stale Higüey forecast should be hidden, got '+temp);
  console.log('OK stale Higüey forecasts are hidden after both sources load');
 }catch(e){failures++;console.error('FAIL stale weather: '+e.message)}
 finally{await context.close()}
}

async function checkHomeLanguage(locale, choice, expected){
 const context=await trackingFreeContext(browser,{locale});
 if(choice){
  await context.addInitScript(value=>localStorage.setItem('islaviva-language-choice',value),choice);
 }
 const page=await context.newPage();
 page.setDefaultTimeout(8000);
 try{
  const navigated=await page.goto(BASE+'/',{waitUntil:'domcontentloaded',timeout:35000});
  await page.waitForURL(home('es'),{timeout:15000});
  if((await page.locator('html').getAttribute('lang'))!=='es')throw Error('Root Spanish canonical changed');
  if(expected!=='es'){const preferred=page.locator('[data-set-language="'+expected+'"]'); await preferred.waitFor({state:'attached'}); if(!(await preferred.getAttribute('class')||'').includes('language-suggested'))throw Error('Missing language suggestion'); if(!(await preferred.getAttribute('href')))throw Error('Missing crawlable language URL'); if(['de','fr','ht'].includes(expected))await page.locator('#language summary').click(); await preferred.click(); await page.waitForURL(home(expected));}
  console.log('OK root browser locale='+locale+', chosen='+(choice||'none')+' => '+expected);
 }catch(e){failures++;console.error('FAIL root locale '+locale+' preference '+(choice||'none')+': '+e.message)}
 finally{await context.close()}
}
await checkHomeLanguage('de-DE',null,'de');
await checkHomeLanguage('en-US',null,'en');
await checkHomeLanguage('fr-FR',null,'fr');
await checkHomeLanguage('es-DO',null,'es');
await checkHomeLanguage('it-IT',null,'es');
await checkHomeLanguage('de-DE','fr','fr');
await checkHomeLanguage('en-US','es','es');
// Explicit locale links must override browser language and saved choices.
{
 const context=await trackingFreeContext(browser,{locale:'de-DE'});
 await context.addInitScript(()=>localStorage.setItem('islaviva-language-choice','en'));
 const page=await context.newPage();
 page.setDefaultTimeout(8000);
 try{
  await page.goto(BASE+'/fr/',{waitUntil:'domcontentloaded',timeout:35000});
  if(new URL(page.url()).pathname!=='/fr/'||(await page.locator('html').getAttribute('lang'))!=='fr')throw Error('Direct French link was overridden');
  console.log('OK direct /fr/ link retains French despite saved English and German browser');
 }catch(e){failures++;console.error('FAIL direct locale: '+e.message)}
 finally{await context.close()}
}
// Compact mobile navigation must keep flags, language menu and city changer usable.
for(const width of [375,320]){
 const context=await trackingFreeContext(browser,{locale:'es-DO',viewport:{width,height:740},isMobile:true,hasTouch:true});
 const page=await context.newPage();
 try{
  await page.goto(BASE+'/',{waitUntil:'domcontentloaded',timeout:35000});
  const ids=['[data-set-language="es"]','[data-set-language="en"]','#language summary','#city-quick-select'];
  for(const selector of ids){
   const rect=await page.locator(selector).boundingBox();
   if(!rect||rect.x<0||rect.x+rect.width>width+3)throw Error(selector+' is outside '+width+'px viewport: '+JSON.stringify(rect));
  }
  await page.locator('#city-quick-select').click();
  await page.locator('#city-chooser:not([hidden])').waitFor({timeout:8000});
  await page.locator('#city-chooser-grid [data-choose-city="Punta Cana"]').click();
  await page.waitForFunction(()=>document.querySelector('#city-status')?.textContent==='Punta Cana',null,{timeout:8000});
  console.log('OK mobile '+width+'px: visible flags, language menu, city choice');
 }catch(e){failures++;console.error('FAIL mobile '+width+'px:',e.message)}
 finally{await context.close()}
}
await browser.close();
console.log('Browser regression failures: '+failures+' (five homepage checks, stale weather, and eight language routing checks)');
if(failures)process.exitCode=1;
