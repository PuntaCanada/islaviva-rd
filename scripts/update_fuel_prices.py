#!/usr/bin/env python3
"""Read only dated official MICM notices; never extend expired prices or scrape aggregators."""
import datetime as dt
import json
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
    try:
        raw,_=read(INDEX,2_000_000)
        p=Links()
        p.feed(raw.decode("utf-8"))
        # Bounded candidates for changed names and month/year transitions.
        for url in dict.fromkeys(p.links):
            path=normalize(urllib.parse.unquote(urllib.parse.urlsplit(url).path))
            if url != direct and re.search(r"aviso|combustible",path) and (f"/{start.year}/{start.month:02d}/" in path or f"/{end.year}/{end.month:02d}/" in path):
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

def main():
    today=dt.datetime.now(ZoneInfo("America/Santo_Domingo")).date()
    start,end=window(today)
    old=json.loads(OUT.read_text(encoding="utf-8"))
    new=dict(old)
    # Promote a previously verified next-week snapshot at the local date boundary.
    staged=old.get("next_week")
    if isinstance(staged,dict) and staged.get("valid_from")==start.isoformat() and staged.get("valid_until")==end.isoformat():
        new=dict(staged)
    if (new.get("valid_from"),new.get("valid_until"))!=(start.isoformat(),end.isoformat()):
        found=retrieve(start,end,today)
        if found:
            new=found
        else:
            print("::warning::No verified current MICM fuel notice; keeping previous dated snapshot.")
    # Prefetch on Friday only; never show upcoming values before their start.
    if today==end and new.get("valid_until")==end.isoformat():
        next_start=end+dt.timedelta(days=1)
        next_end=next_start+dt.timedelta(days=6)
        if new.get("next_week",{}).get("valid_from")!=next_start.isoformat():
            found=retrieve(next_start,next_end,today)
            if found:
                new["next_week"]=found
            else:
                print("::warning::Next MICM notice not yet verified; will retry.")
    if new!=old:
        tmp=OUT.with_suffix(".tmp")
        tmp.write_text(json.dumps(new,ensure_ascii=False,indent=2)+"\n",encoding="utf-8")
        tmp.replace(OUT)
    print("Fuel snapshot:",new.get("valid_from"),new.get("valid_until"),"next:",new.get("next_week",{}).get("valid_from"))
    if (new.get("valid_from"),new.get("valid_until"))!=(start.isoformat(),end.isoformat()):
        raise SystemExit("No verified current fuel snapshot; retry on next scheduled run.")

if __name__=="__main__":
    main()
