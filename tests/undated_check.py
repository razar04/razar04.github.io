"""Run by undated.test.js. Ads with no posting date: whose are let in, and when their age is known."""
import datetime as dt, json, sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent / "scripts"))
import build_jobs as b, coverage, places, redated, undated as u  # noqa: E402

D = dt.date
day = redated.number
ad = lambda n, system="google", company="Google": (system, company, f"https://jobs.example.com/{company}/{n}")
code = lambda n, company="Google": u.key(ad(n, company=company)[2])

# ---- the age of an ad ----
first, now = u.update({}, [ad(n) for n in range(10)], D(2027, 1, 2))
assert len(first) == 10 and all(sure == 0 for _, sure in now.values()), "what is there on the first day has no known age"
second, now = u.update(first, [ad(n) for n in range(1, 12)], D(2027, 1, 3))
assert now[code(11)] == (day(D(2027, 1, 3)), 1), "an ad that was not there the day before is new"
assert now[code(5)] == (day(D(2027, 1, 2)), 0), "and the others still have no known age"
later, now = u.update(second, [ad(n) for n in range(1, 12)], D(2027, 1, 9))
assert now[code(11)] == (day(D(2027, 1, 3)), 1), "its day is kept"
# an employer met for the first time, or whose list comes back mostly changed, says nothing about the age of its ads
_, now = u.update(second, [ad(n, company="Meta") for n in range(8)] + [ad(1)], D(2027, 1, 4))
assert not any(now[code(n, "Meta")][1] for n in range(8))
_, now = u.update(second, [ad(n) for n in (1, 2, 3, *range(20, 40))], D(2027, 1, 4))
assert now[code(30)][1] == 0
# a day when the source missed an employer does not make its ads new, and one gone for months is forgotten
gap, _ = u.update(second, [], D(2027, 1, 4))
assert u.update(gap, [ad(5)], D(2027, 1, 5))[1][code(5)] == (day(D(2027, 1, 2)), 0)
assert not u.update(second, [], D(2027, 1, 3) + dt.timedelta(days=redated.KEEP + 1))[0]
assert redated.unpack(redated.pack(second)) == second, "it survives being written down"
# a corrected title or town in the link is the same ad
link = "https://jobs.example.com/job/{}/1449565600/"
assert u.key(link.format("New-York-Analyst-NY-10019")) == u.key(link.format("New-York-Senior-Analyst-NY-10036")) != u.key(link.format("x").replace("5600", "5601"))

# ---- whose ads ----
got = u.names(["Google", "L3Harris Technologies, Inc.", "nestleHRprdRMK", "Olive Garden", "FMC Technologies, Inc.", "Hometown Travel", "EY Global Services"], b.employer)
assert got == {"Google": "Google", "L3Harris Technologies, Inc.": "L3Harris", "nestleHRprdRMK": "Nestlé", "Olive Garden": "Olive Garden", "EY Global Services": "EY"}, got
assert u.abroad("Pune, MH, IN, 411001") and u.abroad("Toronto, ON, CA, M5J") and u.abroad("IND-27, IN") and u.abroad("CA-Ontario-Windsor")
assert not any(map(u.abroad, ["Houston, TX, US, 77002", "Carmel, IN", "Washington, DC, DC, US, 20005", "US-Arizona-Mesa", "New York, NY", "", None]))

# ---- in the build ----
T = D(2027, 1, 5)
def record(title, company, n, system="google", posted=None, place="New York, NY"):
    return (system, title, company, place, None, False, ad(n, company=company)[2], posted, None, None, None, None, None)
records = [record("Product Manager", "Google", 5), record("Data Analyst", "Google", 11), record("Program Manager", "Google", 1, "manatal"),
           record("Financial Analyst", "Hometown Travel", 1), record("Data Analyst", "Google", 12, posted="2027-01-04"), record("Marketing Manager", "Genpt", 1, "workday", "2027-01-04")]
_, watched = u.update(second, [ad(5), ad(11)], T)
ads = {(a.company, a.title, a.age): a for a in b.collect(records, places.Cities(), T, watched=watched, shown_as={"Google": "Google"})}
assert set(ads) == {("Google", "Product Manager", 30), ("Google", "Data Analyst", 1), ("Genuine Parts", "Marketing Manager", 1)}, set(ads)
unknown = ads["Google", "Product Manager", 30]
assert (unknown.first, unknown.shown, b.dated(unknown)) == (-1, -1, -1)
only = b.collect(records[1:2], places.Cities(), T, watched=watched, shown_as={"Google": "Google"})[0]
assert (only.age, only.first, b.dated(only)) == (2, -1, 2), "counted from the day it was first seen"
assert not b.collect(records[:1], places.Cities(), D(2027, 2, 2), watched=watched, shown_as={"Google": "Google"}), "older than the window by then, so it goes"
assert not b.collect(records[:1], places.Cities(), T), "and nothing undated comes in unless it is asked for"
row = b.pack([unknown], [0])["r"][0]
assert row[5] == -1 and row[14] == -1, row

# ---- the list ----
spelled = coverage.spellings()
assert spelled["deere"][0] == "John Deere" and "FMC Technologies, Inc." in spelled["fmc"][1]
assert len(coverage.majors()) > 1100
print("ok")
