// Only invoked on paths in _routes.json. Preserve article URLs and metadata.
const article = /^\/(?:(de|en|fr|ht)\/)?noticias\/([a-f0-9]{32})(?:\.html)?\/?$/;
export async function onRequest(context){
 const url=new URL(context.request.url), match=url.pathname.match(article);
 if(!match) return context.next();
 if(!['GET','HEAD'].includes(context.request.method))return new Response(null,{status:405,headers:{Allow:'GET, HEAD'}});
 const [,language='es',id]=match;
 const asset=new URL(`/data/news-archive/${language}/${id.slice(0,2)}.json`,url.origin);
 try{
  const res=await context.env.ASSETS.fetch(new Request(asset));
  if(res.status===404)return new Response('Not found',{status:404});
  if(!res.ok)throw new Error('archive unavailable');
  const type=res.headers.get('Content-Type')||'';
  if(!type.includes('json'))return new Response('Not found',{status:404});
  const items=await res.json();
  if(!Object.hasOwn(items,id)||typeof items[id]!=='string')return new Response('Not found',{status:404});
  return new Response(context.request.method==='HEAD'?null:items[id],{headers:{'Content-Type':'text/html; charset=utf-8','Cache-Control':'public, max-age=300','X-Content-Type-Options':'nosniff'}});
 }catch{return new Response('News archive temporarily unavailable',{status:503,headers:{'Cache-Control':'no-store'}})}
}
