import datetime as dt
import pathlib
import sys
import unittest
sys.path.insert(0,str(pathlib.Path(__file__).resolve().parents[1]/"scripts"))
from update_fuel_prices import parse_notice, window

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
