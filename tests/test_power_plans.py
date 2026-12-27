import datetime as dt
import pathlib
import sys
import unittest
from unittest.mock import patch, MagicMock
sys.path.insert(0,str(pathlib.Path(__file__).resolve().parents[1]/"scripts"))
from power_plans import parse_ranges, parse_explicit_rows, parse_press, discover_press_links, parse_press_window

class PowerPlansTest(unittest.TestCase):
 def test_cross_month(self):
  self.assertEqual(parse_ranges("<h2>del 28 de noviembre al 4 de diciembre 2026</h2>",dt.date(2026,11,27)),[("2026-11-28","2026-12-04")])
 def test_edesur(self):
  self.assertEqual(parse_ranges("<h2>del 21 de noviembre, 2026 al 27 de noviembre, 2026</h2>",dt.date(2026,11,27)),[("2026-11-21","2026-11-27")])
 def test_expired(self):
  self.assertEqual(parse_ranges("del 21 al 27 de noviembre 2026",dt.date(2026,11,28)),[])
 def test_invalid(self):
  self.assertEqual(parse_ranges("del 31 de noviembre al 4 de diciembre 2026",dt.date(2026,11,27)),[])
 def test_hidden(self):
  self.assertEqual(parse_ranges("<script>del 28 al 30 de noviembre 2026</script>",dt.date(2026,11,27)),[])
class ExplicitRowsTest(unittest.TestCase):
 def row(self, date="27/11/2026", circuit="HI3803", area="Higüey, Los Prados", start="09:20", end="15:20"):
  return "<table><tr>"+"".join("<td>"+v+"</td>" for v in (date,circuit,area,start,end))+"</tr></table>"
 def test_explicit(self):
  rows=parse_explicit_rows(self.row(),dt.date(2026,11,27))
  self.assertEqual(len(rows),1)
  self.assertEqual(rows[0]["circuit"],"HI3803")
  self.assertEqual(rows[0]["status"],"scheduled_not_live")
  self.assertEqual(rows[0]["start"],"09:20")
 def test_missing_date(self):
  self.assertEqual(parse_explicit_rows(self.row(date="viernes"),dt.date(2026,11,27)),[])
 def test_past(self):
  self.assertEqual(parse_explicit_rows(self.row(date="26/11/2026"),dt.date(2026,11,27)),[])
 def test_reverse_time(self):
  self.assertEqual(parse_explicit_rows(self.row(start="16:00"),dt.date(2026,11,27)),[])
 def test_invalid_circuit(self):
  self.assertEqual(parse_explicit_rows(self.row(circuit="unknown"),dt.date(2026,11,27)),[])
class PressRegression(unittest.TestCase):
 def test_higuey(self):
  # Minimal reconstructed markup using factual fields from the 26 November report.
  html='<p>EDEEste: 26 de noviembre de 2026</p><h2>Cortes de luz en <strong>Higüey</strong></h2><p>El horario previsto es de <b>9:20 a. m.</b> a <b>3:20 p. m.</b>.</p><p>En el circuito <b>HI3803</b>, la programación incluye: Los Prados.</p><p>En el circuito <b>HI3805</b>, la programación incluye: Villa Nazaret.</p><h2>Otros artículos</h2><p>En el circuito ZZ1234, la programación incluye: Otro lugar.</p>'
  rows=parse_press(html,dt.date(2026,11,26),"https://atardecer.com.do/cortes-luz-edeeste-jueves-26-noviembre-2026/")
  self.assertEqual({r["circuit"] for r in rows},{"HI3803","HI3805"})
  self.assertTrue(all(r["area"]=="Higüey" and r["start"]=="09:20" and r["end"]=="15:20" for r in rows))
  self.assertEqual(parse_press(html,dt.date(2026,11,27),"https://atardecer.com.do/"),[])
