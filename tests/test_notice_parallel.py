import pathlib
import sys
import threading
import time
import unittest
sys.path.insert(0,str(pathlib.Path(__file__).resolve().parents[1]/"scripts"))
from update_local_notices import fetch_notice_batches

class NoticeParallelTest(unittest.TestCase):
 def test_provider_isolation_and_order(self):
  records=[("A","power","https://a.example/1","a.example"),("B","power","https://b.example/1","b.example"),("A","power","https://a.example/2","a.example")]
  def fetch(source,kind,url,domain):
   if source=="B": raise TimeoutError("fixture")
   return [{"url":url}]
  results=fetch_notice_batches(records,fetch)
  self.assertEqual(results[0],([{"url":records[0][2]}],None))
  self.assertIsInstance(results[1][1],TimeoutError)
  self.assertEqual(results[2],([{"url":records[2][2]}],None))
 def test_parallel_bound_and_serial_authority(self):
  records=[(s,"power",f"https://{s.lower()}.example/{i}",s.lower()+".example") for i in range(2) for s in "ABCDE"]
  lock=threading.Lock();active=set();peak=0
  def fetch(source,kind,url,domain):
   nonlocal peak
   with lock:
    self.assertNotIn(source,active)
    active.add(source);peak=max(peak,len(active))
   try:
    time.sleep(.025)
    return []
   finally:
    with lock:active.remove(source)
  self.assertEqual(fetch_notice_batches(records,fetch),[([],None)]*len(records))
  self.assertGreater(peak,1)
  self.assertLessEqual(peak,4)
 def test_empty(self):
  self.assertEqual(fetch_notice_batches([],lambda *args:[]),[])

if __name__=="__main__":unittest.main()
