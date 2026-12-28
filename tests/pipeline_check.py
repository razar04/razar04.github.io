"""The collector counts repeats once but keeps every ad that can be shown. Run by pipeline.test.js."""
import datetime as dt
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent / "scripts"))
import listings  # noqa: E402


def ad(place, date, url):
    return {"title": "Data Analyst", "locations": [place], "date": date, "url": url, "remote": False}


summary, rows = listings.build([{"company": "Acme", "jobs": [
    ad("Newark, NJ", "2026-12-20", "https://example.com/1"),
    ad("Jersey City, NJ", "2026-12-18", "https://example.com/2"),   # same title and state, a different ad
    ad("Austin, TX", "2026-12-19", ""),                              # newest in Texas, but has no link
    ad("Austin, TX", "2026-12-01", "https://example.com/3"),         # must not be hidden by the one above
    ad("Boston, MA", "2026-12-10", "https://example.com/4"),
    ad("Boston, MA", "2026-12-10", "https://example.com/4"),         # the very same ad twice
]}], dt.date(2026, 12, 28), ["data"])

links = sorted(row[7] for row in rows["data"])
assert links == [f"https://example.com/{n}" for n in (1, 2, 3, 4)], links
assert summary["us_roles"] == 3, summary["us_roles"]                 # one per title and state
assert summary["duplicates_removed"] == 3, summary["duplicates_removed"]
assert summary["open_by_field"] == {"data": 3}, summary["open_by_field"]
print("ok")
