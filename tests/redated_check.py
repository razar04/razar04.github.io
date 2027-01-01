"""Run by redated.test.js. An old ad given a new date is recognised, and nothing else is."""
import datetime as dt, sys, tempfile
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent / "scripts"))
import redated as r  # noqa: E402

D = dt.date
day = r.number
link = "https://example.com/jobs/1"
first, earlier, swept = r.update({}, [("lever", link, "Data Analyst", "2026-10-01"), ("lever", link + "2", "Buyer", "2026-12-28T10:00:00+00:00")], D(2026, 12, 30))
assert not earlier and not swept and len(first) == 2, "the first look at an ad says nothing about its date"

# a later look: the same link and title with a date a week or more on, one moved by two days, and one never seen before
rows = [("lever", link, "Data  analyst", "2026-12-30"), ("lever", link + "2", "Buyer", "2026-12-30"), ("lever", link + "3", "Planner", "2026-12-31")]
then, earlier, _ = r.update(first, rows, D(2027, 1, 1))
assert earlier == {r.key(link, "Data Analyst"): day(D(2026, 10, 1))}, earlier
# it stays known as re-dated on later days, and through a day it was missing
gone, none, _ = r.update(then, rows[1:], D(2027, 1, 2))
assert not none and r.key(link, "Data Analyst") in gone
_, again, _ = r.update(gone, rows, D(2027, 1, 3))
assert again == earlier
# another job behind the same link is another ad
assert not r.update(first, [("lever", link, "Head of Data", "2026-12-30")], D(2027, 1, 1))[1]
# a date that is missing, broken or in the future is left alone
assert not r.update(first, [("lever", link, "Data Analyst", None), ("lever", link, "Data Analyst", "soon"), ("lever", link, "Data Analyst", "2027-06-01")], D(2027, 1, 1))[1]
# forgotten once it has been gone for months
assert not r.update(then, [], D(2027, 1, 1) + dt.timedelta(days=r.KEEP + 1))[0]

# a hiring system that moves every date at once says nothing about any one ad; the other systems are not affected
many = [("bulk", f"https://bulk.example/{i}", "Analyst", "2026-11-01") for i in range(400)] + [("lever", link, "Data Analyst", "2026-10-01")]
old = r.update({}, many, D(2026, 12, 30))[0]
new, earlier, swept = r.update(old, [(s, u, t, "2026-12-31") for s, u, t, _ in many], D(2027, 1, 1))
assert swept == {"bulk"} and set(earlier) == {r.key(link, "Data Analyst")}
assert new[r.key("https://bulk.example/5", "Analyst")][0] == day(D(2026, 12, 31)), "and its ads start again from the date they have now"

# the file reads back as written, a damaged one is refused, and the dates it starts from are there
assert r.unpack(r.pack(then)) == then
try:
    r.unpack(r.pack(then)[:-1])
    raise SystemExit("a damaged file was read")
except ValueError:
    pass
with tempfile.TemporaryDirectory() as folder:
    file = Path(folder) / "seed.txt"
    assert r.seed(file) == {}, "with no starting dates, it starts from today"
    file.write_text("https://a.example\n/jobs/1 2026-10-01\n/jobs/2?x=1 2026-11-05\n\nhttps://b.example\n/9 2026-12-01\n")
    assert r.seed(file) == {"https://a.example/jobs/1": day(D(2026, 10, 1)), "https://a.example/jobs/2?x=1": day(D(2026, 11, 5)), "https://b.example/9": day(D(2026, 12, 1))}
assert all(url.startswith(("https://", "http://")) and day(D(2010, 1, 1)) < first < day(D(2027, 1, 1)) for url, first in r.seed().items())
assert r.update({}, [("lever", link, "Data Analyst", "2026-12-30")], D(2027, 1, 1), {link: day(D(2026, 11, 5))})[1], "the starting dates count from the first build"

# what an earlier build kept is read from its folder; with none and no live site, the build stops rather than start over
with tempfile.TemporaryDirectory() as folder:
    (Path(folder) / "dates.bin").write_bytes(r.pack(then))
    assert r.load(folder) == then
with tempfile.TemporaryDirectory() as folder:
    try:
        r.load(folder, live="http://127.0.0.1:9/dates.bin", tries=1)
        raise SystemExit("a site that cannot be reached was taken for one with no dates")
    except ValueError:
        pass
print("ok")