class DiscoveryTest(unittest.TestCase):
 def test_new_and_old_urls(self):
  day=dt.date(2026,12,3)
  links=['/estos-son-los-sectores-que-estaran-sin-luz-este-jueves-3-de-diciembre/','/cortes-luz-edeeste-jueves-3-diciembre-2026/','https://other.example/estos-son-los-sectores-que-estaran-sin-luz-este-jueves-3-de-diciembre/','/cortes-luz-edeeste-jueves-3-diciembre-2020/','/cortes-luz-edeeste-miercoles-2-diciembre-2026/']
  html=''.join('<a href="'+u+'">article</a>' for u in links)
  self.assertEqual(discover_press_links(html,day),['https://atardecer.com.do'+u for u in links[:2]])
 def test_deduplicates(self):
  u='/cortes-luz-edeeste-jueves-3-diciembre-2026/'
  self.assertEqual(len(discover_press_links(('<a href="'+u+'">x</a>')*3,dt.date(2026,12,3))),1)
class NewPressFormatTest(unittest.TestCase):
 def test_spanish_clock(self):
  self.assertEqual(parse_press_window("9:20 de la mañana hasta las 5:20 de la tarde"),("09:20","17:20"))
  self.assertEqual(parse_press_window("9:20 a. m. a 3:20 p. m."),("09:20","15:20"))
 def test_ambiguous_clock(self):
  for value in ("9:20 a 5:20","9:70 de la mañana a 5:20 de la tarde","9:20 de la tarde a 5:20 de la mañana"):
   self.assertIsNone(parse_press_window(value))
 def test_invalid_clock_prefix(self):
  self.assertIsNone(parse_press_window("19:20 de la mañana a 5:20 de la tarde"))
  self.assertIsNone(parse_press_window("109:20 de la mañana a 5:20 de la tarde"))
 def test_multiple_clock_ranges(self):
  self.assertIsNone(parse_press_window("9:20 a. m. a 3:20 p. m. o 10:20 a. m. a 4:20 p. m."))
 def test_without_circuit(self):
  html="<p>EDEEste: 3 de diciembre de 2026</p><h2>Cortes de luz en Boca Chica</h2><p>Sectores afectados: Sector A, Sector B. Desde las 9:20 de la mañana hasta las 3:20 de la tarde.</p>"
  rows=parse_press(html,dt.date(2026,12,3),"https://atardecer.com.do/")
  self.assertEqual(len(rows),1)
  self.assertIsNone(rows[0]["circuit"])
  self.assertEqual((rows[0]["start"],rows[0]["end"]),("09:20","15:20"))
  self.assertEqual(rows[0]["status"],"scheduled_not_live")
  self.assertEqual(parse_press(html,dt.date(2026,12,4),"https://atardecer.com.do/"),[])
 def test_no_inherited_window(self):
  html="<p>EDEEste: 3 de diciembre de 2026</p><h2>Cortes de luz en Boca Chica</h2><p>El horario previsto es de 9:20 a. m. a 3:20 p. m.</p><p>Sectores afectados: Sector A.</p>"
  self.assertEqual(parse_press(html,dt.date(2026,12,3),"https://atardecer.com.do/"),[])
class SectionPressTest(unittest.TestCase):
 def test_inline_and_same_section(self):
  html="<p>EDEEste: 3 de diciembre de 2026</p><h2>Boca Chica</h2><p>Los sectores A y B estarán sin luz desde las 9:20 de la mañana hasta las 3:20 de la tarde.</p><p>En ese mismo horario, también serán afectados los sectores C y D.</p><h2>Distrito Nacional</h2><p>En ese mismo horario, serán afectados los sectores E y F.</p>"
  rows=parse_press(html,dt.date(2026,12,3),"https://atardecer.com.do/")
  self.assertEqual([(r["area"],r["neighborhoods"],r["start"],r["end"],r["circuit"]) for r in rows],[("Boca Chica","A y B","09:20","15:20",None),("Boca Chica","C y D","09:20","15:20",None)])
 def test_unknown_heading_and_interruption(self):
  html="<p>EDEEste: 3 de diciembre de 2026</p><h2>Boca Chica</h2><p>Los sectores A y B estarán sin luz desde las 9:20 de la mañana hasta las 3:20 de la tarde.</p><p>Otro anuncio.</p><p>En ese mismo horario, serán afectados los sectores C y D.</p><h2>Otros artículos</h2><p>Los sectores X y Y estarán sin luz desde las 9:20 de la mañana hasta las 3:20 de la tarde.</p>"
  rows=parse_press(html,dt.date(2026,12,3),"https://atardecer.com.do/")
  self.assertEqual(len(rows),1)
