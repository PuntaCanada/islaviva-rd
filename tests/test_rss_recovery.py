import pathlib
import sys
import unittest
sys.path.insert(0, str(pathlib.Path(__file__).resolve().parents[1] / 'scripts'))
from rss_recovery import recover, parse_feed, AlternateFeeds

D = 'example.org'
OLD = 'https://example.org/old/feed/'
PAGE = 'https://example.org/news/'
NEW = 'https://example.org/rss.xml'
RSS = b'<rss><channel><item><link>https://example.org/story</link><pubDate>Sat, 12 Dec 2026 10:00:00 GMT</pubDate></item></channel></rss>'


class RecoveryTests(unittest.TestCase):
    def test_direct_and_discovery(self):
        self.assertEqual(recover(OLD, D, PAGE, lambda url, d: (RSS, url))[1], OLD)
        calls = []
        def read(url, domain):
            calls.append(url)
            if url == OLD:
                return b'<html>not RSS</html>', url
            if url == PAGE:
                return b'<link rel="alternate" type="application/rss+xml" href="/rss.xml">', url
            return RSS, url
        self.assertEqual(recover(OLD, D, PAGE, read)[1], NEW)
        self.assertEqual(calls, [OLD, PAGE, NEW])

    def test_invalid_feeds(self):
        for bad in (b'<html/>', b'<rss><channel/></rss>', RSS.replace(b'example.org/story', b'other.org/story'), RSS.replace(b'Sat, 12 Dec 2026 10:00:00 GMT', b'unknown')):
            with self.assertRaises((ValueError, SyntaxError)):
                parse_feed(bad, D)

    def test_only_advertised_same_host(self):
        p = AlternateFeeds(PAGE, D)
        p.feed('<link rel="alternate" type="application/rss+xml" href="https://other.org/rss"><link rel="alternate" type="application/atom+xml" href="/atom"><link rel="alternate" type="application/rss+xml" href="/rss.xml">')
        self.assertEqual(p.urls, [NEW])

    def test_fallback_failure(self):
        with self.assertRaises(ValueError):
            recover(OLD, D, PAGE, lambda url, d: (b'<html/>', url))


class ImportSafetyTests(unittest.TestCase):
    def test_empty_successful_xml_preserves_previous_import(self):
        import json, os, runpy, shutil, tempfile
        import xml.etree.ElementTree as ET
        from unittest.mock import patch
        import refresh_parallel, pilot_archive
        root = pathlib.Path(__file__).resolve().parents[1]
        previous = json.loads((root / "data/news.json").read_text())
        empty = ET.fromstring("<rss><channel><item><title>Old</title></item></channel></rss>")
        with tempfile.TemporaryDirectory() as directory:
            target = pathlib.Path(directory)
            (target / "scripts").mkdir()
            (target / "data").mkdir()
            shutil.copyfile(root / "scripts/update_news.py", target / "scripts/update_news.py")
            snapshot = target / "data/news.json"
            snapshot.write_text(json.dumps(previous))
            with patch.dict(os.environ, {"AZURE_TRANSLATOR_KEY": ""}), patch.object(
                refresh_parallel, "grouped_map", lambda records,*args,**kwargs: [(empty,None)]*len(records)
            ), patch.object(pilot_archive,"fetch_pilot",return_value=[]), patch.object(pilot_archive,"fetch_rotation",return_value=[]):
                runpy.run_path(str(target / "scripts/update_news.py"))
            result = json.loads(snapshot.read_text())
            self.assertEqual(result["updated"],previous["updated"])
            self.assertEqual(result["items"],previous["items"])
            self.assertEqual(result["source_status"],"no_recent_articles")
            self.assertEqual(result["source_diagnostics"]["feeds_successful"],0)
            self.assertEqual(result["source_diagnostics"]["feeds_reachable"],18)


class TranslationOutageTests(unittest.TestCase):
    def test_http_failure_defers_remaining_batches_and_preserves_news(self):
        import datetime as dt
        import email.utils
        import json
        import os
        import runpy
        import shutil
        import tempfile
        import urllib.error
        import urllib.request
        import xml.etree.ElementTree as ET
        from unittest.mock import patch
        import refresh_parallel, pilot_archive

        root = pathlib.Path(__file__).resolve().parents[1]
        now = dt.datetime.now(dt.timezone.utc)
        title = "Reabren carretera tras finalizar obras de pavimentación"
        preview = "Las autoridades informaron que la carretera ya está abierta al tránsito."
        link = "https://diariolibre.com/noticias/example-road"
        feed = ET.fromstring(f"<rss><channel><item><title>{title}</title><link>{link}</link>"
                             f"<description>{preview}</description><pubDate>{email.utils.format_datetime(now)}</pubDate>"
                             "</item></channel></rss>")
        cached = {"de": "Straße nach Bauarbeiten wieder geöffnet"}
        for error in (urllib.error.HTTPError("https://example.org", 429, "rate", {}, None),
                      TimeoutError("network timeout")):
            with self.subTest(error=type(error).__name__), tempfile.TemporaryDirectory() as directory:
                target = pathlib.Path(directory)
                (target / "scripts").mkdir()
                (target / "data").mkdir()
                shutil.copyfile(root / "scripts/update_news.py", target / "scripts/update_news.py")
                snapshot = target / "data/news.json"
                snapshot.write_text(json.dumps({"items": [{"title": title, "url": link,
                    "translations": cached}]}))
                with patch.dict(os.environ, {"AZURE_TRANSLATOR_KEY": "test-not-a-real-key"}), patch.object(
                    refresh_parallel, "grouped_map", lambda records,*args,**kwargs:
                        [(feed,None)] + [(None, ValueError("fixture"))]*(len(records)-1)
                ), patch.object(pilot_archive,"fetch_pilot",return_value=[]), patch.object(
                    pilot_archive,"fetch_rotation",return_value=[]
                ), patch.object(urllib.request,"urlopen",side_effect=error) as request:
                    runpy.run_path(str(target / "scripts/update_news.py"))
                self.assertEqual(request.call_count, 1, "preview must not retry a failed title request")
                result = json.loads(snapshot.read_text())
                self.assertEqual(len(result["items"]), 1)
                self.assertEqual(result["items"][0]["translations"], cached)
                self.assertEqual(result["items"][0]["preview"], preview)
                self.assertEqual(result["source_diagnostics"]["feeds_successful"], 1)
                self.assertEqual(json.loads((target / "data/translation_usage.json").read_text())["characters"],
                                 len(title)*4)
