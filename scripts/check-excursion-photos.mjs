import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
const photos=JSON.parse(readFileSync('data/excursion-photos.json','utf8')), places=JSON.parse(readFileSync('data/excursions.json','utf8')).places;
for (const [id,p] of Object.entries(photos)) {
  assert.ok(places.some(x=>x.id===id));assert.equal(p.src,'/assets/excursion-photos/'+id+'.webp');assert.ok(existsSync('.'+p.src));
  assert.match(p.source,/^https:\/\/commons\.wikimedia\.org\/wiki\/File:/);
  assert.ok(p.title&&p.author&&p.reviewedOn&&p.modifications);
  assert.match(p.license,/^(CC BY(?:-SA)? [\d.]+|CC0|Public domain)$/);
  if(p.license!=='Public domain')assert.match(p.licenseUrl,/^https:\/\/creativecommons\.org\//);
  const bytes=readFileSync('.'+p.src);assert.equal(bytes.toString('ascii',0,4),'RIFF');assert.equal(bytes.toString('ascii',8,12),'WEBP');assert.ok(bytes.length<200000);
}
console.log('Verified '+Object.keys(photos).length+' licensed local destination photographs');
import vm from 'node:vm';
const js=readFileSync('assets/excursions.js','utf8').split('/* Editorial, same-origin photographs: only licensed, identified destinations. */')[1];
assert.ok(js);
class El {
  constructor(tag){this.tag=tag;this.children=[];this.classList={add:(s)=>{this.className=(this.className||'')+' '+s}};this.events={}}
  append(...x){this.children.push(...x)} prepend(...x){this.children.unshift(...x)}
  after(x){this.next=x} addEventListener(name,fn){this.events[name]=fn} remove(){this.removed=true}
}
for(const lang of ['es','de','en','fr','ht']){
 const title=Object.assign(new El('a'),{textContent:'Isla Saona',href:'/descubre/saona.html'});
 const card=Object.assign(new El('article'),{dataset:{id:'saona'},querySelector:()=>title});
 const noPhoto=Object.assign(new El('article'),{dataset:{id:'el-dorado'},querySelector:()=>title});
 const main={querySelectorAll:()=>[card,noPhoto],querySelector:()=>title};
 const document={documentElement:{lang},querySelector:()=>main,createElement:t=>new El(t)};
 const context={document,location:{pathname:'/descubre/'},fetch:async()=>({ok:true,json:async()=>photos}),console};
 await vm.runInNewContext(js,context);
 const fig=card.children[0];assert.equal(fig.tag,'figure');assert.equal(fig.children[0].href,title.href);
 const img=fig.children[0].children[0];assert.equal(img.src,photos.saona.src);assert.equal(img.alt,title.textContent);assert.equal(img.loading,'eager');
 assert.equal(fig.children[1].children[1].href,photos.saona.source);assert.equal(noPhoto.children.length,0);
 img.events.error();assert.equal(fig.removed,true);
 context.location.pathname='/de/descubre/saona.html';main.querySelectorAll=()=>[];await vm.runInNewContext(js,context);assert.equal(title.next.children[0].src,photos.saona.src);
 context.location.pathname='/de/descubre/saona';title.next=null;await vm.runInNewContext(js,context);assert.equal(title.next.children[0].src,photos.saona.src);
}
console.log('Photo rendering, credits, missing/error fallback and detail link verified in five languages (DOM test doubles)');
