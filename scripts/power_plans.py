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
class NoCurrentDatedPlan(ValueError):
 pass

class PressRedirectToHomepage(ValueError):
 pass

class UnexpectedPressRedirect(ValueError):
 pass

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
   if not ranges and not rows: raise NoCurrentDatedPlan("no current dated plan recognized")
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

def parse_press_window(value):
 """Recognize explicitly qualified Spanish clock ranges, never infer AM/PM."""
 part=r"(a\.?\s*m\.?|p\.?\s*m\.?|de la mañana|de la tarde|de la noche)"
 clock=r"(?<![\d:])(\d{1,2}:\d{2})\s*"+part+r"(?!\w)"
 matches=list(re.finditer(clock+r"\s*(?:a|hasta|–|—|-)\s*(?:las\s+)?"+clock,value,re.I))
 if len(matches)!=1: return None
 m=matches[0]
 def convert(raw,period):
  h,minute=map(int,raw.split(":"))
  if not 1<=h<=12 or not 0<=minute<=59: raise ValueError()
  pm=normalize(period) in ("de la tarde","de la noche","p m","pm")
  return f"{h%12+12*pm:02d}:{minute:02d}"
 try:
  start,end=convert(m[1],m[2]),convert(m[3],m[4])
  return (start,end) if start<end else None
 except ValueError: return None

# Atardecer also publishes a prose format with a leading clock range followed by
# individually attributed circuits. Never copy a shared sector list to each circuit.
_PRESS_CODE = r"[A-Z]{2,5}\d{2,6}"
_PROSE_TIME = re.compile(r"De (\d{1,2}:\d{2} [ap]\. m\. a \d{1,2}:\d{2} [ap]\. m\.) (.{1,6000})",re.I)
_PROSE_SAME = re.compile(r"En ese mismo horario,\s*(.{1,3000})",re.I)

def parse_prose_circuits(body):
 group=re.match(
  rf"Para facilitar trabajos en [^.]+, Edeeste intervendrá los circuitos ({_PRESS_CODE}(?:, {_PRESS_CODE})*(?: y {_PRESS_CODE}))\."
  r"\s+El aviso incluye [^.]+\.\s+",
  body,re.I)
 allowed=set(re.findall(_PRESS_CODE,group[1].upper())) if group else None
 if group:
  body=body[group.end():]
 clauses=re.split(r"\.\s+(?=En el circuito |Los trabajos del circuito |El mantenimiento del circuito )",body,flags=re.I)
 rows=[]
 for clause in clauses:
  match=re.fullmatch(
   rf"(?:En el circuito ({_PRESS_CODE}),\s*(?:el aviso enumera|las interrupciones se prevén en|las obras abarcarán|los sectores incluidos son)\s+"
   rf"|(?:Los trabajos|El mantenimiento) del circuito ({_PRESS_CODE})\s+(?:abarcarán|incluye)\s+"
   rf"|el circuito ({_PRESS_CODE})\s+(?:tendrá trabajos que alcanzarán a|abarca)\s+)"
   r"(.{1,3000})",clause,re.I)
  if not match:
   return []
  code=next(v for v in match.groups()[:3] if v).upper()
  places=match[4].strip().rstrip(".")
  # Reject empty lists, hidden circuit/time changes and repeated circuit codes.
  if (not places or re.search(_PRESS_CODE,places) or re.search(r"\d{1,2}:\d{2}",places)
      or (allowed is not None and code not in allowed) or any(row[0]==code for row in rows)):
   return []
  rows.append((code,places))
 return rows


def parse_inline_circuit_schedule(value, inherited=None):
 """Recognize explicitly dated section prose; never inherit across an unknown clause."""
 explicit = re.fullmatch(
  rf"(?:(?:En el circuito )?({_PRESS_CODE}),\s*(?:(?:el corte está programado|la interrupción está prevista)\s+)?de\s+(.{{1,100}}?)(?:\s+en\s+|,\s*el programa incluye\s+|:\s+)(.{{1,3000}}))",
  value,re.I)
 same = re.fullmatch(
  rf"En el (?:circuito )?({_PRESS_CODE}),\s*en (?:ese|el) mismo horario,\s*(?:la interrupción abarcará|el programa incluye)\s+(.{{1,3000}})",
  value,re.I)
 if explicit:
  code,times,places=explicit[1].upper(),parse_press_window(explicit[2]),explicit[3]
 elif same and inherited:
  code,times,places=same[1].upper(),inherited,same[2]
 else:
  return None
 if not times or re.search(_PRESS_CODE,places) or re.search(r"\d{1,2}:\d{2}",places):
  return None
 return code,places.strip().rstrip("."),times

