#!/usr/bin/env python3
"""Automatically fetch only RSS headline metadata and link to the source.
Never copy third-party article bodies or images.
"""
import datetime as dt
import email.utils
import html
import re
from html.parser import HTMLParser
import json
import pathlib
import os
import urllib.parse
import urllib.error
import uuid
import urllib.request
from refresh_parallel import grouped_map
from pilot_archive import fetch_pilot, fetch_rotation
from check_data_freshness import failed_news_snapshot
import xml.etree.ElementTree as ET
from news_quality import category_for, region_mentions, canonical_url, select_stories, validate_news, cached_title_translations, trustworthy_regions, filter_title_translations, feed_health, news_diagnostics, rss_candidates, rss_feed_detail

ROOT = pathlib.Path(__file__).resolve().parents[1]
UTC = dt.timezone.utc
NOW = dt.datetime.now(UTC)
MAX_AGE = dt.timedelta(hours=48)
FEEDS = [
    ("Diario Libre", "https://www.diariolibre.com/rss/portada.xml", "Actualidad", "diariolibre.com"),
    ("Diario Libre", "https://www.diariolibre.com/rss/actualidad.xml", "Actualidad", "diariolibre.com"),
    ("Diario Libre", "https://www.diariolibre.com/rss/economia.xml", "Economía", "diariolibre.com"),
    ("Diario Libre", "https://www.diariolibre.com/rss/deportes.xml", "Deportes", "diariolibre.com"),
    ("Diario Libre", "https://www.diariolibre.com/rss/politica.xml", "Política", "diariolibre.com"),
    ("Diario Libre", "https://www.diariolibre.com/rss/mundo.xml", "Mundo", "diariolibre.com"),
    ("Diario Libre", "https://www.diariolibre.com/rss/planeta.xml", "Medioambiente", "diariolibre.com"),
    ("Diario Libre", "https://www.diariolibre.com/rss/revista.xml", "Cultura", "diariolibre.com"),
    # Additional publisher RSS endpoints are best-effort, not guaranteed or licensed content feeds.
    ("Hoy", "https://hoy.com.do/rss/home.xml", "Actualidad", "hoy.com.do"),
    ("El Día", "https://eldia.com.do/feed/", "Actualidad", "eldia.com.do"),
    ("AlMomento", "https://almomento.net/feed/", "Actualidad", "almomento.net"),
    ("Noticias SIN", "https://noticiassin.com/feed/", "Actualidad", "noticiassin.com"),
    # Regional publishers (best-effort RSS discovery, never assume availability).
    ("Punta Cana Post", "https://puntacanapost.com/feed/", "Regionales", "puntacanapost.com"),
    ("El Tiempo", "https://eltiempo.com.do/feed/", "Regionales", "eltiempo.com.do"),
    ("Bávaro Digital", "https://bavarodigital.net/feed/", "Regionales", "bavarodigital.net"),
    # Independently verified RSS/2.0 XML with ten recent same-domain HTTPS
    # articles per publisher in the CI candidate audit on 2026-11-21.
    ("Diario 55", "https://diario55.com/feed/", "Regionales", "diario55.com"),
    ("Noticia.do", "https://noticia.do/feed/", "Regionales", "noticia.do"),
    # Verified: 10 recent RSS items and 10 same-domain HTTPS source links
    # on GitHub Actions regional-source audit, 2026-11-21.
    ("Diario Norte RD", "https://diarionorterd.com/feed/", "Regionales", "diarionorterd.com"),
]

class _PreviewParser(HTMLParser):
    def __init__(self):
        super().__init__(convert_charrefs=True)
        self.parts=[]
        self.skip=0
    def handle_starttag(self, tag, attrs):
        if tag in ("script","style"): self.skip+=1
        if tag in ("p","br","div") and not self.skip:self.parts.append(" ")
    def handle_endtag(self,tag):
        if tag in ("script","style") and self.skip:self.skip-=1
        if tag in ("p","div") and not self.skip:self.parts.append(" ")
    def handle_data(self,data):
        if not self.skip:self.parts.append(data)

