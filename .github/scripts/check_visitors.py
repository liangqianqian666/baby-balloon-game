#!/usr/bin/env python3
"""Query GoatCounter total visitors; emit total + alert flag to GITHUB_OUTPUT."""
import json
import os
import sys
import urllib.error
import urllib.request
from datetime import datetime, timezone

site = os.environ.get("GOATCOUNTER_SITE", "sisi")
token = os.environ.get("GOATCOUNTER_TOKEN", "")
threshold = int(os.environ.get("VISITOR_ALERT_THRESHOLD") or "10000")
base = f"https://{site}.goatcounter.com/api/v0"

now = datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")
start = "2020-01-01T00:00:00Z"

attempts = [
    f"{base}/stats/total?start={start}&end={now}",
    f"{base}/stats/total",
    f"{base}/stats/hits?start={start}&end={now}",
]


def get(url):
    req = urllib.request.Request(
        url,
        headers={
            "Authorization": f"Bearer {token}",
            "Content-Type": "application/json",
        },
    )
    try:
        with urllib.request.urlopen(req, timeout=30) as resp:
            return resp.status, resp.read().decode("utf-8", "replace")
    except urllib.error.HTTPError as e:
        return e.code, e.read().decode("utf-8", "replace")


data = None
for url in attempts:
    status, body = get(url)
    print(f"GET {url} -> {status}")
    print("body:", body[:2000])
    if status == 200:
        data = json.loads(body)
        break

if data is None:
    print("ERROR: all GoatCounter attempts failed", file=sys.stderr)
    sys.exit(1)


def total_of(obj):
    if isinstance(obj, (int, float)):
        return int(obj)
    if isinstance(obj, dict):
        for k in ("total", "count", "pageviews"):
            if isinstance(obj.get(k), (int, float)):
                return int(obj[k])
        return 0
    if isinstance(obj, list):
        return sum(total_of(x) for x in obj)
    return 0


total = total_of(data)
if total == 0 and isinstance(data, dict):
    for k in ("data", "stats", "hits"):
        if k in data:
            total = total_of(data[k])
            if total:
                break

alert = total >= threshold
print(f"Parsed total: {total} | threshold: {threshold} | alert: {alert}")

out = os.environ.get("GITHUB_OUTPUT")
if out:
    with open(out, "a", encoding="utf-8") as f:
        f.write(f"total={total}\n")
        f.write(f"alert={'true' if alert else 'false'}\n")
