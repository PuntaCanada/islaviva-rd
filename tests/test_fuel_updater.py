import datetime as dt
import pathlib
import sys
import unittest
from unittest.mock import patch
sys.path.insert(0,str(pathlib.Path(__file__).resolve().parents[1]/"scripts"))
from update_fuel_prices import parse_notice, window, refresh_snapshot, valid_snapshot, candidates

# Representative layout based on the 12–18 Dec 2026 MICM notice;
# synthetic pdftotext-style spacing, not a live PDF extraction.
FIXTURE = """MICM
sábado doce (12) al día viernes dieciocho (18) de diciembre de dos mil veintiséis (2026)
PRECIO OFICIAL A PAGAR POR EL PUBLICO
Gasolina Premium  210.44 71.85 33.67 16.59 28.07 6.68 367.30 (5.20) 362.10 0.00
Gasolina Regular  179.16 63.83 28.67 16.59 27.67 6.68 322.60 (5.10) 317.50 0.00
Gasoil Regular  173.13 28.06 27.70 14.28 24.35 6.68 274.20 (3.40) 270.80 0.00
Gas Licuado de Petróleo (GLP) **  83.71 0.00 13.40 11.71 18.90 6.68 134.40 0.00 0.80 135.20 0.00
"""
class FuelUpdaterTests(unittest.TestCase):
    def setUp(self):
        self.start=dt.date(2026,12,12)
        self.end=dt.date(2026,12,18)
    def test_public_retail_not_pre_adjustment(self):
        self.assertEqual(parse_notice(FIXTURE,self.start,self.end),dict(premium=362.10,regular=317.50,diesel_regular=270.80,glp=135.20))
    def test_wrong_week_rejected(self):
        with self.assertRaises(ValueError):
            parse_notice(FIXTURE,self.start+dt.timedelta(days=7),self.end+dt.timedelta(days=7))
    def test_ambiguous_or_malformed_rejected(self):
        for bad in (FIXTURE.replace("317.50","999.00"),FIXTURE+FIXTURE.splitlines()[3],FIXTURE.replace("PRECIO OFICIAL A PAGAR","OTRO PRECIO")):
            with self.assertRaises(ValueError):
                parse_notice(bad,self.start,self.end)
    def test_week_boundaries(self):
        self.assertEqual(window(self.end),(self.start,self.end))
        self.assertEqual(window(self.end+dt.timedelta(days=1)),(self.start+dt.timedelta(days=7),self.end+dt.timedelta(days=7)))

class FuelDiscoveryTests(unittest.TestCase):
    def test_january_notice_in_december_uploads(self):
        start,end=dt.date(2027,1,2),dt.date(2027,1,8)
        exact="https://micm.gob.do/wp-content/uploads/2026/12/AVISO-PRE.-SEM.CORTE-02-08-ENERO-2027.pdf"
        different="https://micm.gob.do/wp-content/uploads/2026/12/AVISO-02-08-ENE-2027-revised.pdf"
        html=f'<a href="{exact}">notice</a><a href="{different}">revised</a><a href="https://other.example/wp-content/uploads/2026/12/AVISO.pdf">foreign</a>'
        with patch("update_fuel_prices.read",return_value=(html.encode(),"https://micm.gob.do/")):
            urls=list(candidates(start,end))
        self.assertEqual(urls[1],exact)
        self.assertEqual(urls.count(exact),1)
        self.assertIn(different,urls[:4])
        self.assertTrue(all(u.startswith("https://micm.gob.do/") for u in urls))
    def test_ordinary_week_not_guessed_in_previous_month(self):
        with patch("update_fuel_prices.read",return_value=(b"","https://micm.gob.do/")):
            urls=list(candidates(dt.date(2027,1,9),dt.date(2027,1,15)))
        self.assertEqual(len(urls),1)

class FuelRefreshTests(unittest.TestCase):
    start=dt.date(2026,12,12)
    end=dt.date(2026,12,18)
    def snapshot(self,start):
        return dict(valid_from=start.isoformat(),valid_until=(start+dt.timedelta(days=6)).isoformat(),premium=362.1,regular=317.5,diesel_regular=270.8,glp=135.2,official_notice_url="https://micm.gob.do/wp-content/uploads/notice.pdf")
    def test_prefetch_thursday_and_keep_current(self):
        old=self.snapshot(self.start)
        calls=[]
        def fetch(start,end,today):
            calls.append((start,end))
            return self.snapshot(start)
        result=refresh_snapshot(old,self.end-dt.timedelta(days=1),fetch)
        self.assertEqual(result["valid_from"],old["valid_from"])
        self.assertEqual(result["next_week"]["valid_from"],"2026-12-19")
        self.assertEqual(calls,[(dt.date(2026,12,19),dt.date(2026,12,25))])
        self.assertNotIn("next_week",old)
    def test_prefetched_snapshot_promotes_on_saturday_without_network(self):
        old=self.snapshot(self.start)
        old["next_week"]=self.snapshot(self.end+dt.timedelta(days=1))
        def unexpected(*args): self.fail("network not needed")
        self.assertEqual(refresh_snapshot(old,self.end+dt.timedelta(days=1),unexpected),old["next_week"])
    def test_missing_notice_keeps_original_dates_and_retries(self):
        old=self.snapshot(self.start)
        calls=[]
        def unavailable(*args): calls.append(args); return None
        self.assertEqual(refresh_snapshot(old,self.end,unavailable),old)
        self.assertEqual(refresh_snapshot(old,self.end+dt.timedelta(days=1),unavailable),old)
        self.assertEqual(len(calls),2)
        self.assertFalse(valid_snapshot(old,self.end+dt.timedelta(days=1),self.end+dt.timedelta(days=7)))
    def test_corrupt_stage_is_not_promoted(self):
        old=self.snapshot(self.start)
        next_start=self.end+dt.timedelta(days=1)
        old["next_week"]=self.snapshot(next_start)
        old["next_week"]["regular"]=float("nan")
        result=refresh_snapshot(old,next_start,lambda *args:self.snapshot(next_start))
        self.assertEqual(result,self.snapshot(next_start))
    def test_valid_existing_stage_avoids_duplicate_fetch(self):
        old=self.snapshot(self.start)
        old["next_week"]=self.snapshot(self.end+dt.timedelta(days=1))
        def unexpected(*args): self.fail("network not needed")
        self.assertEqual(refresh_snapshot(old,self.end,unexpected),old)
    def test_wrong_week_from_fetcher_is_rejected(self):
        old=self.snapshot(self.start)
        self.assertEqual(refresh_snapshot(old,self.end,lambda *args:old),old)
    def test_ordinary_day_without_expiry_needs_no_network(self):
        old=self.snapshot(self.start)
        def unexpected(*args): self.fail("network not needed")
        self.assertEqual(refresh_snapshot(old,self.start+dt.timedelta(days=2),unexpected),old)
    def test_invalid_staged_prices_removed_if_network_unavailable(self):
        old=self.snapshot(self.start)
        next_start=self.end+dt.timedelta(days=1)
        old["next_week"]=self.snapshot(next_start)
        old["next_week"]["official_notice_url"]="https://other.example/notice.pdf"
        result=refresh_snapshot(old,next_start,lambda *args:None)
        self.assertNotIn("next_week",result)
        self.assertEqual(result["valid_until"],self.end.isoformat())