def clean_preview(value, limit=165):
    parser=_PreviewParser()
    parser.feed(value or "")
    raw=" ".join(html.unescape("".join(parser.parts)).split())
    raw=re.sub(r"\s*(Leer más|Read more|Continuar leyendo)\s*(»|…|\.\.\.)?\s*$","",raw,flags=re.I)
    if len(raw)>limit:
        raw=raw[:limit].rsplit(" ",1)[0].rstrip(".,;: ")+"…"
    return raw if len(raw)>=35 else ""

def safe_image(value):
    if not value: return ""
    url=html.unescape(value.strip())
    parsed=urllib.parse.urlparse(url)
    if parsed.scheme!="https" or not parsed.hostname or parsed.username or parsed.password or len(url)>900:
        return ""
    if parsed.hostname in ("localhost",) or parsed.hostname.endswith((".local",".internal")):return ""
    if url.lower().split("?")[0].endswith((".svg",".gif")):return ""
    return url

def rss_image(node):
    # Publisher RSS image metadata only; images are linked remotely, never rehosted.
    for child in node:
        tag=child.tag.rsplit("}",1)[-1].lower()
        if tag in ("content","thumbnail"):
            url=safe_image(child.attrib.get("url",""))
            media_type=child.attrib.get("type","")
            if url and (not media_type or media_type.startswith("image/")):return url
        if tag=="enclosure":
            url=safe_image(child.attrib.get("url",""))
            if url and child.attrib.get("type","").startswith("image/"):return url
    # Do not scrape embedded article images without a media RSS declaration.
    return ""

items = {}
successful_feeds = 0
failed_feeds = []
feed_details = []
reachable_feeds = 0
def fetch_feed(record):
    source, feed_url, category, allowed_domain = record
    req = urllib.request.Request(feed_url, headers={
        "User-Agent": "IslaVivaRD/1.0 (RSS news headlines, attribution and source links)",
        "Accept": "application/rss+xml, application/xml, text/xml",
    })
    with urllib.request.urlopen(req, timeout=10) as response:
        p=urllib.parse.urlsplit(response.geturl())
        if p.scheme!="https" or p.hostname not in (allowed_domain,"www."+allowed_domain) or p.username or p.password or p.port is not None:
            raise ValueError("Unexpected RSS redirect")
        content = response.read(2_000_001)
    if len(content)>2_000_000:
        raise ValueError("Oversized RSS")
    tree = ET.fromstring(content)
    if tree.tag != "rss" or not tree.findall(".//item"):
        raise ValueError("No RSS items")
    return tree

for (source, feed_url, category, allowed_domain),(tree,error) in zip(
        FEEDS,grouped_map(FEEDS,lambda r:r[3],fetch_feed,workers=4)):
    try:
        if error is not None:
            raise error
        reachable_feeds += 1
        candidates = rss_candidates(tree, allowed_domain, NOW)
        detail = rss_feed_detail(source, feed_url, candidates, NOW)
        feed_details.append(detail)
        if not candidates:
            failed_feeds.append({"source":source,"url":feed_url,"reason":"NoUsableRecentItems"})
            continue
        successful_feeds += 1
        for node, title, url, published in candidates:
            summary=node.findtext("description") or ""
            preview=clean_preview(summary)
            # RSS categories are publisher-provided metadata, not article text.
            feed_tags=[tag.text.strip() for tag in node.findall("category")
                       if tag.text and tag.text.strip()][:8]
            image_url=rss_image(node)
            # Source's headline and summary are for location tagging only; do not republish full body.
            entry = {"title": title, "url": url, "source": source,
                     "category": category_for(title,category,preview,feed_tags),
                     "regions": trustworthy_regions(title, preview, source),
                     "preview": preview,
                     "image": image_url,
                     "published": published.isoformat()}
            key = canonical_url(url)
            existing = items.get(key)
            if existing is None or (existing["category"] == "Actualidad" and category != "Actualidad"):
                items[key] = entry
    except Exception as exc:
        failed_feeds.append({"source":source,"url":feed_url,"reason":type(exc).__name__})
        feed_details.append({"source":source,"url":feed_url,"usable_items":0,"newest_published":None,"status":"unavailable"})
        print(f"RSS feed unavailable: {feed_url}: {type(exc).__name__} {exc}")
