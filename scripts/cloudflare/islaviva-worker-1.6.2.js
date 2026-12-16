const CITIES = {
  "Higüey": [18.6150, -68.7080],
  "Punta Cana": [18.5601, -68.3725],
  "Santo Domingo": [18.4861, -69.9312],
  "Santiago": [19.4517, -70.6970],
  "La Romana": [18.4273, -68.9728],
  "Puerto Plata": [19.7934, -70.6884],
  "Samaná": [19.2056, -69.3369]
};

async function updateWeather(env, scheduledTime) {
  const names = Object.keys(CITIES);
  const city = names[Math.floor(scheduledTime / 300000) % names.length];
  const [lat, lon] = CITIES[city];
  const url = "https://api.met.no/weatherapi/locationforecast/2.0/compact"
    + `?lat=${lat}&lon=${lon}`;
  try {
    const response = await fetch(url, {
      headers: {
        "User-Agent": "IslaVivaRD/1.0 (https://islaviva-rd.pages.dev)",
        "Accept": "application/json"
      },
      signal: AbortSignal.timeout(10000)
    });
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    const data = await response.json();
    const now = Date.now();
    const forecast = data.properties.timeseries.find(
      item => Math.abs(Date.parse(item.time) - now) <= 7200000
    );
    if (!forecast) throw new Error("No current forecast");
    const details = forecast.data.instant.details;
    if (!Number.isFinite(details.air_temperature)) throw new Error("Invalid temperature");
    const record = {
      temperature_c: details.air_temperature,
      wind_mps: details.wind_speed ?? null,
      symbol: forecast.data.next_1_hours?.summary?.symbol_code || "",
      forecast_for: forecast.time,
      updated: new Date().toISOString()
    };
    await env.RADAR_KV.put(`weather:${city}`, JSON.stringify(record));
    console.log("Weather updated:", city);
  } catch (error) {
    console.error("Weather update failed:", city, error.message);
  }
}

