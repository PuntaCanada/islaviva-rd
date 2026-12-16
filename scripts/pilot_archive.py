"""Bounded import of headline metadata from the existing Cloudflare pilot."""
import datetime as dt
import json
import urllib.parse
import urllib.request

from news_quality import filter_title_translations

URL = "https://islaviva-rd-updater.marc-rosemann1.workers.dev/news-pilot"
HOSTS = {"eldia.com.do": "El Día", "bavarodigital.net": "Bávaro Digital"}
MAX_BYTES = 100_000


def pilot_candidates(snapshot, now, hosts=HOSTS, max_import_age=3600):
    def age(value):
        try:
            return (now - dt.datetime.fromisoformat(value.replace("Z", "+00:00"))).total_seconds()
        except (ValueError, TypeError, AttributeError, OverflowError):
            return float("inf")

    if not isinstance(snapshot, dict) or snapshot.get("pilot") is not True or snapshot.get("stale") is not False:
        return []
    if snapshot.get("source_status") not in ("ok", "partial"):
        return []
    if not all(-1800 <= age(snapshot.get(k)) <= max_import_age for k in ("updated", "last_attempt")):
        return []
    sources, items = snapshot.get("sources"), snapshot.get("items")
    if not isinstance(sources, list) or not isinstance(items, list) or len(sources) > 2 or len(items) > 40:
        return []
    available = {s.get("source") for s in sources if isinstance(s, dict) and s.get("ok") is True and s.get("source") in hosts.values()}
    result, seen = [], set()
    for item in items:
        if not isinstance(item, dict):
            continue
        title, url = item.get("title"), item.get("url")
        if not isinstance(title, str) or not 1 <= len(title.strip()) <= 180 or not isinstance(url, str) or len(url) > 2000:
            continue
        try:
            p = urllib.parse.urlsplit(url)
            host = (p.hostname or "").removeprefix("www.")
            if p.scheme != "https" or p.username or p.password or p.port or hosts.get(host) != item.get("source") or item.get("source") not in available:
                continue
        except ValueError:
            continue
        if not -1800 <= age(item.get("published")) <= 48 * 3600 or url in seen:
            continue
        seen.add(url)
        result.append({"translations": filter_title_translations(title.strip(), item.get("translations")), "title": title.strip(), "url": url, "source": item["source"], "published": dt.datetime.fromisoformat(item["published"].replace("Z", "+00:00")).astimezone(dt.timezone.utc).isoformat()})
    if not result or min(age(x["published"]) for x in result) > 6 * 3600:
        return []
    return sorted(result, key=lambda x: x["published"], reverse=True)


class NoRedirect(urllib.request.HTTPRedirectHandler):
    def redirect_request(self, *args, **kwargs):
        return None


def fetch_pilot(now, opener=None):
    try:
        opener = opener or urllib.request.build_opener(NoRedirect())
        request = urllib.request.Request(URL, headers={"Accept": "application/json", "User-Agent": "IslaVivaRD/1.0 (scheduled headline archive)"})
        with opener.open(request, timeout=6) as response:
            if response.geturl() != URL:
                return []
            body = response.read(MAX_BYTES + 1)
        if len(body) > MAX_BYTES:
            return []
        return pilot_candidates(json.loads(body), now)
    except (OSError, ValueError, TypeError, UnicodeError):
        return []


ROTATION_URL = "https://islaviva-rd-updater.marc-rosemann1.workers.dev/news-rotation"
ROTATION_HOSTS = {"diariolibre.com": "Diario Libre", "puntacanapost.com": "Punta Cana Post", "hoy.com.do": "Hoy", "eltiempo.com.do": "El Tiempo"}


def rotation_candidates(snapshot, now):
    if not isinstance(snapshot, dict) or snapshot.get("rotation") is not True or snapshot.get("stale") is not False or snapshot.get("source_status") not in ("ok", "partial"):
        return []
    sources, items = snapshot.get("sources"), snapshot.get("items")
    if not isinstance(sources, list) or not isinstance(items, list) or len(sources) > 4 or len(items) > 80:
        return []
    result = []
    for host, name in ROTATION_HOSTS.items():
        matches = [s for s in sources if isinstance(s, dict) and s.get("source") == name]
        if len(matches) != 1 or matches[0].get("ok") is not True:
            continue
        s = matches[0]
        subset = [i for i in items if isinstance(i, dict) and i.get("source") == name]
        if len(subset) > 20:
            continue
        # Reuse the strict core validator without inventing timestamps.
        synthetic = dict(pilot=True, stale=False, source_status="ok", updated=s.get("updated"),
                         last_attempt=s.get("last_attempt"), sources=[s], items=subset)
        result.extend(pilot_candidates(synthetic, now, {host: name}, 75 * 60))
    return sorted(result, key=lambda x: x["published"], reverse=True)


def fetch_rotation(now, opener=None):
    try:
        opener = opener or urllib.request.build_opener(NoRedirect())
        request = urllib.request.Request(ROTATION_URL, headers={"Accept": "application/json", "User-Agent": "IslaVivaRD/1.0 (scheduled headline archive)"})
        with opener.open(request, timeout=6) as response:
            if response.geturl() != ROTATION_URL:
                return []
            body = response.read(200_001)
        if len(body) > 200_000:
            return []
        return rotation_candidates(json.loads(body), now)
    except (OSError, ValueError, TypeError, UnicodeError):
        return []
