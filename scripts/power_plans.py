"""Import dated official maintenance plan references, not live outages."""
import datetime as dt
import re
import urllib.request
from html.parser import HTMLParser
from urllib.parse import urlsplit
from news_quality import normalize

SOURCES = {
 "EDENORTE": "https://edenorte.com.do/interrupciones-programadas/",
 "EDESUR": "https://www.edesur.com.do/enlaces-empresa/mantenimientos-programados/",
}
MONTHS = dict(zip("enero febrero marzo abril mayo junio julio agosto septiembre octubre noviembre diciembre".split(), range(1,13)))
class Page(HTMLParser):
 def __init__(self):
  super().__init__(convert_charrefs=True)
  self.parts=[]
  self.hidden=0
 def handle_starttag(self, tag, attrs):
  if tag in ("script","style"): self.hidden+=1
 def handle_endtag(self, tag):
  if tag in ("script","style"): self.hidden=max(0,self.hidden-1)
 def handle_data(self, data):
  if not self.hidden: self.parts.append(data)

def parse_ranges(html, today):
 page=Page()
 page.feed(html)
 text=normalize(" ".join(page.parts))
 months="|".join(MONTHS)
 pattern=rf"(?:del? )?(\d{{1,2}})(?: de ({months}))?(?:,? (20\d{{2}}))? al (\d{{1,2}}) de ({months})(?:,? (20\d{{2}}))"
 result=set()
 for a,m,y,b,n,z in re.findall(pattern,text):
  try:
   if not z: continue
   end=dt.date(int(z),MONTHS[n],int(b))
   start=dt.date(int(y or z),MONTHS[m or n],int(a))
   if not y and start>end and m: start=start.replace(year=start.year-1)
   if 0 <= (end-start).days <= 14 and start <= today+dt.timedelta(days=14) and end>=today:
    result.add((start.isoformat(),end.isoformat()))
  except ValueError: continue
 return sorted(result)

def collect(now):
 today=(now-dt.timedelta(hours=4)).date()
 plans=[]; errors=[]; schedules=[]
 for provider,url in SOURCES.items():
  try:
   req=urllib.request.Request(url,headers={"User-Agent":"IslaVivaRD/1.0","Accept":"text/html"})
   with urllib.request.urlopen(req,timeout=12) as response:
    if urlsplit(response.geturl()).hostname != urlsplit(url).hostname: raise ValueError("unexpected redirect")
    raw=response.read(2000001)
    if len(raw)>2000000: raise ValueError("oversized response")
    html=raw.decode("utf-8")
    ranges=parse_ranges(html,today)
    rows=parse_explicit_rows(html,today)
   for row in rows:
    row.update(source=provider,url=url,checked=now.isoformat())
    schedules.append(row)
   if not ranges and not rows: raise ValueError("no current dated plan recognized")
   for start,end in ranges:
    plans.append({"source":provider,"url":url,"start_date":start,"end_date":end,"status":"plan_reference_not_live","checked":now.isoformat()})
  except (OSError,ValueError) as exc:
   errors.append({"source":provider,"error":type(exc).__name__})
 press, press_errors=press_schedules(today)
 schedules.extend(press)
 errors.extend(press_errors)
 return {"items":plans,"schedules":schedules,"errors":errors,"checked":now.isoformat()}

def parse_explicit_rows(html, today):
 """Accept only self-contained table rows with explicit date, circuit and times.
 Never propagate a weekly header date to individual outages."""
 class Rows(HTMLParser):
  def __init__(self):
   super().__init__(convert_charrefs=True)
   self.row=None; self.cell=None; self.rows=[]
  def handle_starttag(self,tag,attrs):
   if tag=="tr": self.row=[]
   if tag in ("td","th") and self.row is not None: self.cell=[]
  def handle_data(self,data):
   if self.cell is not None: self.cell.append(data)
  def handle_endtag(self,tag):
   if tag in ("td","th") and self.cell is not None and self.row is not None:
    self.row.append(" ".join(" ".join(self.cell).split())); self.cell=None
   if tag=="tr" and self.row is not None:
    self.rows.append(self.row); self.row=None; self.cell=None
 parser=Rows(); parser.feed(html)
 results=[]
 for cells in parser.rows:
  if len(cells)!=5: continue
  date,circuit,area,start,end=cells
  if not re.fullmatch(r"\d{2}/\d{2}/20\d{2}|\d{4}-\d{2}-\d{2}",date): continue
  if not re.fullmatch(r"[A-Z]{2,5}\d{3,6}",circuit): continue
  if not area or len(area)>500: continue
  if not all(re.fullmatch(r"(?:[01]\d|2[0-3]):[0-5]\d",v) for v in (start,end)): continue
  try:
   day=dt.datetime.strptime(date,"%d/%m/%Y").date() if "/" in date else dt.date.fromisoformat(date)
  except ValueError: continue
  if not today<=day<=today+dt.timedelta(days=14) or start>=end: continue
  results.append({"date":day.isoformat(),"circuit":circuit,"area":area,"start":start,"end":end,"timezone":"America/Santo_Domingo","status":"scheduled_not_live"})
 return results

