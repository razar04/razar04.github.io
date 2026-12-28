"""Collector checks: repeats, links, places and remote. Run by pipeline.test.js."""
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

# Remote means fully remote. Ashby's "isRemote" is also true for hybrid roles; "workplaceType" tells them apart.
import json  # noqa: E402
import update_data  # noqa: E402


def posting(kind, location):
    return {"title": "Data Analyst", "publishedAt": "2026-12-20T12:00:00+00:00", "jobUrl": "https://example.com/" + str(kind),
            "location": location, "isRemote": kind in ("Remote", "Hybrid"), "workplaceType": kind}


update_data.get = lambda url: json.dumps({"jobs": [posting("Remote", "San Francisco"), posting("Hybrid", "San Francisco"),
                                                   posting("OnSite", "San Francisco"), posting("Hybrid", "Remote - US")]})
_, board = update_data.board(("a", "acme", "Acme"))
assert [j["remote"] for j in board["jobs"]] == [True, False, False, False], board["jobs"]
_, rows = listings.build([board], dt.date(2026, 12, 28), ["data"])
marked = {(row[7], row[2]): row[4] for row in rows["data"]}
assert marked[("https://example.com/Remote", "San Francisco")] == 1, marked
assert marked[("https://example.com/Hybrid", "San Francisco")] == 0, marked
assert marked[("https://example.com/Hybrid", "Remote - US")] == 1, marked   # the ad's own location says remote
print("remote ok")

# Places, labelled by hand: (location strings) -> (states, remote). 1 = open to the US, 0 = not remote.
CASES = [
    (["Washington, District of Columbia, United States"], (["dc"], 0)),
    (["Washington, DC"], (["dc"], 0)),
    (["Washington D.C."], (["dc"], 0)),
    (["Seattle, Washington, United States"], (["wa"], 0)),
    (["Washington, District of Columbia, United States", "Seattle, WA"], (["dc", "wa"], 0)),
    (["San Francisco, CA, New York, NY, or Remote within Canada or United States"], (["ca", "ny"], 1)),
    (["Costa Mesa, California, United States; Remote"], (["ca"], 1)),
    (["Remote", "Ireland", "United States"], ([], 1)),
    (["Remote - Canada or New York, NY"], (["ny"], 0)),
    (["Remote in Canada or hybrid in the United States"], ([], 0)),
    (["New York, NY"], (["ny"], 0)),
    (["Remote-Friendly (Travel Required)", "San Francisco, CA"], (["ca"], 0)),   # not clearly remote: stays off the filter
    (["Remote-Friendly (Travel Required), United States"], ([], 0)),
    (["Remote Friendly, United States; New York, NY"], (["ny"], 0)),
    (["Remote-Friendly (Travel Required)"], ([], 2)),
]
for given, expected in CASES:
    got = listings.places(given, False)
    assert got == expected, (given, got, expected)
assert listings.places(["Dublin, Ireland", "Remote - Canada"], False) is None
print("places ok")

# Two different ads for the same job in the same city are both kept; the page decides how to show them.
_, rows = listings.build([{"company": "Acme", "jobs": [
    ad("Boston, MA", "2026-12-20", "https://example.com/a"), ad("Boston, MA", "2026-12-19", "https://example.com/b")]}],
    dt.date(2026, 12, 28), ["data"])
assert sorted(row[7] for row in rows["data"]) == ["https://example.com/a", "https://example.com/b"], rows