class HeadingPressTest(unittest.TestCase):
 def test_dated_december_article_format(self):
  html=(
   "<p>Edeeste anunció trabajos para el <strong>lunes 7 de diciembre de 2026</strong>.</p>"
   "<h2>Cortes programados en Santo Domingo Norte</h2>"
   "<h3>VIME03: 9:20 a. m. a 3:20 p. m.</h3>"
   "<p>Trabajo: Mantenimiento de redes.</p><p><strong>Sectores:</strong> Vieja Habana.</p>"
   "<h2>Cortes programados en Distrito Nacional</h2>"
   "<h3>DESP03 y DESP09: 9:20 a. m. a 4:20 p. m.</h3>"
   "<p>Trabajo: Zona Colonial. Sectores: DESP03: La Altagracia. DESP09: Ciudad Colonial.</p>"
  )
  day=dt.date(2026,12,7)
  url="https://atardecer.com.do/sectores-sin-luz-edeeste-lunes-7-diciembre-2026/"
  rows=parse_press(html,day,url)
  self.assertEqual([(r["area"],r["circuit"],r["neighborhoods"],r["start"],r["end"]) for r in rows],[
   ("Santo Domingo Norte","VIME03","Vieja Habana","09:20","15:20"),
   ("Distrito Nacional","DESP03","La Altagracia","09:20","16:20"),
   ("Distrito Nacional","DESP09","Ciudad Colonial","09:20","16:20"),
  ])
  self.assertTrue(all(r["date"]=="2026-12-07" and r["status"]=="scheduled_not_live" and r["url"]==url for r in rows))
  self.assertEqual(parse_press(html,day+dt.timedelta(days=1),url),[])
  self.assertEqual(parse_press(html.replace("Edeeste","Otro proveedor"),day,url),[])
 def test_ambiguous_or_interrupted_heading_has_no_rows(self):
  prefix="<p>Edeeste: 7 de diciembre de 2026.</p><h2>Cortes programados en Santo Domingo Norte</h2>"
  a="<h3>VIME03: 9:20 a. m. a 3:20 p. m.</h3>"
  b="<h3>DESP03 y DESP09: 9:20 a. m. a 4:20 p. m.</h3>"
  for blocks in (
   a+"<h3>Otro aviso</h3><p>Sectores: Sector A.</p>",
   a+"<p>Otro anuncio.</p><p>Sectores: Sector A.</p>",
   a+"<h2>Cortes programados en Higüey</h2><p>Sectores: Sector A.</p>",
   b+"<p>Sectores: Sector A, Sector B.</p>",
   b+"<p>Sectores: DESP03: Sector A.</p>",
   "<h3>VIME03: 9:20 a 3:20</h3><p>Sectores: Sector A.</p>",
  ):
   with self.subTest(blocks=blocks):
    self.assertEqual(parse_press(prefix+blocks,dt.date(2026,12,7),"https://atardecer.com.do/"),[])
