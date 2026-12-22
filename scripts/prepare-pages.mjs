// Build Cloudflare Pages assets without one file per historical article.
// Source checkout is read-only; only the new dist directory is written.
import fs from 'node:fs';
import path from 'node:path';
const root = path.resolve(process.argv[2] || '.');
const out = path.join(root, 'dist');
if (fs.existsSync(out)) throw new Error('dist already exists; use a clean checkout');
const article = /^(?:(de|en|fr|ht)\/)?noticias\/([a-f0-9]{32})\.html$/;
const skip = new Set(['.git','.github','.codex','node_modules','dist','functions','scripts']);
const shards = new Map();
let pages = 0, assets = 0;
function walk(dir, prefix='') {
 for (const entry of fs.readdirSync(dir,{withFileTypes:true})) {
  const rel=prefix+entry.name;
  if (!prefix && skip.has(entry.name)) continue;
  const source=path.join(dir,entry.name);
  if (entry.isDirectory()) {walk(source,rel+'/');continue;}
  if (!entry.isFile()) throw new Error('Unexpected non-file: '+rel);
  const match=rel.match(article);
  if (match) {
   const [,language='es',id]=match;
   const key=language+'/'+id.slice(0,2);
   if (!shards.has(key)) shards.set(key,Object.create(null));
   shards.get(key)[id]=fs.readFileSync(source,'utf8');pages++;continue;
  }
  if (rel.startsWith('data/news-archive/')) throw new Error('Reserved archive path: '+rel);
  if (fs.statSync(source).size>25*1024*1024) throw new Error('Oversize asset: '+rel);
  const dest=path.join(out,rel);fs.mkdirSync(path.dirname(dest),{recursive:true});fs.copyFileSync(source,dest);assets++;
 }
}
walk(root);
if (!pages) throw new Error('No generated article pages found');
for(const [key,items] of shards){
 const dest=path.join(out,'data/news-archive',key+'.json');
 const body=JSON.stringify(items);
 if(Buffer.byteLength(body)>20*1024*1024) throw new Error('Oversize news archive shard: '+key);
 fs.mkdirSync(path.dirname(dest),{recursive:true});fs.writeFileSync(dest,body);assets++;
}
if(assets>=19500)throw new Error('Asset count near Pages free limit: '+assets);
console.log(`Packed ${pages} news pages into ${shards.size} shards; total ${assets} deployment files.`);
