import datetime as dt
import io
import json
import unittest
from pilot_archive import pilot_candidates, fetch_pilot, URL, MAX_BYTES


class PilotArchiveTests(unittest.TestCase):
    def setUp(self):
        self.now = dt.datetime(2026, 12, 15, 0, 10, tzinfo=dt.timezone.utc)
        self.stamp = self.now.isoformat()
        self.item = dict(title="Noticias de Higüey", url="https://eldia.com.do/story/", source="El Día", published=(self.now-dt.timedelta(minutes=20)).isoformat())
        self.data = dict(pilot=True, stale=False, source_status="ok", updated=self.stamp, last_attempt=self.stamp, sources=[dict(source="El Día", ok=True)], items=[{**self.item,"translations":{}}])

    def test_valid(self):
        self.assertEqual(pilot_candidates(self.data, self.now), [{**self.item,"translations":{}}])

    def test_duplicates(self):
        self.data["items"] *= 2
        self.assertEqual(len(pilot_candidates(self.data, self.now)), 1)

    def test_failed_or_stale(self):
        for changes in (dict(stale=True), dict(source_status="unavailable"), dict(updated="2026-12-14T00:00:00Z"), dict(last_attempt="bad")):
            self.assertEqual(pilot_candidates({**self.data, **changes}, self.now), [])

    def test_foreign_credentials_and_port(self):
        for url in ("https://evil.example/x", "https://user@eldia.com.do/x", "https://eldia.com.do:8443/x", "http://eldia.com.do/x"):
            self.assertEqual(pilot_candidates({**self.data, "items": [{**self.item, "url": url}]}, self.now), [])

    def test_wrong_source(self):
        self.assertEqual(pilot_candidates({**self.data, "items": [{**self.item, "source": "Bávaro Digital"}]}, self.now), [])

    def test_old_future_and_invalid_dates(self):
        for stamp in ("2026-12-14T00:00:00Z", "2026-12-16T00:00:00Z", "bad", "2026-12-15T00:00:00"):
            self.assertEqual(pilot_candidates({**self.data, "items": [{**self.item, "published": stamp}]}, self.now), [])

    def test_failed_source(self):
        self.data["sources"][0]["ok"] = False
        self.assertEqual(pilot_candidates(self.data, self.now), [])

    def test_limits(self):
        self.data["items"] *= 41
        self.assertEqual(pilot_candidates(self.data, self.now), [])

    def test_fetch_success_and_failures(self):
        class Reply(io.BytesIO):
            def geturl(self): return URL
        class Opener:
            def __init__(self, body): self.body = body
            def open(self, request, timeout): return Reply(self.body)
        self.assertEqual(fetch_pilot(self.now, Opener(json.dumps(self.data).encode())), [{**self.item,"translations":{}}])
        self.assertEqual(fetch_pilot(self.now, Opener(b"x" * (MAX_BYTES + 1))), [])
        self.assertEqual(fetch_pilot(self.now, Opener(b"not json")), [])


if __name__ == "__main__":
    unittest.main()

