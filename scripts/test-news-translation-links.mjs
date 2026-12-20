import {readFileSync} from 'node:fs';
import vm from 'node:vm';
import assert from 'node:assert/strict';
const js=readFileSync('assets/home-app.js','utf8');
new vm.Script(js);
const context=vm.createContext({URL,sourceHosts:{'almomento.net':'AlMomento','hoy.com.do':'Hoy'}});
vm.runInContext(js.slice(js.indexOf('const newsTranslationLabels='),js.indexOf('function renderNewsPortal(){')),context);
const link='https://almomento.net/noticias/articulo/?a=1&b=dos%20palabras#nota';
for(const lang of ['de','en','fr','ht']){
 const u=new URL(context.translatedNewsUrl(link,lang));
 assert.equal(u.origin,'https://translate.google.com');
 assert.equal(u.pathname,'/translate');
 assert.equal(u.searchParams.get('sl'),'es');
 assert.equal(u.searchParams.get('tl'),lang);
 assert.equal(u.searchParams.get('u'),link);
}
for(const lang of ['es','xx','__proto__'])assert.equal(context.translatedNewsUrl(link,lang),'');
for(const invalid of ['javascript:alert(1)','http://almomento.net/','https://user:pass@almomento.net/','https://almomento.net:444/','https://example.org/','https://almomento.net.evil.example/'])assert.equal(context.translatedNewsUrl(invalid,'de'),'');
assert.ok(js.includes("const readingUrl=translatedUrl||n.url"));
assert.ok(js.includes("esc(readingUrl)"));
assert.ok(js.includes("class=\"news-original-link\" href=\"'+esc(n.url)"));
assert.ok(js.includes("originalLink+islaShareMarkup(title,n.url,lang,esc)"));
console.log('PASS: four translation targets, original Spanish fallback, encoded URLs, unsafe inputs, independent original link and unchanged sharing.');
