#!/usr/bin/env python3
"""Query GoatCounter total pageviews; emit total + alert flag to GITHUB_OUTPUT."""
import json
import os
import urllib.request
from datetime import date

site = os.environ.get("GOATCOUNTER_SITE", "sisi")
token = os.environ.get("GOATCOUNTER_TOKEN", "")
threshold = int(os.environ.get("VISITOR_ALERT_THRESHOLD") or "10000")

url = (
    f"https://{site}.goatcounter.com/api/v0/stats/total"
    f"?start=2020-01-01&end={date.today().isoformat()}"
)
req = urllib.request.Request(
    url,
    headers={
        "Authorization": f"Bearer {token}",
        "Content-Type": "application/json",
    },
)
with urllib.request.urlopen(req, timeout=30) as resp:
    data = json.load(resp)

print("GoatCounter response:", json.dumps(data))


def total_of(obj):
    if isinstance(obj, (int, float)):
        return int(obj)
    if isinstance(obj, dict):
        for k in ("count", "total", "pageviews"):
            if isinstance(obj.get(k), (int, float)):
                return int(obj[k])
        return 0
    if isinstance(obj, list):
        return sum(total_of(x) for x in obj)
    return 0


total = total_of(data)
if total == 0 and isinstance(data, dict):
    for k in ("data", "stats"):
        if k in data:
            total = total_of(data[k])
            break

alert = total >= threshold
print(f"Parsed total: {total} | threshold: {threshold} | alert: {alert}")

out = os.environ.get("GITHUB_OUTPUT")
if out:
    with open(out, "a", encoding="utf-8") as f:
        f.write(f"total={total}\n")
        f.write(f"alert={'true' if alert else 'false'}\n")
