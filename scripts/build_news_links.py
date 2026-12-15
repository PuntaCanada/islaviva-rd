"""Persist minimal attributed news link pages, independent of the current RSS window."""
import hashlib, html, json, pathlib, re, urllib.parse

ROOT=pathlib.Path(__file__).resolve().parents[1]
BASE="https://islaviva-rd.pages.dev"
LANGS={"es":("Fuente original","Noticias"),"de":("Originalquelle","Nachrichten"),"en":("Original source","News"),"fr":("Source originale","Actualités"),"ht":("Sous orijinal","Nouvèl")}
def story_id(url):
    return hashlib.sha256(url.encode("utf-8")).hexdigest()[:32]
def build(root=ROOT):
    data=json.loads((root/"data/news.json").read_text(encoding="utf-8"))
    count=0
    seen=set()
    for item in data["items"] + data.get("pilot_archive", []):
        url=item["url"]
        if url in seen: continue
        seen.add(url)
        u=urllib.parse.urlsplit(url)
        if u.scheme!="https" or not u.hostname or u.username or u.password: continue
        title=str(item["title"])[:180]
        source=str(item["source"])[:100]
        date=str(item["published"])
        sid=story_id(url)
        for lang,(label,news) in LANGS.items():
            # Archive only attributed headline metadata, not publisher body or imagery.
            # Original Spanish headline is retained to avoid unsafe cached translations.
            prefix="" if lang=="es" else "/"+lang
            rel=prefix+"/noticias/"+sid+".html"
            path=root/rel.lstrip("/")
            path.parent.mkdir(parents=True,exist_ok=True)
            e=lambda v:html.escape(v,quote=True)
            canonical=BASE+rel
            desc=source+" · "+date[:10]
            alternate="".join('<link rel="alternate" hreflang="'+l+'" href="'+BASE+("" if l=="es" else "/"+l)+"/noticias/"+sid+'.html">' for l in LANGS)
            page=f'<!doctype html><html lang="{lang}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>{e(title)} | IslaViva RD</title><meta name="robots" content="noindex,follow"><meta name="description" content="{e(desc)}"><link rel="canonical" href="{canonical}">{alternate}<meta property="og:type" content="article"><meta property="og:title" content="{e(title)}"><meta property="og:description" content="{e(desc)}"><meta property="og:url" content="{canonical}"><meta name="twitter:card" content="summary"><link rel="stylesheet" href="/assets/excursions.css"><script defer src="/assets/excursions.js"></script></head><body><header><a href="{prefix}/">IslaViva RD · {news}</a></header><main data-news-source="{e(url)}"><h1 lang="es">{e(title)}</h1><p>{e(source)} · <time datetime="{e(date)}">{e(date[:10])}</time></p><p><a href="{e(url)}" rel="noopener noreferrer">{label} ↗</a></p></main></body></html>'
            path.write_text(page,encoding="utf-8")
            count+=1
    return count
if __name__=="__main__":
    print("Attributed news link pages generated:",build())