// Core pilot: two existing publishers, no article bodies or images.
const NEWS_KEY = "news:pilot:v1";
const NEWS_FEEDS = [
  { source: "El Día", url: "https://eldia.com.do/feed/", domain: "eldia.com.do" },
  { source: "Bávaro Digital", url: "https://bavarodigital.net/feed/", domain: "bavarodigital.net" }
];
const MAX_BYTES = 512 * 1024;
const LARGE_FEED_BYTES = 2 * 1024 * 1024;
const MAX_AGE = 48 * 3600000;
function ownUrl(value, domain) {
  try {
    const u = new URL(value);
    return u.protocol === "https:" && !u.username && !u.password && !u.port &&
      (u.hostname === domain || u.hostname === "www." + domain);
  } catch { return false; }
}
function decodeXml(s) {
  const named = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'" };
  return s.replace(/&(#x[0-9a-f]+|#\d+|amp|lt|gt|quot|apos);/gi, (whole, entity) => {
    if (entity[0] !== "#") return named[entity.toLowerCase()] ?? whole;
    const hex = entity[1].toLowerCase() === "x";
    const n = parseInt(entity.slice(hex ? 2 : 1), hex ? 16 : 10);
    return n > 0 && n <= 0x10ffff && !(n >= 0xd800 && n <= 0xdfff) ? String.fromCodePoint(n) : "";
  });
}
const RSS_FIELDS = Object.fromEntries(["title", "link", "pubDate"].map(tag => [tag,
  new RegExp(`<${tag}(?:\\s[^>]*)?>([\\s\\S]*?)<\\/${tag}\\s*>`, "i")
]));
function field(block, tag) {
  const match = RSS_FIELDS[tag].exec(block);
  if (!match) return "";
  const raw = match[1].trim();
  const cdata = /^<!\[CDATA\[([\s\S]*)\]\]>$/.exec(raw);
  return (cdata ? cdata[1] : decodeXml(raw)).trim();
}
// Deliberately limited RSS 2.0 extractor. It does not claim general XML/Atom support.
function parseRss(xml, feed, now) {
  if (!/^\s*(?:<\?xml[^?]*\?>\s*)?<rss\b/i.test(xml) || !/<\/rss>\s*$/i.test(xml) ||
      /<!DOCTYPE|<!ENTITY/i.test(xml)) throw new Error("Unsupported RSS document");
  const items = [];
  let sampled = 0;
  for (const match of xml.matchAll(/<item(?:\s[^>]*)?>([\s\S]*?)<\/item\s*>/gi)) {
    if (++sampled > 30) break;
    const b = match[1];
    const raw = field(b, "pubDate");
    if (!/(?:GMT|UTC|[+-]\d{4})$/i.test(raw)) continue;
    const published = Date.parse(raw);
    if (!Number.isFinite(published) || published > now + 1800000 || now - published > MAX_AGE) continue;
    const url = field(b, "link");
    if (url.length > 2000 || !ownUrl(url, feed.domain)) continue;
    const title = field(b, "title").replace(/<[^>]*>/g, " ").replace(/\s+/g, " ").trim().slice(0, 180);
    if (!title) continue;
    items.push({ title, url, source: feed.source, published: new Date(published).toISOString() });
  }
  if (!items.length) throw new Error("No recent valid dated items");
  return items;
}
async function boundedText(response, limit = MAX_BYTES) {
  if (!response.body) throw new Error("Missing body");
  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let length = 0, text = "";
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      length += value.byteLength;
      if (length > limit) throw new Error("Feed too large");
      text += decoder.decode(value, { stream: true });
    }
    return text + decoder.decode();
  } finally { await reader.cancel().catch(() => {}); }
}
// A conditional request saves XML parsing on unchanged feeds. Never reuse
// validators without valid retained items, and never advance publication dates.
function validItems(items, feed, now) {
  return (Array.isArray(items) ? items : []).filter(item => {
    const age = now - Date.parse(item?.published);
    return item?.source === feed.source && Number.isFinite(age) &&
      age >= -1800000 && age <= MAX_AGE && ownUrl(item.url, feed.domain);
  });
}
function validator(value) {
  return typeof value === "string" && value.length <= 512 && !/[\r\n]/.test(value) ? value : null;
}
async function fetchFeed(feed, now, previous = null) {
  const retained = validator(previous?.etag) || validator(previous?.last_modified)
    ? validItems(previous?.items, feed, now) : [];
  const headers = { "User-Agent": "IslaVivaRD/1.0 (RSS metadata; https://islaviva-rd.pages.dev)", "Accept": "application/rss+xml, application/xml, text/xml" };
  if (retained.length) {
    if (validator(previous?.etag)) headers["If-None-Match"] = previous.etag;
    if (validator(previous?.last_modified)) headers["If-Modified-Since"] = previous.last_modified;
  }
  const response = await fetch(feed.url, {
    headers, redirect: "manual", signal: AbortSignal.timeout(10000)
  });
  if (response.status === 304 && retained.length && (headers["If-None-Match"] || headers["If-Modified-Since"])) {
    return { items: retained, etag: validator(response.headers.get("ETag")) || validator(previous.etag),
      last_modified: validator(response.headers.get("Last-Modified")) || validator(previous.last_modified) };
  }
  if (!response.ok) throw new Error(`HTTP ${response.status}`);
  return { items: parseRss(await boundedText(response, feed.domain === "diariolibre.com" ? LARGE_FEED_BYTES : MAX_BYTES), feed, now),
    etag: validator(response.headers.get("ETag")), last_modified: validator(response.headers.get("Last-Modified")) };
}

