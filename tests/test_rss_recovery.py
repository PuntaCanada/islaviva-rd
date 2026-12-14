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