# The pilot is supplemental, not a successful direct RSS import.
# Preserve richer direct feed records and use the same classification/translation pipeline.
pilot_archive = fetch_pilot(NOW) + fetch_rotation(NOW)
for candidate in pilot_archive:
    item = {**candidate, "category": category_for(candidate["title"], "Actualidad"),
            "regions": trustworthy_regions(candidate["title"]), "preview": "", "image": ""}
    key = canonical_url(candidate["url"])
    existing = items.setdefault(key, item)
    if existing["title"] == candidate["title"]:
        existing["translations"] = {**filter_title_translations(candidate["title"], candidate.get("translations")), **existing.get("translations", {})}
print("Validated Cloudflare archive candidates:", len(pilot_archive))
out = ROOT / "data" / "news.json"
out.parent.mkdir(exist_ok=True)

LANGUAGES=("de","en","fr","ht")
API_KEY=os.getenv("AZURE_TRANSLATOR_KEY","").strip()
REGION=os.getenv("AZURE_TRANSLATOR_REGION","").strip()
USAGE_FILE=ROOT/"data"/"translation_usage.json"
MONTH=NOW.strftime("%Y-%m")
TRANSLATION_BUDGET=1_200_000  # Separate Worker cap: 600k; shared F0 headroom: 200k.
try:
    accounting=json.loads(USAGE_FILE.read_text(encoding="utf-8"))
except (OSError,ValueError):
    accounting={}
if accounting.get("month")!=MONTH:
    accounting={"month":MONTH,"characters":0}
translations_by_url={}
previews_by_url={}
if out.exists():
    try:
        existing=json.loads(out.read_text(encoding="utf-8"))
        for old in existing.get("items",[]):
            if isinstance(old.get("translations"),dict):
                translations_by_url[canonical_url(old["url"])]=(old.get("title", ""), old["translations"])
            if isinstance(old.get("preview_translations"),dict):
                previews_by_url[canonical_url(old["url"])]=(old.get("preview"),old["preview_translations"])
    except (ValueError,KeyError,OSError):
        pass
translation_deferred = False
def translate_batch(texts):
    global translation_deferred
    if translation_deferred or not API_KEY or not texts:
        return {}
    url="https://api.cognitive.microsofttranslator.com/translate?api-version=3.0&from=es"+ "".join("&to="+lang for lang in LANGUAGES)
    data=json.dumps([{"text":t} for t in texts],ensure_ascii=False).encode("utf-8")
    headers={
        "Ocp-Apim-Subscription-Key":API_KEY,
        "Content-Type":"application/json; charset=UTF-8",
        "X-ClientTraceId":str(uuid.uuid4()),
    }
    if REGION and REGION.lower()!="global":
        headers["Ocp-Apim-Subscription-Region"]=REGION
    request=urllib.request.Request(url,data=data,method="POST",headers=headers)
    try:
        with urllib.request.urlopen(request,timeout=25) as response:
            result=json.load(response)
    except Exception as exc:
        # Keep imported headlines and cached translations; do not hammer a
        # failing provider with the remaining title/preview batches.
        translation_deferred = True
        status = f" HTTP {exc.code}" if isinstance(exc, urllib.error.HTTPError) else ""
        print(f"::warning::Translation deferred for this import: {type(exc).__name__}{status}")
        return {}
    if not isinstance(result, list) or len(result) != len(texts) or any(
        not isinstance(row, dict) or not isinstance(row.get("translations"), list)
        or any(not isinstance(tr, dict) or not isinstance(tr.get("text"), str)
               for tr in row["translations"]) for row in result
    ):
        translation_deferred = True
        print("::warning::Translation deferred for this import: unexpected response format")
        return {}
    parsed={}
    for idx,row in enumerate(result):
        entry={}
        for tr in row.get("translations",[]):
            code=tr.get("to")
            translated=" ".join((tr.get("text") or "").split())
            if code in LANGUAGES and translated:
                entry[code]=translated[:250]
        if entry:
            parsed[idx]=entry
    return parsed

if successful_feeds == 0:
    # Preserve the successful import timestamp and items, but publish failure
    # diagnostics immediately so readers do not see a false green status.
    try:
        prior=json.loads(out.read_text(encoding="utf-8"))
    except (OSError,ValueError):
        prior={}
    data=failed_news_snapshot(prior,failed_feeds,len(FEEDS),NOW)
    if reachable_feeds:
        data["source_status"]="no_recent_articles"
    data["source_diagnostics"].update(feeds_reachable=reachable_feeds, feeds_with_fresh_headlines=0)
    data["feed_details"]=feed_details
    if pilot_archive:
        data["pilot_archive"] = pilot_archive
    tmp=out.with_suffix(".tmp")
    tmp.write_text(json.dumps(data,ensure_ascii=False,indent=2)+"\n",encoding="utf-8")
    tmp.replace(out)
    print("::warning::All RSS feeds failed; previous successful timestamp retained.")