def parse_press(html, day, url):
 """Extract only explicit circuit paragraphs beneath dated locality headings."""
 class Blocks(HTMLParser):
  def __init__(self):
   super().__init__(convert_charrefs=True); self.tag=None; self.parts=[]; self.blocks=[]
  def handle_starttag(self,tag,attrs):
   if tag in ("h1","h2","h3","p"):
    self.tag=tag; self.parts=[]
  def handle_data(self,data):
   if self.tag: self.parts.append(data)
  def handle_endtag(self,tag):
   if tag==self.tag:
    self.blocks.append((tag," ".join("".join(self.parts).split()))); self.tag=None
 parser=Blocks(); parser.feed(html)
 date=f"{day.day} de {list(MONTHS)[day.month-1]} de {day.year}"
 if not any(date in normalize(v) for tag,v in parser.blocks if tag=="p" and "edeeste" in normalize(v)): return []
 rows=[]; area=None; window=None
 def clock(value,part):
  h,m=map(int,value.split(":"))
  if not 1<=h<=12 or not 0<=m<=59: raise ValueError()
  return f"{h%12+(12 if part.lower()=='p' else 0):02d}:{m:02d}"
 for tag,value in parser.blocks:
  if tag.startswith("h"):
   heading=re.fullmatch(r"Cortes de luz en (.{1,100})",value,re.I)
   area=heading.group(1) if heading else None; window=None
   continue
  if not area: continue
  times=re.fullmatch(r"El horario previsto es de (\d{1,2}:\d{2})\s*([ap])\.?\s*m\.?\s+a\s+(\d{1,2}:\d{2})\s*([ap])\.?\s*m\.?\.?",value,re.I)
  if times:
   a,ap,b,bp=times.groups()
   try:
    start,end=clock(a,ap),clock(b,bp)
    window=(start,end) if start<end else None
   except ValueError: window=None
   continue
  circuit=re.fullmatch(r"En el circuito ([A-Z]{2,5}\d{2,6}),\s*la programación incluye:\s*(.{1,3000})",value,re.I)
  if circuit and window:
   code,places=circuit.groups()
   rows.append(dict(date=day.isoformat(),circuit=code.upper(),area=area,neighborhoods=places.rstrip("."),start=window[0],end=window[1],timezone="America/Santo_Domingo",status="scheduled_not_live",source="Atardecer (EDEEste)",url=url))
 return rows

def discover_press_links(html, day):
 """Only follow same-origin article links matching the requested calendar day."""
 from urllib.parse import urljoin
 class Links(HTMLParser):
  def __init__(self):
   super().__init__(convert_charrefs=True); self.links=[]
  def handle_starttag(self,tag,attrs):
   if tag=="a":
    href=dict(attrs).get("href")
    if href: self.links.append(href)
 parser=Links(); parser.feed(html)
 month=list(MONTHS)[day.month-1]
 weekday="lunes martes miercoles jueves viernes sabado domingo".split()[day.weekday()]
 pattern=rf"(?:^|-)({weekday})-{day.day}(?:-de)?-{month}(?:-(20\d{{2}}))?(?:/|$)"
 result=[]
 for href in parser.links:
  try:
   u=urlsplit(urljoin("https://atardecer.com.do/",href))
   if u.scheme!="https" or u.netloc!="atardecer.com.do" or u.query or u.fragment: continue
   if not re.search(r"cortes-luz-edeeste|sectores.*sin-luz",u.path): continue
   m=re.search(pattern,u.path)
   if not m or (m.group(2) and int(m.group(2))!=day.year): continue
   url=u.geturl()
   if url not in result: result.append(url)
  except ValueError: continue
 return result[:4]

def fetch_press_page(url):
 req=urllib.request.Request(url,headers={"User-Agent":"IslaVivaRD/1.0"})
 with urllib.request.urlopen(req,timeout=8) as response:
  final=urlsplit(response.geturl())
  if final.scheme!="https" or final.netloc!="atardecer.com.do": raise ValueError("redirect")
  raw=response.read(2000001)
  if len(raw)>2000000: raise ValueError("size")
 return raw.decode("utf-8")

def press_schedules(today):
 rows=[]; errors=[]; listings=[]
 weekdays="lunes martes miercoles jueves viernes sabado domingo".split()
 for listing in ("https://atardecer.com.do/","https://atardecer.com.do/republica/"):
  try: listings.append(fetch_press_page(listing))
  except (OSError,ValueError) as exc: errors.append({"source":listing,"error":type(exc).__name__})
 for offset in (0,1,2):
  day=today-dt.timedelta(days=offset)
  old=f"https://atardecer.com.do/cortes-luz-edeeste-{weekdays[day.weekday()]}-{day.day}-{list(MONTHS)[day.month-1]}-{day.year}/"
  candidates=list(dict.fromkeys([url for html in listings for url in discover_press_links(html,day)] + [old]))[:4]
  for url in candidates:
   try:
    parsed=parse_press(fetch_press_page(url),day,url)
    if not parsed: errors.append({"source":url,"error":"NoRecognizedCircuitRows"}); continue
    rows.extend(parsed)
    break
   except (OSError,ValueError) as exc: errors.append({"source":url,"error":type(exc).__name__})
 return rows,errors