const AZURE_LANGS=["de","en","fr","ht"];
const AZURE_CAP=600000;
function validTranslations(v){
  return Object.fromEntries(AZURE_LANGS.filter(l=>typeof v?.[l]==="string"&&v[l].trim()&&v[l].length<=250).map(l=>[l,v[l]]));
}
function retainTranslations(items,previous){
  const cache=new Map((previous||[]).map(x=>[x.url,x]));
  return items.map(x=>{const old=cache.get(x.url);return old?.title===x.title?{...x,translations:{...validTranslations(old.translations),...validTranslations(x.translations)}}:x;});
}
export class AzureBudget{
  constructor(state){this.state=state;}
  async fetch(request){
    if(request.method!=="POST")return new Response(null,{status:405});
    try {
    const {cost}=await request.json();
    if(!Number.isSafeInteger(cost)||cost<1||cost>1440)return new Response(null,{status:400});
    const month=new Date().toISOString().slice(0,7);
    const allowed=await this.state.storage.transaction(async tx=>{
      const old=await tx.get("usage");
      if(old&&(!Number.isSafeInteger(old.characters)||old.characters<0||typeof old.month!=="string"||!/^\d{4}-\d{2}$/.test(old.month)||old.month>month))return false;
      const used=old?.month===month?old.characters:0;
      if(used+cost>AZURE_CAP)return false;
      await tx.put("usage",{month,characters:used+cost});
      return true;
    });
    console.log("Azure budget reservation:",JSON.stringify({allowed,cost,month}));
    return new Response(null,{status:allowed?204:429});
    } catch { console.warn("Azure budget storage error"); return new Response(null,{status:503}); }
  }
}
async function translateHeadlines(env,items){
  if(env.AZURE_TRANSLATION_ENABLED!=="true"||!env.AZURE_TRANSLATOR_KEY||!env.AZURE_BUDGET)return items;
  const pending=items.filter(x=>AZURE_LANGS.some(l=>!validTranslations(x.translations)[l])).slice(0,2);
  const cost=pending.reduce((s,x)=>s+x.title.length*4,0);
  if(!cost)return items;
  let stage="budget";
  try{
    const budget=env.AZURE_BUDGET.get(env.AZURE_BUDGET.idFromName("isla-global"));
    const reservation=await budget.fetch("https://budget.internal/reserve",{method:"POST",body:JSON.stringify({cost})});
    console.log("Azure budget HTTP status:",reservation.status);
    if(reservation.status!==204)return items;
    stage="azure-request";
    const headers={"Ocp-Apim-Subscription-Key":env.AZURE_TRANSLATOR_KEY,"Content-Type":"application/json"};
    if(env.AZURE_TRANSLATOR_REGION&&env.AZURE_TRANSLATOR_REGION.toLowerCase()!=="global")headers["Ocp-Apim-Subscription-Region"]=env.AZURE_TRANSLATOR_REGION;
    const response=await fetch("https://api.cognitive.microsofttranslator.com/translate?api-version=3.0&from=es&to=de&to=en&to=fr&to=ht",{method:"POST",headers,body:JSON.stringify(pending.map(x=>({text:x.title}))),redirect:"error",signal:AbortSignal.timeout(10000)});
    console.log("Azure HTTP status:",response.status);
    if(!response.ok)return items;
    stage="azure-response";
    const result=await response.json();
    if(!Array.isArray(result)||result.length!==pending.length)return items;
    for(let i=0;i<pending.length;i++){
      const rows=Array.isArray(result[i]?.translations)?result[i].translations:[];
      const values=validTranslations(Object.fromEntries(rows.filter(t=>AZURE_LANGS.includes(t?.to)&&typeof t.text==="string").map(t=>[t.to,t.text.trim()])));
      pending[i].translations={...validTranslations(pending[i].translations),...values};
    }
    console.log("Azure translation success:",JSON.stringify({requested_titles:pending.length,completed_titles:pending.filter(x=>AZURE_LANGS.every(l=>x.translations?.[l])).length,reserved_characters:cost}));
  }catch(error){console.warn("Azure translation deferred:",stage,String(error?.name||"Error"));}
  return items;
}

