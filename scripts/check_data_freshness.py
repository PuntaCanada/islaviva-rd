#!/usr/bin/env python3
"""Offline health audit of published snapshots; no network or new runner."""
import datetime as dt
import json
from pathlib import Path
from zoneinfo import ZoneInfo
from update_fuel_prices import valid_snapshot, window

ROOT = Path(__file__).resolve().parents[1]

def failed_news_snapshot(previous, failures, configured, now):
    """Record an unsuccessful attempt without advancing the last successful import."""
    data=dict(previous) if isinstance(previous,dict) else {}
    if not isinstance(data.get("items"),list): data["items"]=[]
    diagnostics=data.get("source_diagnostics")
    diagnostics=dict(diagnostics) if isinstance(diagnostics,dict) else {}
    diagnostics.update(feeds_successful=0,feeds_configured=configured)
    data.update(source_status="unavailable",source_diagnostics=diagnostics,
                failed_feeds=list(failures),last_attempt=now.isoformat())
    return data

def news_content_freshness(items, now):
    """Check real publication ages independently of the collection timestamp."""
    dates = []
    for item in items if isinstance(items, list) else []:
        try:
            published = dt.datetime.fromisoformat(item["published"].replace("Z", "+00:00"))
            age = (now - published).total_seconds()
            if age >= -1800:
                dates.append(age)
        except (KeyError, ValueError, TypeError, AttributeError, OverflowError):
            continue
    if not dates:
        return ("error", "news_content_age", "No valid dated news articles")
    age = min(dates)
    if age > 6 * 3600:
        return ("error", "news_content_age", f"Newest article is {age / 3600:.1f} hours old")
    if age > 3 * 3600:
        return ("warning", "news_content_age", f"Newest article is {age / 3600:.1f} hours old")
    return None

def check_freshness(news, local, fuel, now):
    messages = []
    def add(level, code, detail):
        messages.append((level, code, detail))
    for name, data, counts in (("news", news, news.get("source_diagnostics", {})),
                               ("local", local, local)):
        if not isinstance(data.get("items"), list):
            add("error", name+"_schema", "Items missing or malformed")
        try:
            stamp = dt.datetime.fromisoformat(data["updated"].replace("Z", "+00:00"))
            age = (now-stamp).total_seconds()
            if age < -1800 or age > 6*3600:
                add("error", name+"_age", "Snapshot future-dated or older than six hours")
            elif age > 3*3600:
                add("warning", name+"_age", "Snapshot older than three hours")
        except (KeyError, ValueError, TypeError, AttributeError):
            add("error", name+"_age", "Invalid update timestamp")
        ok = counts.get("feeds_successful" if name=="news" else "sources_checked") if isinstance(counts,dict) else None
        total = counts.get("feeds_configured" if name=="news" else "sources_configured") if isinstance(counts,dict) else None
        if type(ok) is not int or type(total) is not int or not 1<=ok<=total:
            add("error", name+"_sources", "No valid successful source count")
        elif ok<total:
            add("warning", name+"_sources", f"Partial source availability: {ok}/{total}")
    content_finding = news_content_freshness(news.get("items"), now)
    if content_finding:
        messages.append(content_finding)
    plans=local.get("power_plans")
    if not isinstance(plans,dict) or not isinstance(plans.get("errors"),list):
        add("error","power_schema","Missing power plan diagnostics")
    elif plans["errors"]:
        add("warning","power_sources",f"{len(plans['errors'])} plan source/format errors; not proof of no outages")
    day=now.astimezone(ZoneInfo("America/Santo_Domingo")).date()
    start,end=window(day)
    if not any(valid_snapshot(x,start,end) for x in (fuel,fuel.get("next_week"))):
        add("error","fuel_current","No verified current weekly prices")
    if day==end and now.astimezone(ZoneInfo("America/Santo_Domingo")).hour>=16:
        if not valid_snapshot(fuel.get("next_week"),end+dt.timedelta(days=1),end+dt.timedelta(days=7)):
            add("warning","fuel_next","Next week not staged before Friday evening; retry required")
    return messages

def main():
    now=dt.datetime.now(dt.timezone.utc)
    data=[]
    for path in ("news.json","local_notices.json","fuel_prices.json"):
        try:
            item=json.loads((ROOT/"data"/path).read_text(encoding="utf-8"))
            if not isinstance(item,dict): raise ValueError("not an object")
        except (OSError,ValueError) as exc:
            print(f"::error::{path}: {type(exc).__name__}")
            item={}
        data.append(item)
    findings=check_freshness(*data,now)
    for level,code,detail in findings:
        print(f"::{level}::{code}: {detail}")
    print(f"Snapshot audit: {sum(x[0]=='error' for x in findings)} errors, {sum(x[0]=='warning' for x in findings)} warnings. Repository data only, not a live deployment test.")
    return int(any(x[0]=="error" for x in findings))

if __name__=="__main__":
    raise SystemExit(main())
