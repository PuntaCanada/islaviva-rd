#!/usr/bin/env python3
"""Read only dated official MICM notices; never extend expired prices or scrape aggregators."""
import datetime as dt
import json
import math
import pathlib
import re
import shutil
import subprocess
import sys
import tempfile
import unicodedata
import urllib.parse
import urllib.request
from html.parser import HTMLParser
from decimal import Decimal
from zoneinfo import ZoneInfo

ROOT = pathlib.Path(__file__).resolve().parents[1]
OUT = ROOT / "data/fuel_prices.json"
INDEX = "https://micm.gob.do/direcciones/combustibles/avisos-semanales-de-precios/avisos-semanales-de-precios-de-combustibles/"
MONTHS = "enero febrero marzo abril mayo junio julio agosto septiembre octubre noviembre diciembre".split()
ABBR = "ENE FEB MAR ABR MAY JUN JUL AGO SEP OCT NOV DIC".split()
MAX_BYTES = 8_000_000

def normalize(s):
    return "".join(c for c in unicodedata.normalize("NFKD", s.lower()) if not unicodedata.combining(c))

def window(today):
    start = today - dt.timedelta(days=(today.weekday()-5)%7)
    return start, start + dt.timedelta(days=6)

def official(url):
    p = urllib.parse.urlsplit(url)
    return p.scheme == "https" and p.netloc in ("micm.gob.do", "www.micm.gob.do") and p.path.startswith("/wp-content/uploads/") and p.path.lower().endswith(".pdf") and not p.query and not p.fragment

def read(url, limit, pdf=False):
    req = urllib.request.Request(url, headers={"User-Agent":"IslaVivaRD/1.0 (+https://islaviva-rd.pages.dev)", "Accept":"application/pdf" if pdf else "text/html"})
    with urllib.request.urlopen(req, timeout=9) as r:
        final = r.geturl()
        if (pdf and not official(final)) or (not pdf and urllib.parse.urlsplit(final).netloc not in ("micm.gob.do", "www.micm.gob.do")):
            raise ValueError("unexpected redirect")
        raw = r.read(limit+1)
        if len(raw)>limit or (pdf and not raw.startswith(b"%PDF-")):
            raise ValueError("unexpected document")
        return raw, final

class Links(HTMLParser):
    def __init__(self):
        super().__init__()
        self.links=[]
    def handle_starttag(self, tag, attrs):
        if tag=="a":
            href=dict(attrs).get("href")
            if href:
                url=urllib.parse.urljoin(INDEX,href)
                if official(url):
                    self.links.append(url)

def candidates(start,end):
    # The official notice archive uses dated filenames; a predicted URL is
    # only a candidate, never proof of publication or validity.
    name=f"AVISO-PRE.-SEM.CORTE-{start.day:02d}-{end.day:02d}-{ABBR[end.month-1]}-DE-{end.year}.pdf"
    direct=f"https://micm.gob.do/wp-content/uploads/{start.year}/{start.month:02d}/{name}"
    yield direct
    seen={direct}
    folders={(start.year,start.month),(end.year,end.month)}
    # The next week's announcement can be uploaded before the month begins.
    # Keep the existing primary URL and bounded retrieval; try the observed
    # full-month convention only for an early same-month validity window.
    if start.day<=7 and start.month==end.month:
        previous=start.replace(day=1)-dt.timedelta(days=1)
        folders.add((previous.year,previous.month))
        alternate=f"https://micm.gob.do/wp-content/uploads/{previous.year}/{previous.month:02d}/AVISO-PRE.-SEM.CORTE-{start.day:02d}-{end.day:02d}-{MONTHS[end.month-1].upper()}-{end.year}.pdf"
        seen.add(alternate)
        yield alternate
    try:
        raw,_=read(INDEX,2_000_000)
        p=Links()
        p.feed(raw.decode("utf-8"))
        # Bounded candidates for changed names and month/year transitions.
        for url in dict.fromkeys(p.links):
            path=normalize(urllib.parse.unquote(urllib.parse.urlsplit(url).path))
            if url not in seen and re.search(r"aviso|combustible",path) and any(f"/{year}/{month:02d}/" in path for year,month in folders):
                seen.add(url)
                yield url
    except (OSError,ValueError) as exc:
        print("MICM index unavailable:",type(exc).__name__)