class ProsePressTest(unittest.TestCase):
 def setUp(self):
  self.day=dt.date(2026,12,8)
  self.url="https://atardecer.com.do/cortes-luz-edeeste-martes-8-diciembre-2026/"
  self.prefix="<p>Edeeste anunció trabajos para el martes 8 de diciembre de 2026.</p><h2>Distrito Nacional</h2>"
  self.initial="<p>De 9:20 a. m. a 5:20 p. m. Los trabajos del circuito CAPO01 abarcarán Ensanche Espaillat.</p>"
  self.same="<p>En ese mismo horario, el circuito CAPO02 abarca Villa Consuelo.</p>"
 def test_source_format_with_related_block(self):
  html=self.prefix+(
   "<p>De 8:20 a. m. a 4:20 p. m. Para facilitar trabajos en la Zona Colonial, Edeeste intervendrá los circuitos DESP03 y DESP09. "
   "El aviso incluye Ciudad Colonial. En el circuito DESP03, el aviso enumera La Altagracia.</p>"
   "<div class='jnews_inline_related_post'><div><h3>Relacionadas</h3></div>"
   "<p>Edeeste, 8 de diciembre de 2026: no es parte del artículo.</p></div>"
   "<p>De 9:20 a. m. a 5:20 p. m. Los trabajos del circuito CAPO01 abarcarán Ensanche Espaillat. "
   "En el circuito CAPO02, las interrupciones se prevén en Villa Consuelo.</p>"
   "<h2>Santo Domingo Este</h2>"
   "<p>De 9:20 a. m. a 3:20 p. m. En el circuito KM2405, las obras abarcarán El Mamón.</p>"
   "<p>En ese mismo horario, el circuito BRUJ01 tendrá trabajos que alcanzarán a Bella Vista.</p>"
  )
  rows=parse_press(html,self.day,self.url)
  self.assertEqual([(r["area"],r["circuit"],r["neighborhoods"],r["start"],r["end"]) for r in rows],[
   ("Distrito Nacional","DESP03","La Altagracia","08:20","16:20"),
   ("Distrito Nacional","CAPO01","Ensanche Espaillat","09:20","17:20"),
   ("Distrito Nacional","CAPO02","Villa Consuelo","09:20","17:20"),
   ("Santo Domingo Este","KM2405","El Mamón","09:20","15:20"),
   ("Santo Domingo Este","BRUJ01","Bella Vista","09:20","15:20"),
  ])
  self.assertTrue(all(r["status"]=="scheduled_not_live" and r["url"]==self.url for r in rows))
  self.assertEqual(parse_press(html,dt.date(2026,12,9),self.url),[])
 def test_inheritance_stops_at_boundaries(self):
  for block in ("<h2>Santo Domingo Este</h2>","<h3>Actualización</h3>","<p>Otro anuncio.</p>",
                "<div class='jnews_inline_related_post'><h3>Relacionadas</h3></div>"):
   with self.subTest(block=block):
    rows=parse_press(self.prefix+self.initial+block+self.same,self.day,self.url)
    self.assertEqual([r["circuit"] for r in rows],["CAPO01"])
 def test_ambiguous_prose_not_inferred(self):
  for text in (
   "De 9:20 a 5:20. Los trabajos del circuito CAPO01 abarcarán Villa Consuelo.",
   "De 9:20 a. m. a 5:20 p. m. Los trabajos del circuito CAPO01 abarcarán Villa Consuelo. CAPO02 abarca otra zona.",
   "De 8:20 a. m. a 4:20 p. m. Para facilitar trabajos en la Zona Colonial, Edeeste intervendrá los circuitos DESP03 y DESP09. El aviso incluye Ciudad Colonial.",
   "De 8:20 a. m. a 4:20 p. m. Para facilitar trabajos en la Zona Colonial, Edeeste intervendrá los circuitos DESP03 y DESP09. El aviso incluye Ciudad Colonial. En el circuito CAPO02, el aviso enumera Villa Consuelo.",
  ):
   with self.subTest(text=text):
    self.assertEqual(parse_press(self.prefix+"<p>"+text+"</p>"+self.same,self.day,self.url),[])

