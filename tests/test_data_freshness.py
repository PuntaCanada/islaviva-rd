import datetime as dt
import pathlib
import sys
import unittest
sys.path.insert(0,str(pathlib.Path(__file__).resolve().parents[1]/"scripts"))
from check_data_freshness import check_freshness, failed_news_snapshot

class FreshnessTests(unittest.TestCase):
    def setUp(self):
        self.now=dt.datetime(2026,12,14,12,tzinfo=dt.timezone.utc)
        self.news=dict(updated=self.now.isoformat(),items=[{"published":self.now.isoformat()}],source_diagnostics=dict(feeds_successful=18,feeds_configured=18))
        self.local=dict(updated=self.now.isoformat(),items=[],sources_checked=10,sources_configured=10,power_plans=dict(errors=[]))
        self.fuel=dict(valid_from="2026-12-12",valid_until="2026-12-18",premium=362.1,regular=317.5,diesel_regular=270.8,glp=135.2,official_notice_url="https://micm.gob.do/wp-content/uploads/notice.pdf")
    def findings(self): return check_freshness(self.news,self.local,self.fuel,self.now)
    def codes(self): return {(level,code) for level,code,_ in self.findings()}
    def test_healthy(self): self.assertEqual(self.findings(),[])
    def test_news_content_old_despite_fresh_import(self):
        self.news["items"]=[{"published":(self.now-dt.timedelta(hours=28)).isoformat()}]
        self.assertIn(("error","news_content_age"),self.codes())
        self.assertNotIn(("error","news_age"),self.codes())
    def test_news_content_warning(self):
        self.news["items"]=[{"published":(self.now-dt.timedelta(hours=4)).isoformat()}]
        self.assertIn(("warning","news_content_age"),self.codes())
    def test_news_content_empty_and_invalid(self):
        for items in ([],[{},None,{"published":"invalid"},{"published":"2026-12-14T11:00:00"},{"published":(self.now+dt.timedelta(hours=2)).isoformat()}]):
            self.news["items"]=items
            self.assertIn(("error","news_content_age"),self.codes())
    def test_news_content_uses_newest_valid_article(self):
        self.news["items"]=[{"published":(self.now-dt.timedelta(hours=28)).isoformat()},
                            {"published":(self.now-dt.timedelta(hours=1)).isoformat()}]
        self.assertNotIn(("error","news_content_age"),self.codes())
        self.assertNotIn(("warning","news_content_age"),self.codes())
    def test_stale_news(self):
        self.news["updated"]=(self.now-dt.timedelta(hours=7)).isoformat()
        self.assertIn(("error","news_age"),self.codes())
    def test_future_and_naive_dates(self):
        self.news["updated"]=(self.now+dt.timedelta(hours=1)).isoformat()
        self.local["updated"]="2026-12-14T11:00:00"
        self.assertTrue({("error","news_age"),("error","local_age")}<=self.codes())
    def test_delayed_local_and_partial_sources(self):
        self.local["updated"]=(self.now-dt.timedelta(hours=4)).isoformat()
        self.local["sources_checked"]=6
        self.assertTrue({("warning","local_age"),("warning","local_sources")}<=self.codes())
    def test_all_sources_failed(self):
        self.news["source_diagnostics"]["feeds_successful"]=0
        self.local["sources_checked"]=0
        self.assertTrue({("error","news_sources"),("error","local_sources")}<=self.codes())
    def test_power_errors_not_no_outages(self):
        self.local["power_plans"]["errors"]=[{"source":"provider"}]
        self.assertIn(("warning","power_sources"),self.codes())
    def test_expired_fuel(self):
        self.fuel["valid_until"]="2026-12-04"
        self.assertIn(("error","fuel_current"),self.codes())
    def test_friday_missing_next_week(self):
        self.now=dt.datetime(2026,12,18,20,tzinfo=dt.timezone.utc)
        self.assertIn(("warning","fuel_next"),self.codes())
        self.fuel["next_week"]={**self.fuel,"valid_from":"2026-12-19","valid_until":"2026-12-25"}
        self.assertNotIn(("warning","fuel_next"),self.codes())
    def test_staged_current_valid(self):
        self.now=dt.datetime(2026,12,19,4,tzinfo=dt.timezone.utc)
        self.fuel["next_week"]={**self.fuel,"valid_from":"2026-12-19","valid_until":"2026-12-25"}
        self.assertNotIn(("error","fuel_current"),self.codes())
    def test_malformed_snapshot(self):
        self.news.clear(); self.local.clear(); self.fuel.clear()
        self.assertTrue({("error","news_schema"),("error","local_schema"),("error","fuel_current"),("error","power_schema")}<=self.codes())
    def test_failed_attempt_does_not_fake_success_time(self):
        previous=dict(self.news)
        failures=[{"source":"Publisher","url":"https://example.org/feed/"}]
        updated=failed_news_snapshot(previous,failures,18,self.now+dt.timedelta(hours=1))
        self.assertEqual(updated["updated"],previous["updated"])
        self.assertEqual(updated["last_attempt"],(self.now+dt.timedelta(hours=1)).isoformat())
        self.assertEqual(updated["items"],previous["items"])
        self.assertEqual(updated["source_diagnostics"]["feeds_successful"],0)
        self.assertEqual(previous["source_diagnostics"]["feeds_successful"],18)
        self.assertEqual(updated["failed_feeds"],failures)
        self.assertEqual(updated["source_status"],"unavailable")
        self.news=updated
        self.assertIn(("error","news_sources"),self.codes())