function newestFirst(a,b) { return a.published < b.published ? 1 : a.published > b.published ? -1 : 0; }
async function updateNews(env) {
  const now = Date.now();
  const previous = await env.RADAR_KV.get(NEWS_KEY, "json");
  const results = await Promise.allSettled(NEWS_FEEDS.map(feed => fetchFeed(feed, now, {
    items: previous?.items, ...previous?.validators?.[feed.domain]
  })));
  const sources = NEWS_FEEDS.map((feed, i) => ({ source: feed.source, ok: results[i].status === "fulfilled", error: results[i].status === "rejected" ? String(results[i].reason?.message || "Fetch failed").slice(0, 120) : null }));
  const successful = sources.filter(s => s.ok).length;
  const merged = new Map();
  for (const item of previous?.items || []) {
    const age = now - Date.parse(item.published);
    if (Number.isFinite(age) && age >= -1800000 && age <= MAX_AGE) merged.set(item.url, item);
  }
  for (const result of results) if (result.status === "fulfilled") {
    for (const item of result.value.items) merged.set(item.url, item);
  }
  const items = retainTranslations([...merged.values()].sort(newestFirst).slice(0, 40), previous?.items);
  await translateHeadlines(env, items);
  const validators = {};
  for (let i=0; i<NEWS_FEEDS.length; i++) {
    if (results[i].status === "fulfilled") {
      const {etag, last_modified} = results[i].value;
      validators[NEWS_FEEDS[i].domain] = {etag, last_modified};
    }
  }
  const record = { pilot: true, validators, updated: successful ? new Date(now).toISOString() : previous?.updated ?? null,
    last_attempt: new Date(now).toISOString(), newest_published: items[0]?.published ?? null,
    source_status: successful === NEWS_FEEDS.length ? "ok" : successful ? "partial" : "unavailable", sources, items };
  await env.RADAR_KV.put(NEWS_KEY, JSON.stringify(record));
  console.log("News pilot:", JSON.stringify({ successful, total: sources.length, items: items.length, newest: record.newest_published, sources }));
}

// Rotation stage 1: a single additional feed in each non-core slot.
const ROTATION_FEEDS = [
  { source: 'Diario Libre', url: 'https://www.diariolibre.com/rss/portada.xml', domain: 'diariolibre.com' },
  { source: 'Punta Cana Post', url: 'https://puntacanapost.com/feed/', domain: 'puntacanapost.com' },
  { source: 'Hoy', url: 'https://hoy.com.do/rss/home.xml', domain: 'hoy.com.do' },
  { source: 'El Tiempo', url: 'https://eltiempo.com.do/feed/', domain: 'eltiempo.com.do' }
];
const ROTATION_KEY = 'news:rotation:v1:';
function rotationFeed(scheduledTime) {
  const slot = Math.floor(scheduledTime / 300000);
  const phase = slot % 3;
  if (phase === 0) return null;
  const index = (Math.floor(slot / 3) * 2 + phase - 1) % ROTATION_FEEDS.length;
  return ROTATION_FEEDS[index];
}
async function updateRotation(env, feed) {
  const now = Date.now();
  const key = ROTATION_KEY + feed.domain;
  const previous = await env.RADAR_KV.get(key, 'json');
  let items = [], error = null, etag = null, last_modified = null;
  try { ({items, etag, last_modified} = await fetchFeed(feed, now, previous)); }
  catch (e) { error = String(e?.message || 'Fetch failed').slice(0, 120); }
  const ok = error === null;
  const merged = new Map();
  for (const item of [...(previous?.items || []), ...items]) {
    const age = now - Date.parse(item.published);
    if (Number.isFinite(age) && age >= -1800000 && age <= MAX_AGE &&
        item.source === feed.source && ownUrl(item.url, feed.domain)) merged.set(item.url, item);
  }
  const retained = retainTranslations([...merged.values()].sort(newestFirst).slice(0, 20), previous?.items);
  await translateHeadlines(env, retained);
  const record = { source: feed.source, ok, error, etag, last_modified, last_attempt: new Date(now).toISOString(),
    updated: ok ? new Date(now).toISOString() : previous?.updated ?? null,
    newest_published: retained[0]?.published ?? null, items: retained };
  await env.RADAR_KV.put(key, JSON.stringify(record));
  console.log('News rotation:', JSON.stringify({source: feed.source, ok, error, count: retained.length, newest: record.newest_published}));
}
async function rotationSnapshot(env, now = Date.now()) {
  const records = await Promise.all(ROTATION_FEEDS.map(f => env.RADAR_KV.get(ROTATION_KEY + f.domain, 'json')));
  const sources = [], items = [];
  for (let i=0; i<ROTATION_FEEDS.length; i++) {
    const feed = ROTATION_FEEDS[i], record = records[i];
    const age = now - Date.parse(record?.updated || '');
    const fresh = record?.ok === true && Number.isFinite(age) && age >= -1800000 && age <= 75*60000;
    sources.push({source: feed.source, ok: fresh, error: record?.error ?? null,
      updated: record?.updated ?? null, last_attempt: record?.last_attempt ?? null,
      newest_published: record?.newest_published ?? null});
    if (fresh) for (const item of record.items || []) {
      const a = now - Date.parse(item.published);
      if (Number.isFinite(a) && a >= -1800000 && a <= MAX_AGE && item.source === feed.source && ownUrl(item.url, feed.domain)) items.push(item);
    }
  }
  items.sort(newestFirst);
  const unique = [...new Map(items.map(item => [item.url, item])).values()].slice(0, 80);
  const count = sources.filter(s => s.ok).length;
  const newest = unique[0]?.published ?? null;
  return { rotation: true, source_status: count === sources.length ? 'ok' : count ? 'partial' : 'unavailable',
    sources, newest_published: newest, stale: !newest || now-Date.parse(newest)>6*3600000, items: unique };
}