class InlineCircuitPressTest(unittest.TestCase):
 def setUp(self):
  self.day=dt.date(2026,12,11)
  self.url="https://atardecer.com.do/cortes-luz-edeeste-viernes-11-diciembre-2026/"
  self.prefix="<p>Edeeste programó cortes de luz para el viernes 11 de diciembre de 2026.</p><h2>Distrito Nacional</h2>"
 def test_circuit_prose_and_same_time(self):
  html=self.prefix+("<p>En el circuito CAPO01, el corte está programado de 9:20 a. m. a 5:20 p. m. en los ensanches Espaillat y Luperón. "
   "En el CAPO10, en el mismo horario, la interrupción abarcará Capotillo.</p>"
   "<p>En el circuito VIME08, en ese mismo horario, el programa incluye Altos del Parque.</p>"
   "<h2>Monte Plata</h2><p>En el circuito MP6901, en ese mismo horario, el programa incluye Barrio Lindo.</p>"
   "<p>En el circuito MP6901, la interrupción está prevista de 8:20 a. m. a 5:20 p. m. en Barrio Lindo.</p>"
   "<h2>San Pedro de Macorís</h2><p>En el circuito CONS02, de 8:20 a. m. a 2:20 p. m., el programa incluye Barrio Nuevo.</p>")
  rows=parse_press(html,self.day,self.url)
  self.assertEqual([(r["circuit"],r["start"],r["end"]) for r in rows],[("CAPO01","09:20","17:20"),("CAPO10","09:20","17:20"),("VIME08","09:20","17:20"),("MP6901","08:20","17:20"),("CONS02","08:20","14:20")])
  self.assertTrue(all(r["status"]=="scheduled_not_live" for r in rows))
 def test_clock_colon_not_a_separator(self):
  from power_plans import parse_inline_circuit_schedule
  self.assertEqual(parse_inline_circuit_schedule("En el circuito CAPO01, el corte está programado de 9:20 a. m. a 5:20 p. m. en Sector A."),("CAPO01","Sector A",("09:20","17:20")))
 def test_no_unknown_time_or_neighborhood_assignment(self):
  for value in ("En el circuito CAPO01, el corte está programado de 9:20 a 5:20 en Sector A.",
   "En el circuito CAPO01, el corte está programado de 9:20 a. m. a 5:20 p. m. en Sector A y CAPO02.",
   "En el CAPO10, en el mismo horario, la interrupción abarcará Sector A."):
   self.assertEqual(parse_press(self.prefix+"<p>"+value+"</p>",self.day,self.url),[])





class SourceDiagnosticsTest(unittest.TestCase):
 def response(self, url, body):
  response=MagicMock()
  response.__enter__.return_value=response
  response.geturl.return_value=url
  response.read.return_value=body.encode()
  return response
 def test_homepage_redirect_is_not_an_article(self):
  from power_plans import fetch_press_page, PressRedirectToHomepage
  with patch("power_plans.urllib.request.urlopen",return_value=self.response("https://atardecer.com.do/","<html>homepage</html>")):
   with self.assertRaises(PressRedirectToHomepage):
    fetch_press_page("https://atardecer.com.do/cortes-luz-edeeste-domingo-27-diciembre-2026/")
 def test_same_path_trailing_slash(self):
  from power_plans import fetch_press_page
  with patch("power_plans.urllib.request.urlopen",return_value=self.response("https://atardecer.com.do/republica/","listing")):
   self.assertEqual(fetch_press_page("https://atardecer.com.do/republica"),"listing")
 def test_no_current_plan_remains_visible(self):
  from power_plans import collect
  response=self.response("https://edenorte.com.do/interrupciones-programadas/","<p>del 14 al 18 de diciembre 2026</p>")
  with patch("power_plans.SOURCES",{"EDENORTE":"https://edenorte.com.do/interrupciones-programadas/"}), patch("power_plans.urllib.request.urlopen",return_value=response), patch("power_plans.press_schedules",return_value=([],[])):
   result=collect(dt.datetime(2026,12,27,15))
  self.assertEqual(result["items"],[])
  self.assertEqual(result["schedules"],[])
  self.assertEqual(result["errors"],[{"source":"EDENORTE","error":"NoCurrentDatedPlan"}])

if __name__=="__main__": unittest.main()
