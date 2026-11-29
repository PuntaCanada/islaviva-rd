import importlib.util, json, pathlib, tempfile, unittest
spec=importlib.util.spec_from_file_location("build_news_links",pathlib.Path(__file__).resolve().parents[1]/"scripts/build_news_links.py")
m=importlib.util.module_from_spec(spec);spec.loader.exec_module(m)
class Links(unittest.TestCase):
 def test_persistence_and_escaping(self):
  with tempfile.TemporaryDirectory() as tmp:
   root=pathlib.Path(tmp);(root/"data").mkdir();feed=root/"data/news.json"
   url="https://example.org/a?x=1&y=2"
   feed.write_text(json.dumps({"items":[{"title":"<unsafe> & title","source":"Publisher","published":"2026-11-29T12:00:00Z","url":url},{"title":"Invalid","source":"Publisher","published":"2026-11-29","url":"javascript:alert(1)"}]}))
   self.assertEqual(m.build(root),5)
   paths=list(root.rglob("*.html"));self.assertEqual(len(paths),5)
   for p in paths:
    text=p.read_text();self.assertIn("&lt;unsafe&gt; &amp; title",text);self.assertIn("data-news-source=",text);self.assertIn("https://example.org/a?x=1&amp;y=2",text);self.assertIn("og:url",text);self.assertIn(m.story_id(url),p.name);self.assertIn("noindex,follow",text)
   feed.write_text('{"items":[]}');self.assertEqual(m.build(root),0);self.assertTrue(all(p.exists() for p in paths))
if __name__=="__main__":unittest.main()
