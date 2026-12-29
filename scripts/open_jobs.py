"""Adds every recent US job in the 20 fields, and in each job role, from an open dataset of company hiring sites.

    python scripts/open_jobs.py               # download, then write market/data/all/
    python scripts/open_jobs.py --cache DIR   # keep the download in DIR and reuse it
    python scripts/open_jobs.py --source FILE # read a Parquet file already here, and download nothing

The dataset is one Parquet file of over 5 GB, mostly job descriptions. Only the columns used here are fetched
(about 0.3 GB), by byte range, into a local file that DuckDB then reads. Needs: pip install duckdb.

A field (data/all/<field>.json) is one of the 20 categories the market figures come in. A role
(data/all/roles/<role>.json) is a group of job titles from market/roles.json, taken from every title in the
dataset, so a job with no category of its own, such as product manager, is still found. Role rows also carry
the pay an ad lists: a year's figure for each end it gives (else 0), and the unit it gave it in.

The result is too big to keep in git history, so market/data/all/ is ignored by git. Without it the page
shows the listings from the employers we read ourselves, as before.

Dataset: https://github.com/stapply-ai/ats-scrapers (CC0, except the text of the postings, which is not used).
"""
import argparse, collections, concurrent.futures as cf, datetime as dt, json, os, re, shutil, struct, subprocess, sys, tempfile, time, urllib.request
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import listings
import roles

URL = "https://storage.stapply.ai/jobs/v1/all.parquet"
DATA = Path(__file__).resolve().parent.parent / "market" / "data"
OUT = DATA / "all"
AGENT = "job-market-dashboard/1.0"
COLUMNS = ("ats_type", "title", "company", "location", "country_iso", "is_remote", "url", "posted_at", "is_stale",
           "salary_min", "salary_max", "salary_currency", "salary_period")
WIDE = 5                              # as in market/core.js: an ad naming this many states is not a local one
SKIP_SOURCES = {"builtin"}            # a job board, not an employer's own hiring system
# Store, restaurant and driving work. Only looked for in the fields where such ads are common: elsewhere the
# same words mean office work ("Data Store Engineer", "Service Delivery Manager", "device driver").
FRONT_LINE_FIELDS = {"sales", "service", "mgmt", "logistics"}
FRONT_LINE = re.compile(r"\b(sales associate|store|shift|cashier|crew|barista|retail|key ?holder|team member|stock(er)?|merchandis\w*|restaurant|"
                        r"assistant manager|sales floor|seasonal|part[- ]time|driver|customer service associate|"
                        r"service advisor|beauty advisor|sales advisor|brand ambassador)\b", re.I)
FLOOR = 50_000                        # fewer added jobs than this means something is wrong with the download
FIELD_FLOOR = 500                     # and so does any one field with fewer than this
ROLE_FLOOR = 50_000                   # or all the roles together with fewer than this
PER_YEAR = {"YEAR": 1, "MONTH": 12, "WEEK": 52, "DAY": 260, "HOUR": 2080}   # full-time, as in market/core.js
UNIT = {"MONTH": "m", "WEEK": "w", "DAY": "d", "HOUR": "h"}                  # a year's pay has none
NO_PAY = (0, 0, "")


# ---------- downloading only the columns needed ----------

