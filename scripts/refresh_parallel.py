"""Bounded parallel refresh; keep requests to each publisher sequential."""
from concurrent.futures import ThreadPoolExecutor


def grouped_map(records, key, fetch, workers=4):
    groups = {}
    for index, record in enumerate(records):
        groups.setdefault(key(record), []).append((index, record))

    def run(group):
        results = []
        for index, record in group:
            try:
                results.append((index, fetch(record), None))
            except Exception as exc:
                results.append((index, None, exc))
        return results

    with ThreadPoolExecutor(max_workers=workers) as pool:
        batches = list(pool.map(run, groups.values()))
    return [(value, error) for _, value, error in sorted(
        (entry for batch in batches for entry in batch), key=lambda entry: entry[0]
    )]
