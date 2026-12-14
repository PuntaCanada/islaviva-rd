"""Bounded, same-publisher recovery of an advertised RSS endpoint."""
import email.utils
import urllib.parse
import urllib.request
import xml.etree.ElementTree as ET
from html.parser import HTMLParser

MAX_BYTES = 1_500_000


def same_host(url, domain):
    p = urllib.parse.urlsplit(url)
    return (p.scheme == 'https' and p.netloc in (domain, 'www.' + domain)
            and not p.fragment)


class AlternateFeeds(HTMLParser):
    def __init__(self, base, domain):
        super().__init__(convert_charrefs=True)
        self.base, self.domain, self.urls = base, domain, []

    def handle_starttag(self, tag, attrs):
        a = dict(attrs)
        if tag != 'link' or 'alternate' not in (a.get('rel') or '').lower().split():
            return
        if (a.get('type') or '').lower() != 'application/rss+xml':
            return
        url = urllib.parse.urljoin(self.base, a.get('href') or '')
        if same_host(url, self.domain) and url not in self.urls:
            self.urls.append(url)


def parse_feed(body, domain):
    if len(body) > MAX_BYTES:
        raise ValueError('oversized RSS')
    root = ET.fromstring(body)
    if root.tag != 'rss':
        raise ValueError('not RSS')
    # Reject HTML, comments-only feeds and feeds without dated publisher links.
    for item in root.findall('./channel/item')[:40]:
        try:
            if same_host((item.findtext('link') or '').strip(), domain) and email.utils.parsedate_to_datetime(item.findtext('pubDate') or ''):
                return root
        except (ValueError, TypeError, IndexError, OverflowError):
            continue
    raise ValueError('no dated same-publisher items')


def read(url, domain):
    if not same_host(url, domain):
        raise ValueError('unexpected URL')
    req = urllib.request.Request(url, headers={'User-Agent': 'IslaVivaRD/1.0 (public RSS metadata)', 'Accept': 'application/rss+xml,application/xml,text/html'})
    with urllib.request.urlopen(req, timeout=9) as response:
        final = response.geturl()
        if not same_host(final, domain):
            raise ValueError('unexpected redirect')
        body = response.read(MAX_BYTES + 1)
    if len(body) > MAX_BYTES:
        raise ValueError('oversized response')
    return body, final


def recover(url, domain, discovery_page=None, reader=read):
    try:
        body, final = reader(url, domain)
        return parse_feed(body, domain), final
    except (OSError, ValueError, ET.ParseError):
        if not discovery_page or not same_host(discovery_page, domain):
            raise
    body, final = reader(discovery_page, domain)
    parser = AlternateFeeds(final, domain)
    parser.feed(body.decode('utf-8', errors='replace'))
    for candidate in [u for u in parser.urls if u != url][:2]:
        try:
            body, final = reader(candidate, domain)
            return parse_feed(body, domain), final
        except (OSError, ValueError, ET.ParseError):
            continue
    raise ValueError('no valid advertised replacement RSS')