class Compact:
    """Just enough of Thrift's compact protocol to read a Parquet file's index."""

    def __init__(self, data):
        self.data, self.at = data, 0

    def byte(self):
        self.at += 1
        return self.data[self.at - 1]

    def varint(self):
        number = shift = 0
        while True:
            part = self.byte()
            number |= (part & 127) << shift
            shift += 7
            if part < 128:
                return number

    def signed(self):
        number = self.varint()
        return (number >> 1) ^ -(number & 1)

    def value(self, kind, listed=False):
        if kind in (1, 2):
            return self.byte() == 1 if listed else kind == 1
        if kind == 3:
            return self.byte()
        if kind in (4, 5, 6):
            return self.signed()
        if kind == 7:
            self.at += 8
            return None
        if kind == 8:
            size = self.varint()
            self.at += size
            return self.data[self.at - size:self.at]
        if kind in (9, 10):
            head = self.byte()
            size = head >> 4
            if size == 15:
                size = self.varint()
            return [self.value(head & 15, True) for _ in range(size)]
        if kind == 11:
            size = self.varint()
            if not size:
                return {}
            head = self.byte()
            return {self.value(head >> 4, True): self.value(head & 15, True) for _ in range(size)}
        if kind == 12:
            return self.struct()
        raise ValueError(f"unknown Thrift type {kind}")

    def struct(self):
        out, field = {}, 0
        while True:
            head = self.byte()
            if not head:
                return out
            field = field + (head >> 4) if head >> 4 else self.signed()
            out[field] = self.value(head & 15)


def ranges(meta, wanted, gap=1 << 16):
    """The byte ranges holding the wanted columns, from a Parquet file's parsed index; near neighbours joined."""
    found, names = [], set()
    for group in meta[4]:
        for chunk in group[1]:
            column = chunk[3]
            name = column[3][0].decode()
            if name not in wanted:
                continue
            names.add(name)
            start = min(x for x in (column.get(11), column[9]) if x)     # dictionary page, if any, comes first
            found.append((start, start + column[7]))
    if set(wanted) - names:
        raise ValueError(f"the dataset no longer has: {', '.join(sorted(set(wanted) - names))}")
    joined = []
    for start, end in sorted(found):
        if joined and start - joined[-1][1] <= gap:
            joined[-1][1] = max(joined[-1][1], end)
        else:
            joined.append([start, end])
    return joined


def get(url, span=None, method="GET"):
    headers = {"User-Agent": AGENT, **({"Range": f"bytes={span}"} if span else {})}
    with urllib.request.urlopen(urllib.request.Request(url, headers=headers, method=method), timeout=90) as reply:
        if span and reply.status != 206:
            raise ValueError("the server ignored the byte range")
        return reply.headers if method == "HEAD" else reply.read()


def download(url, path):
    """Writes the wanted columns at their real positions in an otherwise empty file, which DuckDB can read."""
    head = get(url, method="HEAD")
    total, version = int(head["Content-Length"]), head.get("ETag")
    tail = get(url, f"{total - 8}-{total - 1}")
    if tail[4:] != b"PAR1":
        raise ValueError("not a Parquet file")
    size = struct.unpack("<I", tail[:4])[0]
    footer = get(url, f"{total - size - 8}-{total - 1}")
    wanted = ranges(Compact(footer[:-8]).struct(), COLUMNS)
    path.write_bytes(b"")
    if os.name == "nt":       # otherwise Windows fills the gaps with real zeros
        subprocess.run(["fsutil", "sparse", "setflag", str(path)], check=True, stdout=subprocess.DEVNULL)

    def part(span):
        for attempt in range(4):
            try:
                data = get(url, f"{span[0]}-{span[1] - 1}")
                if len(data) != span[1] - span[0]:
                    raise ValueError("short reply")
                return span[0], data
            except Exception:
                if attempt == 3:
                    raise
                time.sleep(2 * (attempt + 1))

    with open(path, "r+b") as file, cf.ThreadPoolExecutor(6) as pool:
        file.seek(total - len(footer))       # not truncate(): that would write every byte of the gap
        file.write(footer)
        file.seek(0)
        file.write(b"PAR1")
        for at, data in pool.map(part, wanted):
            file.seek(at)
            file.write(data)
    if get(url, method="HEAD").get("ETag") != version:
        raise ValueError("the dataset changed while downloading; run again")
    return sum(end - start for start, end in wanted)


