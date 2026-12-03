import threading
import time
import unittest
from refresh_parallel import grouped_map


class GroupedMapTest(unittest.TestCase):
    def test_order_and_isolation(self):
        records = [('a', 1), ('b', 2), ('a', 3), ('c', 4)]
        def fetch(record):
            if record[1] == 2:
                raise TimeoutError('fixture')
            return record[1]
        results = grouped_map(records, lambda r: r[0], fetch, 2)
        self.assertEqual([v for v, e in results], [1, None, 3, 4])
        self.assertIsInstance(results[1][1], TimeoutError)
    def test_concurrency_and_no_same_host_overlap(self):
        active = set()
        peak = 0
        lock = threading.Lock()
        def fetch(record):
            nonlocal peak
            with lock:
                self.assertNotIn(record[0], active)
                active.add(record[0]); peak = max(peak, len(active))
            time.sleep(.025)
            with lock: active.remove(record[0])
            return record
        records = [(x, i) for i in range(3) for x in 'abcd']
        results = grouped_map(records, lambda r: r[0], fetch, 2)
        self.assertEqual(results, [(r, None) for r in records])
        self.assertEqual(peak, 2)
    def test_empty(self):
        self.assertEqual(grouped_map([], lambda r: r, lambda r: r), [])

if __name__ == '__main__':
    unittest.main()
