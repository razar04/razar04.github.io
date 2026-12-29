"""Adds every recent US job in the 20 fields from an open dataset of company hiring sites.

    python scripts/open_jobs.py               # download, then write market/data/all/
    python scripts/open_jobs.py --cache DIR   # keep the download in DIR and reuse it

The dataset is one Parquet file of over 5 GB, mostly job descriptions. Only the columns used here are fetched
(about 0.3 GB), by byte range, into a local file that DuckDB then reads. Needs: pip install duckdb.

The result is too big to keep in git history, so market/data/all/ is ignored by git. Without it the page
shows the listings from the employers we read ourselves, as before.

Dataset: https://github.com/stapply-ai/ats-scrapers (CC0, except the text of the postings, which is not used).
"""
import argparse, concurrent.futures as cf, datetime as dt, json, os, re, shutil, struct, subprocess, sys, tempfile, time, urllib.request
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import listings

URL = "https://storage.stapply.ai/jobs/v1/all.parquet"
DATA = Path(__file__).resolve().parent.parent / "market" / "data"
OUT = DATA / "all"
AGENT = "job-market-dashboard/1.0"
COLUMNS = ("ats_type", "title", "company", "location", "country_iso", "is_remote", "url", "posted_at", "is_stale")
SKIP_SOURCES = {"builtin"}            # a job board, not an employer's own hiring system
# Store, restaurant and driving work. Only looked for in the fields where such ads are common: elsewhere the
# same words mean office work ("Data Store Engineer", "Service Delivery Manager", "device driver").
FRONT_LINE_FIELDS = {"sales", "service", "mgmt", "logistics"}
FRONT_LINE = re.compile(r"\b(sales associate|store|shift|cashier|crew|barista|retail|key ?holder|team member|stock(er)?|merchandis\w*|restaurant|"
                        r"assistant manager|sales floor|seasonal|part[- ]time|driver|customer service associate|"
                        r"service advisor|beauty advisor|sales advisor|brand ambassador)\b", re.I)
FLOOR = 50_000                        # fewer added jobs than this means something is wrong with the download
FIELD_FLOOR = 500                     # and so does any one field with fewer than this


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
        "select ats_type, title, company, location, is_remote, url, posted_at from read_parquet(?) "
        "where country_iso = 'US' and posted_at >= ? and posted_at < ? and not coalesce(is_stale, false) "
        "and title is not null and company is not null and url is not null", [str(path), since, until])
    while batch := cursor.fetchmany(100_000):
        yield from batch


# ---------- choosing and combining ----------

def select(records, slugs, today, known):
    """records: (source, title, company, location, remote, url, posted). known: employers we read ourselves,
    in lower case, left to our own collector. Returns {field: rows} in the page's listing form."""
    fits, boards = {}, {}
    for source, title, company, location, remote, url, posted in records:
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
        if any(not (r[7].startswith(("https://", "http://")) and r[1] and all(s in listings.STATES for s in r[3])) for r in rows):
            raise ValueError(f"{slug}: a row without a web link, a title or a real state")


def recover(folder):
    """An earlier run that stopped half way through the swap left the good copy under another name."""
    old = folder.with_name(folder.name + ".old")
    if old.exists() and not folder.exists():
        old.rename(folder)


def write(folder, full, index):
    """Everything is written beside the old copy first, then swapped in."""
    fresh, old = folder.with_name(folder.name + ".new"), folder.with_name(folder.name + ".old")
    recover(folder)
    shutil.rmtree(fresh, ignore_errors=True)
    fresh.mkdir(parents=True)
    for slug, rows in full.items():
        (fresh / f"{slug}.json").write_text(json.dumps({"rows": rows}, separators=(",", ":"), ensure_ascii=False), encoding="utf-8")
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
    args = parser.parse_args(argv)
    today = dt.date.today()
    own = {path.stem: recent(json.loads(path.read_text(encoding="utf-8"))["rows"], today) for path in sorted((DATA / "listings").glob("*.json"))}
    app = json.loads((DATA / "app.json").read_text(encoding="utf-8"))
    known = {r[0].lower() for rows in own.values() for r in rows} | {c["name"].lower() for c in app["companies"]}
    recover(OUT)
    previous = json.loads((OUT / "index.json").read_text(encoding="utf-8")) if (OUT / "index.json").exists() else None

    with tempfile.TemporaryDirectory() as temp:
        columns = (args.cache or Path(temp)) / "columns.parquet"
        columns.parent.mkdir(parents=True, exist_ok=True)
        if not columns.exists():
            started = time.time()
            part = columns.with_suffix(".part")
            size = download(URL, part)
            part.replace(columns)
            print(f"downloaded {size / 1e6:.0f} MB in {time.time() - started:.0f}s")
        added = select(read(columns, today), list(own), today, known)

    full, index = combine(own, added, today)
    check(full, index, previous)
    write(OUT, full, index)
    print(f"wrote {index['jobs']:,} jobs from {index['employers']:,} employers ({index['added']:,} from the dataset)")


if __name__ == "__main__":
    main()