def read(path, today):
    import duckdb                        # only this step needs it, so the tests run without it
    since = (today - dt.timedelta(days=listings.KEEP_DAYS)).isoformat()
    until = (today + dt.timedelta(days=2)).isoformat()
    cursor = duckdb.connect().execute(
        "select ats_type, title, company, location, is_remote, url, posted_at, "
        "salary_min, salary_max, salary_currency, salary_period from read_parquet(?) "
        "where country_iso = 'US' and posted_at >= ? and posted_at < ? and not coalesce(is_stale, false) "
        "and title is not null and company is not null and url is not null", [str(path), since, until])
    while batch := cursor.fetchmany(100_000):
        yield from batch


# ---------- choosing and combining ----------

def select(records, slugs, today, known):
    """records: (source, title, company, location, remote, url, posted, ...). known: employers we read ourselves,
    in lower case, left to our own collector. Returns {field: rows} in the page's listing form."""
    fits, boards = {}, {}
    for source, title, company, location, remote, url, posted, *_ in records:
        company, title = company.strip(), " ".join(title.split())
        if source in SKIP_SOURCES or not company or company.lower() in known or not re.match(r"\d{4}-\d\d-\d\d", posted or ""):
            continue
        if posted[:10] > today.isoformat():          # dated ahead: the page would call it posted today
            continue
        if title not in fits:
            fits[title] = next((slug for slug, pattern in listings.RULES if pattern.search(title)), None)
        slug = fits[title]
        if not slug or (slug in FRONT_LINE_FIELDS and FRONT_LINE.search(title)):
            continue
        boards.setdefault(company, []).append({"title": title, "locations": [location or ""], "date": posted[:10], "url": url, "remote": bool(remote)})
    _, rows = listings.build([{"company": c, "jobs": j} for c, j in boards.items()], today, slugs)
    for slug, found in rows.items():
        seen, kept = set(), []
        for row in found:                                    # newest first, so the newest copy stays
            key = (row[0].lower(), row[1].lower(), row[2].lower())
            if key not in seen:
                seen.add(key)
                kept.append(row)
        rows[slug] = kept
    return rows


def yearly(low, high, currency, period):
    """The pay an ad lists as (low, high, unit), each end as a year's figure and 0 when the ad does not give it.
    unit is how the ad gave it: "" a year, "h" an hour, "d", "w" or "m". NO_PAY when nothing can be trusted."""
    period = (period or "").upper()
    times = PER_YEAR.get(period)
    if not times or currency not in (None, "", "USD"):
        return NO_PAY
    low, high = (v * times if v and v > 0 else 0 for v in (low, high))
    if low and high:
        low, high = min(low, high), max(low, high)
    ends = [v for v in (low, high) if v]
    if not ends or min(ends) < 20_000 or max(ends) > 1_000_000 or max(ends) > 5 * min(ends):
        return NO_PAY
    return round(low), round(high), UNIT.get(period, "")


def plain(company):
    """An employer's name without punctuation or "Inc.", so two sources' spellings are seen as one."""
    return re.sub(r"(?: (?:inc|incorporated|corp|corporation|llc|ltd|limited|plc))+$", "", " ".join(re.sub(r"[^a-z0-9&]+", " ", company.lower()).split()))


def one_name(companies):
    """For each plain name, the spelling used most."""
    seen = collections.defaultdict(collections.Counter)
    for company in companies:
        seen[plain(company)][company] += 1
    return {key: max(found, key=lambda name: (found[name], -len(name))) for key, found in seen.items() if key}


