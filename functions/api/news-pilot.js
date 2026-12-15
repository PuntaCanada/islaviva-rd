async function getPilotResponse(request,cache,fetcher=fetch){
 const url=new URL(request.url);url.search='';url.hash='';
 const cacheKey=new Request(url.href);
 const cached=await cache.match(cacheKey).catch(()=>null);
 if(cached)return cached;
 try{
  const upstream=await fetcher('https://islaviva-rd-updater.marc-rosemann1.workers.dev/news-pilot',{redirect:'manual',signal:AbortSignal.timeout(6000),headers:{Accept:'application/json'}});
  if(!upstream.ok)throw Error('upstream unavailable');
  const raw=await upstream.text();
  if(raw.length>100000)throw Error('oversize response');
  const p=JSON.parse(raw);
  if(p.pilot!==true||!Array.isArray(p.items)||p.items.length>40||!Array.isArray(p.sources)||p.sources.length>2)throw Error('invalid pilot response');
  const healthy=p.stale===false&&['ok','partial'].includes(p.source_status);
  const response=new Response(raw,{headers:{'Content-Type':'application/json; charset=utf-8','Cache-Control':healthy?'public, max-age=60':'no-store','X-Content-Type-Options':'nosniff'}});
  if(healthy)await cache.put(cacheKey,response.clone()).catch(()=>{});
  return response;
 }catch{return new Response('{"error":"news pilot unavailable"}',{status:503,headers:{'Content-Type':'application/json','Cache-Control':'no-store'}})}
}
export async function onRequestGet({request}){return getPilotResponse(request,caches.default)}
