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

# pay is taken only as a year's figure that can be trusted
assert o.yearly(100_000, 140_000, "USD", "YEAR") == (100_000, 140_000, "")
assert o.yearly(50, 60, None, "HOUR") == (104_000, 124_800, "h")
assert o.yearly(10_000, None, "USD", "MONTH") == (120_000, 0, "m")                    # one end stays one end
assert o.yearly(None, 90_000, "USD", "YEAR") == (0, 90_000, "")
assert o.yearly(150_000, 100_000, "USD", "year") == (100_000, 150_000, "")            # ends the wrong way round
for bad in [(100_000, 140_000, "EUR", "YEAR"), (100_000, 140_000, "USD", None), (50, 60, "USD", "YEAR"), (None, None, "USD", "YEAR"),
            (25_000, 400_000, "USD", "YEAR"), (2_000_000, 3_000_000, "USD", "YEAR")]:
    assert o.yearly(*bad) == o.NO_PAY, bad


def paid(title, company="Acme", location="Newark, NJ, US", pay=(None, None, None, None), posted="2026-12-20T10:00:00", source="workday"):
    return (*job(title, company=company, location=location, posted=posted, source=source), *pay)


own_rows = {"data": [["Known Co", "Product Manager", "Austin, TX", ["tx"], 0, "2026-12-27", 2, "https://example.com/own-pm"],
                     ["Only Ours", "Senior Product Manager", "Austin, TX", ["tx"], 0, "2026-12-27", 3, "https://example.com/ours"]]}
by_role = o.select_roles([
    paid("Product Manager", pay=(120_000.0, 150_000.0, "USD", "YEAR")),       # a title no field takes
    paid("Product Manager", company="Known Co"),                              # an employer we read ourselves still counts
    paid("Product Analyst", company="NVIDIA Corporation", location="Santa Clara, CA, US"),
    paid("Technical Product Analyst", company="NVIDIA", location="US, CA, Santa Clara"),
    paid("Senior Product Analyst", company="NVIDIA", location="US, CA, Santa Clara"),
    paid("AI Lab Co-Founder / Head of Product", company="Spammy"),
    paid("Customer Service Rep - Retail Store"), paid("Customer Service Representative"), paid("Retail Media Account Manager"),
    paid("Product Manager", company="Old", posted="2026-09-01T00:00:00"), paid("Product Manager", company="Board", source="builtin"),
    paid("Product Manager", company="Abroad", location="Berlin, DE"),
    paid("Senior Manager, Business Operations", company="Many", location="Newark, NJ; New York, NY; Austin, TX; Seattle, WA; Boston, MA"),
], today, own_rows)
names = lambda i: sorted(r[0] + " | " + r[1] for r in by_role[i])
assert names("product-manager") == ["Acme | Product Manager", "Known Co | Product Manager", "Only Ours | Senior Product Manager"], names("product-manager")
assert {r[0] for r in by_role["product-analyst"]} == {"NVIDIA"}, names("product-analyst")          # one employer, one spelling
# store work is left out where store ads are common; elsewhere "retail" names the client, not a shop job
assert names("customer-support") == ["Acme | Customer Service Representative"], names("customer-support")
assert names("account-manager") == ["Acme | Retail Media Account Manager"], names("account-manager")
assert next(r for r in by_role["product-manager"] if r[0] == "Acme")[8:] == [120_000, 150_000, ""]
assert all(len(r) == 11 for found in by_role.values() for r in found)
assert o.role_counts(by_role["business-operations"], today) == {"all": 1}                          # five states is not a local ad
assert o.role_counts(by_role["product-manager"], today) == {"all": 3, "nj": 2, "tx": 1}
assert o.role_counts(by_role["product-manager"], today + dt.timedelta(days=40)) == {}
o.check_roles(by_role, None, floor=1)
assert refused(lambda: o.check_roles(by_role, None, floor=1_000))
assert refused(lambda: o.check_roles(by_role, {"roles": {"product-manager": 100}}, floor=1))
assert refused(lambda: o.check_roles({"x": [["A", "B", "C", ["zz"], 0, "2026-12-20", 2, "https://example.com/1", 0, 0, ""]]}, None, floor=1))

with tempfile.TemporaryDirectory() as folder:
    out = Path(folder) / "all"
    o.write(out, full, index, by_role)
    assert json.loads((out / "roles" / "product-manager.json").read_text(encoding="utf-8"))["rows"] == by_role["product-manager"]
    o.write(out, full, index)
    assert not (out / "roles").exists()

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