def select_roles(records, today, own):
    """Every ad whose title belongs to a role, from any employer. Returns {role: rows} in the page's listing
    form with three more columns, the pay listed (see yearly). own: our own listings by field, used
    for the employers the dataset has no such ad from."""
    by = {r["id"]: r for r in roles.ROLES}
    fits, kept = {}, {i: {} for i in by}

    def fitting(title):
        if title not in fits:
            fits[title] = [i for i in roles.matches(title) if not (by[i].get("frontLine") and FRONT_LINE.search(title))]
        return fits[title]

    for source, title, company, location, remote, url, posted, *pay in records:
        company, title = company.strip(), " ".join(title.split()).strip(" -\u2013\u2014|*\u2022:")
        if source in SKIP_SOURCES or not company or not re.match(r"\d{4}-\d\d-\d\d", posted or "") or not fitting(title):
            continue
        day, place = posted[:10], (location or "").strip()
        if not url.startswith(("https://", "http://")) or not 0 <= (today - dt.date.fromisoformat(day)).days <= listings.KEEP_DAYS:
            continue
        where = listings.places([place], bool(remote))
        if where is None:
            continue
        row = [company, title, place, where[0], where[1], day, listings.level(title), url, *(yearly(*pay) if pay else NO_PAY)]
        key = (company.lower(), title.lower(), place.lower())
        for i in fitting(title):
            was = kept[i].get(key)
            if not was or (day, any(row[8:10])) > (was[5], any(was[8:10])):   # the newest copy, or one that lists pay
                kept[i][key] = row
    names = one_name(row[0] for found in kept.values() for row in found.values())
    have = {i: {plain(k[0]) for k in found} for i, found in kept.items()}
    for row in (r for found in own.values() for r in found):
        for i in fitting(row[1]):
            if plain(row[0]) not in have[i]:
                kept[i].setdefault((row[0].lower(), row[1].lower(), row[2].lower()), [*row[:8], *NO_PAY])
    return {i: sorted(([names.get(plain(r[0]), r[0]), *r[1:]] for r in found.values()), key=lambda r: r[5], reverse=True)
            for i, found in kept.items()}


def role_counts(rows, today, days=30):
    """How many roles the page would list, across the US and in each state, so a role's button can say so
    without its file being fetched. Counted as the page counts: one per employer and title."""
    found = {}
    for company, title, _, states, _, day, *_ in rows:
        if (today - dt.date.fromisoformat(day)).days > days:
            continue
        for place in ["all", *(states if len(states) < WIDE else [])]:
            found.setdefault(place, set()).add((company, title.lower()))
    return {place: len(keys) for place, keys in found.items()}


def recent(rows, today):
    """Our own listings are collected twice a week, so by a later daily build some have passed KEEP_DAYS."""
    return [r for r in rows if -1 <= (today - dt.date.fromisoformat(r[5])).days <= listings.KEEP_DAYS]


def combine(own, added, today):
    """Our own listings plus the dataset's, newest first, and the summary the page reads."""
    full = {slug: sorted(own[slug] + added.get(slug, []), key=lambda r: r[5], reverse=True) for slug in own}
    index = {"built": today.isoformat(), "jobs": sum(map(len, full.values())), "added": sum(len(added.get(s, [])) for s in own),
             "employers": len({r[0].lower() for rows in full.values() for r in rows}),
             "own_employers": len({r[0].lower() for rows in own.values() for r in rows}),
             "fields": {slug: len(rows) for slug, rows in full.items()}}
    return full, index


def sound(row):
    return row[7].startswith(("https://", "http://")) and row[1] and all(s in listings.STATES for s in row[3])


def check_roles(by_role, previous, floor=ROLE_FLOOR):
    total, before = sum(map(len, by_role.values())), sum((previous or {}).get("roles", {}).values())
    if total < floor:
        raise ValueError(f"only {total:,} ads across the roles; expected at least {floor:,}")
    if total < 0.7 * before:
        raise ValueError(f"the roles fell from {before:,} ads to {total:,}")
    for i, rows in by_role.items():
        if not all(map(sound, rows)):
            raise ValueError(f"{i}: a row without a web link, a title or a real state")


