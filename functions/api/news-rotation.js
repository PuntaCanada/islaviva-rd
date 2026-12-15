async function getRotationResponse(request,cache,fetcher=fetch){
 const url=new URL(request.url);url.search='';url.hash='';
 const cacheKey=new Request(url.href);
 try{
  const cached=await cache.match(cacheKey).catch(()=>null);if(cached)return cached;
  const upstream=await fetcher('https://islaviva-rd-updater.marc-rosemann1.workers.dev/news-rotation',{redirect:'manual',signal:AbortSignal.timeout(6000),headers:{Accept:'application/json'}});
  if(!upstream.ok||!upstream.body)throw Error('upstream unavailable');
  const reader=upstream.body.getReader(),decoder=new TextDecoder();let size=0,raw='';
  try{for(;;){const {done,value}=await reader.read();if(done)break;size+=value.byteLength;if(size>200000)throw Error('oversize response');raw+=decoder.decode(value,{stream:true})}raw+=decoder.decode()}finally{await reader.cancel().catch(()=>{})}
  const p=JSON.parse(raw);
  if(p.rotation!==true||!Array.isArray(p.items)||p.items.length>80||!Array.isArray(p.sources)||p.sources.length>4)throw Error('invalid rotation response');
  const healthy=p.stale===false&&['ok','partial'].includes(p.source_status);
  const response=new Response(raw,{headers:{'Content-Type':'application/json; charset=utf-8','Cache-Control':healthy?'public, max-age=120':'no-store','X-Content-Type-Options':'nosniff'}});
  if(healthy)await cache.put(cacheKey,response.clone()).catch(()=>{});
  return response;
 }catch{return new Response('{"error":"news rotation unavailable"}',{status:503,headers:{'Content-Type':'application/json','Cache-Control':'no-store'}})}
}
export async function onRequestGet({request}){return getRotationResponse(request,caches.default)}