else:
    latest, duplicates_removed = select_stories(items.values(), limit=72, per_source_limit=24)
    print("Near-duplicate or duplicate URLs removed:", duplicates_removed)
    # Validate before making any translation API calls or publishing data.
    validate_news(latest, NOW)
    source_counts={}
    for record in latest:
        source_counts[record["source"]]=source_counts.get(record["source"],0)+1
    print("Selected publisher distribution:", source_counts)
    # Only translate new stories, reusing existing translations.
    for entry in latest:
        key=canonical_url(entry["url"])
        if key in translations_by_url:
            old_title, saved_translations=translations_by_url[key]
            entry["translations"]={**entry.get("translations", {}), **cached_title_translations(old_title, entry["title"], saved_translations)}
    for entry in latest:
        old_preview, saved=previews_by_url.get(canonical_url(entry["url"]),(None,{}))
        if entry.get("preview") and old_preview==entry["preview"]:
            entry["preview_translations"]={lang:text for lang,text in saved.items() if lang in LANGUAGES and isinstance(text,str) and text.strip()}
    pending=[entry for entry in latest if len(entry.get("translations",{}))!=len(LANGUAGES)]
    if API_KEY and pending:
        for start in range(0,len(pending),8):
            if translation_deferred:
                break
            batch=pending[start:start+8]
            budget_cost=sum(len(x["title"]) for x in batch)*len(LANGUAGES)
            if accounting["characters"]+budget_cost>TRANSLATION_BUDGET:
                print("Monthly translation budget cap reached")
                break
            # Reserve attempted characters even on an ambiguous network error:
            # the provider may have processed the request before disconnecting.
            accounting["characters"]+=budget_cost
            translated=translate_batch([x["title"] for x in batch])
            if translated:
                for idx,languages in translated.items():
                    batch[idx]["translations"]={**batch[idx].get("translations",{}),
                                                **filter_title_translations(batch[idx]["title"],languages)}
    preview_pending=[entry for entry in latest if entry.get("preview") and len(entry.get("preview_translations",{}))!=len(LANGUAGES)]
    if API_KEY and preview_pending:
        for start in range(0,len(preview_pending),8):
            if translation_deferred:
                break
            batch=preview_pending[start:start+8]
            estimated=sum(len(e["preview"]) for e in batch)*len(LANGUAGES)
            if accounting["characters"]+estimated>TRANSLATION_BUDGET:break
            accounting["characters"]+=estimated
            converted=translate_batch([e["preview"] for e in batch])
            if converted:
                for idx,values in converted.items():
                    batch[idx]["preview_translations"]={**batch[idx].get("preview_translations", {}), **values}
    if API_KEY:
        USAGE_FILE.write_text(json.dumps(accounting,indent=2)+"\n",encoding="utf-8")
    totals={lang:sum(bool(entry.get("translations",{}).get(lang)) for entry in latest) for lang in LANGUAGES}
    print("Translation coverage by language:", totals, "key configured:", bool(API_KEY))
    data = {"updated": NOW.isoformat(),
            "source_status": feed_health(successful_feeds, len(FEEDS), len(latest)),
            "source_diagnostics": news_diagnostics(latest, successful_feeds, len(FEEDS)),
            "failed_feeds": failed_feeds,
            "feed_details": feed_details,
            "last_attempt": NOW.isoformat(),
            "items": latest, "pilot_archive": pilot_archive}
    data["source_diagnostics"].update(feeds_reachable=reachable_feeds, feeds_with_fresh_headlines=sum(d["status"]=="fresh" for d in feed_details))
    validate_news(data["items"], NOW)
    tmp=out.with_suffix(".tmp")
    tmp.write_text(json.dumps(data, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    tmp.replace(out)
    print(f"Successfully fetched {successful_feeds}/{len(FEEDS)} feeds; {len(latest)} recent headlines")