def parse_notice(text,start,end):
    flat=" ".join(normalize(text).split())
    # Match the explicit seven-day validity in the body, not the filename.
    match=re.search(r"sabado[^()]{0,40}\((\d{1,2})\)\s*(?:de [a-z]+(?: de [^()]{1,60}\(20\d{2}\))?\s*)?al\s+(?:dia\s+)?viernes[^()]{0,40}\((\d{1,2})\)\s+de ("+"|".join(MONTHS)+r")\s+de [^()]{1,80}\((20\d{2})\)",flat)
    if not match or "micm" not in flat or not all(word in flat for word in ("precio oficial", "a pagar", "publico")):
        raise ValueError("missing official validity or retail price heading")
    a,b,month,year=match.groups()
    actual_end=dt.date(int(year),MONTHS.index(month)+1,int(b))
    actual_start=actual_end-dt.timedelta(days=6)
    if (actual_start,actual_end)!=(start,end) or int(a)!=start.day:
        raise ValueError("wrong validity")
    names={"premium":"gasolina premium","regular":"gasolina regular","diesel_regular":"gasoil regular","glp":"gas licuado de petroleo (glp)"}
    values={}
    token=r"\(?-?\d{1,4}(?:,\d{3})*\.\d{2}\)?"
    for key,name in names.items():
        rows=[]
        for line in normalize(text).splitlines():
            line=line.strip()
            prefix=re.match(re.escape(name)+r"\s*(?:\*+\s*)?\s+",line)
            if not prefix:
                continue
            tail=line[prefix.end():]
            # Require an exact full numeric row, reject EGP/other variants.
            if not re.fullmatch(rf"{token}(?:\s+{token})*",tail):
                continue
            cols=tail.split()
            if len(cols)!=(11 if key=="glp" else 10):
                continue
            def number(x):
                return Decimal(x.replace(",","").replace("(","-").replace(")",""))
            nums=list(map(number,cols))
            retail=nums[-2]
            # Check official + adjustment (+ BONOGAS for GLP) = public price.
            if abs(sum(nums[6:-2])-retail)>Decimal("0.02") or not Decimal("10")<=retail<=Decimal("1000"):
                raise ValueError("retail column check failed")
            rows.append(retail)
        if len(rows)!=1:
            raise ValueError("missing or ambiguous row: "+key)
        values[key]=float(rows[0])
    if values["premium"]<=values["regular"]:
        raise ValueError("unexpected gasoline ordering")
    return values

def retrieve(start,end,today):
    if not shutil.which("pdftotext"):
        raise ValueError("pdftotext unavailable")
    for idx,url in enumerate(candidates(start,end)):
        if idx>=4:
            break
        try:
            raw,final=read(url,MAX_BYTES,True)
            with tempfile.TemporaryDirectory() as tmp:
                path=pathlib.Path(tmp)/"notice.pdf"
                path.write_bytes(raw)
                proc=subprocess.run(["pdftotext","-layout","-f","1","-l","1",str(path),"-"],capture_output=True,check=True,timeout=8)
                values=parse_notice(proc.stdout.decode("utf-8"),start,end)
            return dict(valid_from=start.isoformat(),valid_until=end.isoformat(),unit="RD$ per US gallon",**values,source="MICM official weekly notice",source_url=final,official_notice_url=final,all_url="https://combustibles.do/",last_verified=today.isoformat(),note="Validated explicit weekly period and public retail column in official MICM notice. No automatic scraping of combustibles.do. Hide amounts outside validity period.")
        except (OSError,ValueError,subprocess.SubprocessError) as exc:
            print("MICM candidate rejected:",url,type(exc).__name__,str(exc)[:150])
    return None

def valid_snapshot(data,start,end):
    if not isinstance(data,dict) or (data.get("valid_from"),data.get("valid_until"))!=(start.isoformat(),end.isoformat()):
        return False
    try:
        prices=[data[k] for k in ("premium","regular","diesel_regular","glp")]
        return (all(type(v) in (int,float) and math.isfinite(v) and 10<=v<=1000 for v in prices)
                and prices[0]>prices[1] and official(data.get("official_notice_url","")))
    except (KeyError,TypeError,ValueError,OverflowError):
        return False

def refresh_snapshot(old,today,fetcher=retrieve):
    start,end=window(today)
    new=dict(old)
    staged=old.get("next_week")
    if valid_snapshot(staged,start,end):
        new={k:v for k,v in staged.items() if k!="next_week"}
    if not valid_snapshot(new,start,end):
        found=fetcher(start,end,today)
        if valid_snapshot(found,start,end):
            new=dict(found)
        else:
            print("::warning::No verified current MICM fuel notice; keeping previous dated snapshot.")
    if "next_week" in new and not valid_snapshot(new["next_week"],end+dt.timedelta(days=1),end+dt.timedelta(days=7)):
        new.pop("next_week")
    # Start looking a day earlier for holiday/early publications. An upcoming
    # notice must never replace today's still-valid prices before midnight.
    if today>=end-dt.timedelta(days=1) and valid_snapshot(new,start,end):
        next_start=end+dt.timedelta(days=1)
        next_end=next_start+dt.timedelta(days=6)
        if not valid_snapshot(new.get("next_week"),next_start,next_end):
            if valid_snapshot(staged,next_start,next_end):
                new["next_week"]=staged
            else:
                found=fetcher(next_start,next_end,today)
                if valid_snapshot(found,next_start,next_end):
                    new["next_week"]=found
                else:
                    print("::warning::Next MICM notice not yet verified; will retry.")
    return new

def main():
    today=dt.datetime.now(ZoneInfo("America/Santo_Domingo")).date()
    start,end=window(today)
    old=json.loads(OUT.read_text(encoding="utf-8"))
    new=refresh_snapshot(old,today)
    if new!=old:
        tmp=OUT.with_suffix(".tmp")
        tmp.write_text(json.dumps(new,ensure_ascii=False,indent=2)+"\n",encoding="utf-8")
        tmp.replace(OUT)
    print("Fuel snapshot:",new.get("valid_from"),new.get("valid_until"),"next:",(new.get("next_week") or {}).get("valid_from") if isinstance(new.get("next_week"),dict) else None)
    if not valid_snapshot(new,start,end):
        raise SystemExit("No verified current fuel snapshot; retry on next scheduled run.")

if __name__=="__main__":
    main()