def check(full, index, previous, floor=FLOOR, field_floor=FIELD_FLOOR):
    """Refuses a result that looks like a broken download, so the last good one stays. A real fall this large
    is possible; to accept one, delete market/data/all and run again."""
    if index["added"] < floor:
        raise ValueError(f"only {index['added']:,} jobs from the dataset; expected at least {floor:,}")
    if previous and index["jobs"] < 0.8 * previous["jobs"]:
        raise ValueError(f"jobs fell from {previous['jobs']:,} to {index['jobs']:,}")
    for slug, rows in full.items():
        if len(rows) < field_floor:
            raise ValueError(f"{slug}: only {len(rows):,} jobs")
        before = (previous or {}).get("fields", {}).get(slug, 0)
        if len(rows) < 0.7 * before:
            raise ValueError(f"{slug}: fell from {before:,} to {len(rows):,}")
        if not all(map(sound, rows)):
            raise ValueError(f"{slug}: a row without a web link, a title or a real state")


def recover(folder):
    """An earlier run that stopped half way through the swap left the good copy under another name."""
    old = folder.with_name(folder.name + ".old")
    if old.exists() and not folder.exists():
        old.rename(folder)


def write(folder, full, index, by_role=None):
    """Everything is written beside the old copy first, then swapped in."""
    fresh, old = folder.with_name(folder.name + ".new"), folder.with_name(folder.name + ".old")
    recover(folder)
    shutil.rmtree(fresh, ignore_errors=True)
    fresh.mkdir(parents=True)
    if by_role:
        (fresh / "roles").mkdir()
    for name, rows in [*full.items(), *((f"roles/{i}", found) for i, found in (by_role or {}).items())]:
        (fresh / f"{name}.json").write_text(json.dumps({"rows": rows}, separators=(",", ":"), ensure_ascii=False), encoding="utf-8")
    (fresh / "index.json").write_text(json.dumps(index, separators=(",", ":")), encoding="utf-8")
    if folder.exists():
        shutil.rmtree(old, ignore_errors=True)
        folder.rename(old)
    try:
        fresh.rename(folder)
    except OSError:
        recover(folder)
        raise
    shutil.rmtree(old, ignore_errors=True)


def main(argv=None):
    parser = argparse.ArgumentParser(description=__doc__.split("\n")[0])
    parser.add_argument("--cache", type=Path, help="folder to keep the download in, and reuse it from")
    parser.add_argument("--source", type=Path, help="a Parquet file already on this computer, read instead of downloading")
    args = parser.parse_args(argv)
    today = dt.date.today()
    own = {path.stem: recent(json.loads(path.read_text(encoding="utf-8"))["rows"], today) for path in sorted((DATA / "listings").glob("*.json"))}
    app = json.loads((DATA / "app.json").read_text(encoding="utf-8"))
    known = {r[0].lower() for rows in own.values() for r in rows} | {c["name"].lower() for c in app["companies"]}
    recover(OUT)
    previous = json.loads((OUT / "index.json").read_text(encoding="utf-8")) if (OUT / "index.json").exists() else None

    with tempfile.TemporaryDirectory() as temp:
        # named for what it holds: an earlier download without the pay columns must not be read as if it had them
        columns = args.source or (args.cache or Path(temp)) / "columns-pay.parquet"
        columns.parent.mkdir(parents=True, exist_ok=True)
        if not columns.exists():
            if args.source:
                raise ValueError(f"no such file: {columns}")
            started = time.time()
            part = columns.with_suffix(".part")
            size = download(URL, part)
            part.replace(columns)
            print(f"downloaded {size / 1e6:.0f} MB in {time.time() - started:.0f}s")
        added = select(read(columns, today), list(own), today, known)
        by_role = select_roles(read(columns, today), today, own)

    full, index = combine(own, added, today)
    index["roles"] = {i: len(rows) for i, rows in by_role.items()}
    index["role_counts"] = {i: role_counts(rows, today) for i, rows in by_role.items()}
    check(full, index, previous)
    check_roles(by_role, previous)
    write(OUT, full, index, by_role)
    print(f"wrote {index['jobs']:,} jobs from {index['employers']:,} employers ({index['added']:,} from the dataset)")
    print(f"and {sum(index['roles'].values()):,} ads across {len(by_role)} roles")


if __name__ == "__main__":
    main()
