// IslaViva RD — weather remains independent of gated news and power imports.
const CITIES = {"Higüey":[18.6150,-68.7080],"Punta Cana":[18.5601,-68.3725],"Santo Domingo":[18.4861,-69.9312],"Santiago":[19.4517,-70.6970],"La Romana":[18.4273,-68.9728],"Puerto Plata":[19.7934,-70.6884],"Samaná":[19.2056,-69.3369]};
// No approved and technically verified sources as of 2026-12-03.
const SOURCES = [];
const headers = {'Access-Control-Allow-Origin':'*','Cache-Control':'public, max-age=300'};
export function createUpdater(fetcher=fetch, clock=Date.now, registry=SOURCES) {
  const active=registry.filter(s=>s.enabled===true&&s.rights==='approved'&&s.technical==='verified'&&s.feed&&s.url);
  async function radar(env,scheduledTime){
    if(!active.length)return;
    const source=active[Math.floor(scheduledTime/300000)%active.length];
    const now=clock();
    try{
      const response=await fetcher(source.feed,{redirect:'error',signal:AbortSignal.timeout(8000)});
      if(!response.ok)throw Error('RSS unavailable');
      const reader=response.body.getReader(), chunks=[];let size=0;
      for(;;){const {done,value}=await reader.read();if(done)break;size+=value.length;if(size>500000){await reader.cancel();throw Error('RSS too large');}chunks.push(value);}
      const xml=await new Blob(chunks).text();
      if(/<!DOCTYPE|<!ENTITY/i.test(xml)||!/<rss[\s>]/i.test(xml)||!/<item[\s>]/i.test(xml))throw Error('invalid RSS');
      const items=[];
      for(const match of xml.matchAll(/<item(?:\s[^>]*)?>([\s\S]*?)<\/item>/gi)){
        const field=k=>(match[1].match(new RegExp('<'+k+'(?:\\s[^>]*)?>([\\s\\S]*?)<\\/'+k+'>','i'))?.[1]||'').trim().replace(/^<!\[CDATA\[|\]\]>$/g,'');
        try{
          const url=new URL(field('link').replace(/&amp;/g,'&')), published=Date.parse(field('pubDate'));
          const title=field('title').replace(/<[^>]*>/g,'').replace(/\s+/g,' ').slice(0,180);
          if(url.protocol!=='https:'||url.username||url.password||url.hostname.replace(/^www\./,'')!==new URL(source.url).hostname.replace(/^www\./,'')||!Number.isFinite(published)||published>now||now-published>=86400000||!/hig[uü]ey|b[aá]varo|punta cana|la altagracia|ver[oó]n/i.test(title))continue;
          items.push({title,url:url.href,source:source.name,published:new Date(published).toISOString(),category:/apag[oó]n|electricidad|circuito/i.test(title)?'power':'local',eventTime:null});
        }catch{}
      }
      const old=await env.RADAR_KV.get('snapshot','json')||{items:[]};
      const merged=[...items,...old.items].filter(x=>active.some(s=>s.name===x.source)&&Date.parse(x.published)<=now&&now-Date.parse(x.published)<86400000);
      await env.RADAR_KV.put('snapshot',JSON.stringify({checked:new Date(now).toISOString(),lastSuccess:new Date(now).toISOString(),items:[...new Map(merged.reverse().map(x=>[x.url,x])).values()].sort((a,b)=>Date.parse(b.published)-Date.parse(a.published)).slice(0,100)}));
    }catch(error){console.error('Radar update failed:',source.name,error.message);}
  }
  async function weather(env, scheduledTime) {
    const names=Object.keys(CITIES), city=names[Math.floor(scheduledTime/300000)%names.length];
    const [lat,lon]=CITIES[city];
    try {
      const response=await fetcher(`https://api.met.no/weatherapi/locationforecast/2.0/compact?lat=${lat}&lon=${lon}`,{headers:{'User-Agent':'IslaVivaRD/1.0 (https://islaviva-rd.pages.dev)','Accept':'application/json'},signal:AbortSignal.timeout(10000)});
      if(!response.ok)throw Error(`HTTP ${response.status}`);
      const data=await response.json(), now=clock();
      const forecast=data.properties.timeseries.find(item=>Math.abs(Date.parse(item.time)-now)<=7200000);
      if(!forecast)throw Error('No current forecast');
      const details=forecast.data.instant.details;
      if(!Number.isFinite(details.air_temperature))throw Error('Invalid temperature');
      await env.RADAR_KV.put(`weather:${city}`,JSON.stringify({temperature_c:details.air_temperature,wind_mps:details.wind_speed??null,symbol:forecast.data.next_1_hours?.summary?.symbol_code||'',forecast_for:forecast.time,updated:new Date(now).toISOString()}));
      console.log('Weather updated:',city);
    } catch(error){console.error('Weather update failed:',city,error.message);}
  }
  return {
    async scheduled(event,env,ctx){ctx.waitUntil((async()=>{await weather(env,event.scheduledTime);await radar(env,event.scheduledTime);})());},
    async fetch(request,env){
      if(request.method!=='GET')return new Response('Method not allowed',{status:405});
      const path=new URL(request.url).pathname;
      if(path==='/health')return Response.json({service:'IslaViva RD Updater',version:'1.1',kv_connected:Boolean(env.RADAR_KV),approved_sources:active.length});
      if(path==='/power')return Response.json({status:'disabled',checked:null,items:[],health:{}},{headers});
      if(path==='/api/live-radar'){
        if(!active.length)return Response.json({status:'disabled',checked:null,items:[],health:{}},{headers});
        const data=await env.RADAR_KV.get('snapshot','json')||{checked:null,items:[]};
        const items=data.items.filter(x=>active.some(s=>s.name===x.source)&&Date.parse(x.published)<=clock()&&clock()-Date.parse(x.published)<86400000);
        return Response.json({...data,items,status:data.lastSuccess&&clock()-Date.parse(data.lastSuccess)<3600000?'available':'stale'},{headers});
      }
      if(path==='/weather'){
        const cities={};let updated=null;
        for(const city of Object.keys(CITIES)){
          const record=await env.RADAR_KV.get(`weather:${city}`,'json');
          if(!record)continue;
          const age=clock()-Date.parse(record.updated);
          if(!Number.isFinite(age)||age<0||age>21600000||!Number.isFinite(record.temperature_c)||Math.abs(clock()-Date.parse(record.forecast_for))>10800000||!Number.isFinite(Date.parse(record.forecast_for)))continue;
          cities[city]=record;if(!updated||record.updated>updated)updated=record.updated;
        }
        return Response.json({updated,source:'MET Norway',license:'CC BY 4.0',cities},{headers});
      }
      return new Response('IslaViva RD Updater',{headers:{'Content-Type':'text/plain'}});
    }
  };
}
export default createUpdater();
