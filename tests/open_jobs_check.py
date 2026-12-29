"""Checks scripts/open_jobs.py on made-up records. No network and no DuckDB."""
import datetime as dt, json, sys, tempfile
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent / "scripts"))
import open_jobs as o

today = dt.date(2026, 12, 28)


def job(title, company="Acme", location="Austin, TX, US", url=None, posted="2026-12-20T10:00:00", source="workday"):
    return (source, title, company, location, False, url or f"https://example.com/{abs(hash((title, company, location, posted)))}", posted)


def refused(action):
    try:
        action()
    except ValueError:
        return True
    return False


rows = o.select([
    job("Accountant"), job("Accountant", url="https://example.com/repost", posted="2026-12-01T00:00:00"),   # one job, two ads
    job("Accountant", location="Dallas, TX, US"),
    job("Data Store Engineer"), job("Sales Associate"), job("Retail Sales Lead"), job("Customer Service Representative"),
    job("Accountant", company="Tomorrow", posted="2026-12-29T01:00:00"),
    job("Accountant", company="Known Co"), job("Accountant", company="Elsewhere", source="builtin"),
    job("Accountant", company="Old", posted="2026-09-01T00:00:00"), job("Accountant", company="Bad date", posted="soon"),
    job("Accountant", company="No link", url="javascript:alert(1)"), job("Accountant", company="Abroad", location="Berlin, DE"),
    job("Chef", company="Kitchen"),
], ["accounting", "data", "software", "sales", "service", "indeng"], today, {"known co"})
titles = {slug: sorted(r[1] + " | " + r[0] + " | " + r[2] for r in found) for slug, found in rows.items()}
assert titles["accounting"] == ["Accountant | Acme | Austin, TX, US", "Accountant | Acme | Dallas, TX, US"], titles["accounting"]
assert titles["sales"] == [], titles["sales"]                                    # store work is left out
assert len(titles["service"]) == 1                                               # an office title stays
assert next(r for r in rows["accounting"] if r[2].startswith("Austin"))[5] == "2026-12-20"     # the newer copy stays
assert not o.FRONT_LINE.search("Service Delivery Manager") and "data" not in o.FRONT_LINE_FIELDS

# our own listings come with it, newest first
own = {"accounting": [["Known Co", "Accountant", "Austin, TX", ["tx"], 0, "2026-12-27", 2, "https://example.com/own"]], "sales": []}
full, index = o.combine(own, {"accounting": rows["accounting"], "sales": []}, today)
assert [r[5] for r in full["accounting"]] == sorted((r[5] for r in full["accounting"]), reverse=True) and full["accounting"][0][0] == "Known Co"
assert index["jobs"] == 3 and index["added"] == 2 and index["employers"] == 2 and index["own_employers"] == 1

# a broken or shrunken download writes nothing
ok = dict(floor=1, field_floor=0)
o.check(full, index, None, **ok)
assert refused(lambda: o.check(full, index, None, floor=3, field_floor=0))
assert refused(lambda: o.check(full, index, {"jobs": 100}, **ok))
assert refused(lambda: o.check(full, index, None, floor=1, field_floor=1))           # sales came back empty
assert refused(lambda: o.check(full, index, {"jobs": 3, "fields": {"sales": 50}}, **ok))   # one field lost, total fine
bad = {**full, "accounting": [["X", "Accountant", "Austin", ["zz"], 0, "2026-12-27", 2, "https://example.com/1"]]}
assert refused(lambda: o.check(bad, index, None, **ok))

with tempfile.TemporaryDirectory() as folder:
    out = Path(folder) / "all"
    o.write(out, full, index)
    o.write(out, full, {**index, "jobs": 4})
    assert json.loads((out / "index.json").read_text(encoding="utf-8"))["jobs"] == 4
    assert json.loads((out / "accounting.json").read_text(encoding="utf-8"))["rows"] == full["accounting"]
    assert sorted(p.name for p in Path(folder).iterdir()) == ["all"]
    # stopped between the two renames: the good copy comes back
    out.rename(out.with_name("all.old"))
    o.recover(out)
    assert json.loads((out / "index.json").read_text(encoding="utf-8"))["jobs"] == 4
    # the swap itself fails: the old copy stays in place
    real = Path.rename
    Path.rename = lambda self, to: (_ for _ in ()).throw(PermissionError("in use")) if self.name == "all.new" else real(self, to)
    try:
        o.write(out, full, {**index, "jobs": 9})
        raise AssertionError("the failed swap went unnoticed")
    except PermissionError:
        pass
    finally:
        Path.rename = real
    assert json.loads((out / "index.json").read_text(encoding="utf-8"))["jobs"] == 4

# our own listings can be days older than the build: those past the limit are left out, or the site would not publish
aged = [["Co", f"Job {n}", "", [], 0, (today - dt.timedelta(days=n)).isoformat(), 2, "https://example.com/x"] for n in (-1, 0, 60, 61, 64)]
assert [r[1] for r in o.recent(aged, today)] == ["Job -1", "Job 0", "Job 60"]

# which bytes to fetch, from a parsed index: {4: row groups}, each {1: chunks}, each {3: column}
chunk = lambda name, start, size, words=None: {3: {3: [name.encode()], 7: size, 9: start, **({11: words} if words else {})}}
meta = {4: [{1: [chunk("title", 100, 50, words=60), chunk("description", 1_000_000, 500), chunk("url", 2_000_000, 40)]}]}
assert o.ranges(meta, ("title", "url")) == [[60, 110], [2_000_000, 2_000_040]]
assert refused(lambda: o.ranges(meta, ("title", "salary")))

# the Thrift reader on a hand-made struct: field 1 = i32 7, field 3 = string "ab", field 4 = list of two i32s
assert o.Compact(bytes([0x15, 14, 0x28, 2, 97, 98, 0x19, 0x25, 2, 4, 0])).struct() == {1: 7, 3: b"ab", 4: [1, 2]}

# places are saved whole, so ads that differ only late in a long list are both kept, and both are searchable
first = [f"Town{n:02d}, TX, US" for n in range(19)]
two = [job("Accountant", location=" | ".join(first + [last]), url=f"https://example.com/{n}") for n, last in enumerate(["Newark, NJ, US", "Boston, MA, US"])]
rows = o.select(two, ["accounting"], today, set())["accounting"]
assert len(rows) == 2 and all(len(r[2]) > 90 for r in rows)
assert sorted(tuple(r[3]) for r in rows) == [("ma", "tx"), ("nj", "tx")]
print("ok")
