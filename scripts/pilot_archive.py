"""Bounded import of headline metadata from the existing Cloudflare pilot."""
import datetime as dt
import json
import urllib.parse
import urllib.request

URL = "https://islaviva-rd-updater.marc-rosemann1.workers.dev/news-pilot"
HOSTS = {"eldia.com.do": "El Día", "bavarodigital.net": "Bávaro Digital"}
MAX_BYTES = 100_000


def pilot_candidates(snapshot, now):
    def age(value):
        try:
            return (now - dt.datetime.fromisoformat(value.replace("Z", "+00:00"))).total_seconds()
        except (ValueError, TypeError, AttributeError, OverflowError):
            return float("inf")

    if not isinstance(snapshot, dict) or snapshot.get("pilot") is not True or snapshot.get("stale") is not False:
        return []
    if snapshot.get("source_status") not in ("ok", "partial"):
        return []
    if not all(-1800 <= age(snapshot.get(k)) <= 3600 for k in ("updated", "last_attempt")):
        return []
    sources, items = snapshot.get("sources"), snapshot.get("items")
    if not isinstance(sources, list) or not isinstance(items, list) or len(sources) > 2 or len(items) > 40:
        return []
    available = {s.get("source") for s in sources if isinstance(s, dict) and s.get("ok") is True and s.get("source") in HOSTS.values()}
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
            if p.scheme != "https" or p.username or p.password or p.port or HOSTS.get(host) != item.get("source") or item.get("source") not in available:
                continue
        except ValueError:
            continue
        if not -1800 <= age(item.get("published")) <= 48 * 3600 or url in seen:
            continue
        seen.add(url)
        result.append({"title": title.strip(), "url": url, "source": item["source"], "published": dt.datetime.fromisoformat(item["published"].replace("Z", "+00:00")).astimezone(dt.timezone.utc).isoformat()})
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