export default {
  async scheduled(event, env, ctx) {
    if (event.cron !== "*/5 * * * *") return;
    ctx.waitUntil((async () => {
      await updateWeather(env, event.scheduledTime);
      const feed = rotationFeed(event.scheduledTime);
      if (feed) await updateRotation(env, feed).catch(error => console.error("News rotation failed:", error.message));
      else await updateNews(env).catch(error => console.error("News pilot failed:", error.message));
    })());
  },
  async fetch(request, env) {
    if (request.method !== "GET") return new Response("Method not allowed", { status: 405 });
    const path = new URL(request.url).pathname;
    if (path === "/health") {
      return Response.json({ service: "IslaViva RD Updater", version: "1.6.2-azure", kv_connected: Boolean(env.RADAR_KV), azure_enabled: env.AZURE_TRANSLATION_ENABLED==="true", azure_key_configured: Boolean(env.AZURE_TRANSLATOR_KEY), azure_budget_connected: Boolean(env.AZURE_BUDGET) });
    }
    if (path === "/news-pilot") {
      const record = await env.RADAR_KV.get(NEWS_KEY, "json");
      const age = Date.now() - Date.parse(record?.updated || "");
      const contentAge = Date.now() - Date.parse(record?.newest_published || "");
      const stale = !Number.isFinite(age) || age < -1800000 || age > 3600000 || !Number.isFinite(contentAge) || contentAge < -1800000 || contentAge > 6 * 3600000;
      const {validators, ...publicRecord} = record || { pilot: true, updated: null, items: [], source_status: "not_run" };
      return Response.json({ ...publicRecord, stale }, { headers: { "Cache-Control": "no-store" } });
    }
    if (path === "/news-rotation") {
      return Response.json(await rotationSnapshot(env), { headers: { "Cache-Control": "no-store" } });
    }
    if (path === "/weather") {
      const cities = {};
      let updated = null;
      for (const city of Object.keys(CITIES)) {
        const record = await env.RADAR_KV.get(`weather:${city}`, "json");
        if (!record) continue;
        const age = Date.now() - Date.parse(record.updated);
        if (!Number.isFinite(age) || age < 0 || age > 21600000) continue;
        cities[city] = record;
        if (!updated || record.updated > updated) updated = record.updated;
      }
      return Response.json({ updated, source: "MET Norway", license: "CC BY 4.0", cities }, {
        headers: { "Cache-Control": "public, max-age=300", "Access-Control-Allow-Origin": "*" }
      });
    }
    return new Response("IslaViva RD Updater", { headers: { "Content-Type": "text/plain" } });
  }
};
