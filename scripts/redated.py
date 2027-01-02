"""Remembers the posting dates each ad has carried, so an old ad given a new date is not shown as new.

Employers can put a fresh date on an ad that has been up for weeks. One day's list cannot show that, so every build
keeps, for each ad, the earliest date it has carried. The file travels with the site's own data
(market/data/jobs/dates.bin), so nothing else is needed to keep it: no server, no database, no account.

An ad is the same one when its link and its title are the same. An ad deleted and posted again under a new link is not
recognised. A changed date is a fact about the ad and nothing more: the job may have reopened, or the employer's system may
do it by itself. The page gives both dates and draws no conclusion.

The file is 12 bytes an ad: 6 of a hash of the link and title, then the earliest date, the latest date and the day the ad was
last seen, each as days since 1970. It starts empty. scripts/redated_seed.txt, when there is one, gives it earlier dates to
start from: a line for each site and under it its ads, as path and earlier date, found by comparing two days' datasets."""
import collections, datetime as dt, hashlib, struct, time, urllib.error, urllib.request
from pathlib import Path

GAP = 7               # days a date must move before it counts
KEEP = 120            # days an ad is remembered after it was last seen
# A hiring system whose dates all move at once has changed what it reports, or dates every ad by itself: no ad of it is marked.
SWEEP, ENOUGH = .2, 200
LIVE = "https://razar04.github.io/market/data/jobs/dates.bin"
SEED = Path(__file__).resolve().parent / "redated_seed.txt"
ROW = struct.Struct("<6sHHH")
SINCE = "2026-12-30" if SEED.exists() else "2027-01-01"          # the first day whose dates are known
DAY0 = dt.date(1970, 1, 1)
number = lambda day: (day - DAY0).days


def key(url, title):
    return hashlib.blake2b(f"{url}\n{' '.join(title.lower().split())}".encode(), digest_size=6).digest()


def unpack(data):
    """{code: (earliest, latest, last seen)}"""
    if len(data) % ROW.size:
        raise ValueError("the file of earlier dates is damaged")
    return {code: (first, last, seen) for code, first, last, seen in ROW.iter_unpack(data)}


def pack(history):
    return b"".join(ROW.pack(code, *history[code]) for code in sorted(history))


def seed(path=SEED):
    """{link: earliest date}"""
    found, site = {}, ""
    for line in path.read_text(encoding="utf-8").splitlines() if path.exists() else ():
        if line.startswith("http"):
            site = line
        elif line:
            rest, day = line.rsplit(" ", 1)
            found[site + rest] = number(dt.date.fromisoformat(day))
    return found


def load(folder, live=LIVE, name="dates.bin", tries=4):
    """What the last build kept: from the set of jobs already here, or else from the live site. A site that has never had the
    file gives nothing; one that cannot be reached stops the build, so that the dates kept so far are never written over."""
    here = Path(folder) / name
    if here.exists():
        return unpack(here.read_bytes())
    for turn in range(tries):
        try:
            with urllib.request.urlopen(urllib.request.Request(live, headers={"User-Agent": "job-market-dashboard/1.0"}), timeout=120) as reply:
                return unpack(reply.read())
        except urllib.error.HTTPError as error:
            if error.code == 404:
                return {}
            problem = error
        except OSError as error:
            problem = error
        time.sleep(5 * turn)
    raise ValueError(f"could not read the earlier posting dates from the live site: {problem}")


def update(history, rows, today, start=None):
    """rows: (hiring system, link, title, posted) of every dated ad there is today, old ones too.
    Returns the new history, {code: the earlier date} for the ads whose date has moved, and the systems left out."""
    now, limit, start = {}, number(today) + 1, start or {}
    for system, url, title, posted in rows:
        try:
            day = number(dt.date.fromisoformat(posted[:10]))
        except (TypeError, ValueError):
            continue
        if 0 < day <= limit:
            code = key(url, title)
            if code not in now or day < now[code][1]:            # one link listed twice: the older of its dates
                now[code] = (system, day, start.get(url, day))
    known, moved = collections.Counter(), collections.Counter()
    for code, (system, day, _) in now.items():
        if code in history:
            known[system] += 1
            moved[system] += day - history[code][1] >= GAP
    swept = {system for system, n in known.items() if n >= ENOUGH and moved[system] > n * SWEEP}
    earlier, kept = {}, {code: row for code, row in history.items() if row[2] >= number(today) - KEEP and code not in now}
    for code, (system, day, began) in now.items():
        was = history.get(code)
        first = min(day, was[0]) if was and not (system in swept and day - was[1] >= GAP) else day
        first = min(first, began)
        if day - first >= GAP:
            earlier[code] = first
        kept[code] = (first, day, number(today))
    return kept, earlier, swept