def parse_press(html, day, url):
 """Extract dated, explicit circuit or locality schedules, not live outages."""
 class Blocks(HTMLParser):
  def __init__(self):
   super().__init__(convert_charrefs=True); self.tag=None; self.parts=[]; self.blocks=[]; self.related=0
  def handle_starttag(self,tag,attrs):
   if self.related:
    if tag=="div": self.related+=1
    return
   if tag=="div" and "jnews_inline_related_post" in (dict(attrs).get("class") or "").split():
    self.related=1
    self.blocks.append(("p",""))  # Break time inheritance, not the municipality.
    return
   if tag in ("h1","h2","h3","p"):
    self.tag=tag; self.parts=[]
  def handle_data(self,data):
   if self.tag and not self.related: self.parts.append(data)
  def handle_endtag(self,tag):
   if self.related:
    if tag=="div": self.related-=1
    return
   if tag==self.tag:
    self.blocks.append((tag," ".join("".join(self.parts).split()))); self.tag=None
 parser=Blocks(); parser.feed(html)
 date=f"{day.day} de {list(MONTHS)[day.month-1]} de {day.year}"
 if not any(date in normalize(v) for tag,v in parser.blocks if tag=="p" and "edeeste" in normalize(v)): return []
 rows=[]; area=None; window=None; heading_section=False; pending=None
 prose_area=False; prose_time=None
 code_pattern=_PRESS_CODE
 def emit(code,places,times):
  rows.append(dict(date=day.isoformat(),circuit=code,area=area,neighborhoods=places.rstrip("."),start=times[0],end=times[1],timezone="America/Santo_Domingo",status="scheduled_not_live",source="Atardecer (EDEEste)",url=url))
 for tag,value in parser.blocks:
  if tag.startswith("h"):
   pending=None
   window=None
   prose_area=False; prose_time=None
   if tag=="h3" and heading_section:
    circuit_heading=re.fullmatch(
     rf"({code_pattern}(?:\s*(?:,|y)\s*{code_pattern})*)(?:\s+\([^():]{{1,80}}\))?:\s*(.{{1,200}})",
     value)
    if circuit_heading:
     codes=re.findall(code_pattern,circuit_heading[1])
     times=parse_press_window(circuit_heading[2])
     if times and len(codes)==len(set(codes)):
      pending=(codes,times,False)
    continue
   heading_section=False
   heading=re.fullmatch(r"(?:Cortes de luz en|Sectores afectados en) (.{1,100})",value,re.I)
   plain=value.rstrip(":").strip()
   known={"distrito nacional","santo domingo norte","santo domingo este","santo domingo oeste","boca chica","san pedro de macoris","la romana","higuey","el seibo","hato mayor","punta cana","bavaro","veron","guerra","san antonio de guerra","la altagracia","monte plata"}
   prose_area=tag=="h2" and normalize(plain) in known
   program=re.fullmatch(r"Cortes programados en (.{1,100})",plain,re.I) if tag=="h2" else None
   if program and normalize(program[1]) in known:
    area=program[1]
    heading_section=True
   else:
    area=heading.group(1).rstrip(":") if heading else plain if tag in ("h2","h3") and normalize(plain) in known else None
   continue
  if not area: continue
  if heading_section:
   if pending:
    codes,times,work_seen=pending
    pending=None
    sectors=re.fullmatch(r"(?:Trabajo:\s*[^.]{1,200}\.\s*)?Sectores:\s*(.{1,6000})",value,re.I)
    if sectors:
     parts=re.split(rf"(?<!\w)({code_pattern}):\s*",sectors[1])
     if len(codes)==1 and len(parts)==1:
      emit(codes[0],parts[0],times)
     elif (not parts[0].strip() and parts[1::2]==codes
           and all(0<len(part.strip().rstrip("."))<=3000 for part in parts[2::2])):
      for code,places in zip(codes,parts[2::2]):
       emit(code,places.strip(),times)
    elif not work_seen and re.fullmatch(r"Trabajo:\s*[^.]{1,200}\.?",value,re.I):
     pending=(codes,times,True)
   continue
  if prose_area:
   # Observed 11 Dec 2026: separate circuit-specific sentences, with
   # explicit same-time references within the same locality.
   clauses=re.split(r"\.\s+(?=En el (?:circuito )?[A-Z]{2,5}\d{2,6},)",value)
   inline_rows=[]; inline_window=prose_time
   for clause in clauses:
    parsed=parse_inline_circuit_schedule(clause,inline_window)
    if not parsed:
     inline_rows=[]
     break
    inline_rows.append(parsed)
    inline_window=parsed[2]
   if inline_rows and len({r[0] for r in inline_rows})==len(inline_rows):
    for code,places,times in inline_rows:
     emit(code,places,times)
    prose_time=inline_window
    window=None
    continue
   explicit=_PROSE_TIME.fullmatch(value)
   same_time=_PROSE_SAME.fullmatch(value) if prose_time else None
   times=parse_press_window(explicit[1]) if explicit else prose_time if same_time else None
   prose_time=None
   if explicit or same_time:
    circuits=parse_prose_circuits(explicit[2] if explicit else same_time[1]) if times else []
    for code,places in circuits:
     emit(code,places,times)
    # A single adjacent, explicit same-time reference is supported.
    if explicit and circuits: prose_time=times
    window=None
    continue
  if re.match(r"El horario previsto es de\b",value,re.I):
   window=parse_press_window(value)
   continue
  circuit=re.fullmatch(r"En el circuito ([A-Z]{2,5}\d{2,6}),\s*la programación incluye:\s*(.{1,3000})",value,re.I)
  if circuit and window:
   emit(circuit[1].upper(),circuit[2],window)
   continue
  # Only accept a self-contained explicitly labelled locality list and time range.
  # Do not carry an unrelated paragraph's time into a circuit-free row.
  locality=re.fullmatch(r"(?:Los sectores afectados son|Los sectores afectados serán|Sectores afectados):\s*(.{1,2000}?)\.\s*(?:El horario previsto es de|Desde las|De las)\s+(.{1,200})",value,re.I)
  if locality:
   times=parse_press_window(locality[2])
   if times:
    emit(None,locality[1],times)
    window=times
   else: window=None
   continue
  # Only extract named sectors from a self-contained, explicit schedule sentence.
  inline=re.fullmatch(r"(?:En (?:los sectores |las comunidades )?|Los sectores )(.{1,1000}?)\s+(?:estarán sin (?:luz|energía eléctrica)|serán afectados|tendrán interrupciones|no tendrán electricidad)\s+(?:desde las|de las|de)\s+(.{1,200})",value,re.I)
  if inline:
   window=parse_press_window(inline[2])
   if window: emit(None,inline[1],window)
   continue
  same=re.fullmatch(r"En ese mismo horario,\s*(?:también\s+)?(?:serán afectados|estarán sin (?:luz|energía eléctrica)|se verán afectados)\s+(?:los sectores\s+|las comunidades\s+)?(.{1,1000})",value,re.I)
  if same and window and not re.search(r"\d{1,2}:\d{2}",same[1]):
   emit(None,same[1],window)
   continue
  # Unrecognized paragraphs break implicit time references.
  window=None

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
  if final.scheme!="https" or final.netloc!="atardecer.com.do": raise UnexpectedPressRedirect("unexpected host")
  requested=urlsplit(url)
  if final.path.rstrip("/") != requested.path.rstrip("/"):
   if not final.path.rstrip("/"): raise PressRedirectToHomepage("source redirected to homepage")
   raise UnexpectedPressRedirect("unexpected path")
  raw=response.read(2000001)
  if len(raw)>2000000: raise ValueError("size")
 return raw.decode("utf-8")

def press_schedules(today):
 rows=[]; errors=[]; listings=[]
 weekdays="lunes martes miercoles jueves viernes sabado domingo".split()
 for listing in ("https://atardecer.com.do/economia/electricidad/","https://atardecer.com.do/republica/"):
  try: listings.append(fetch_press_page(listing))
  except (OSError,ValueError) as exc: errors.append({"source":listing,"error":type(exc).__name__})
 for offset in (-1,0,1,2):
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
