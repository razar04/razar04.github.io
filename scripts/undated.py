"""Jobs whose hiring system gives no posting date: Google, Meta, Tesla and every employer on SAP SuccessFactors, among others.

Most of these are left out, since nothing says they are recent. Those of the large employers in scripts/majors.txt are let in,
because people look for them by name, and the page says "No posting date" on each. None is given a made-up date.

Their real age can still be learned by watching. Every build notes the links it meets (market/data/jobs/seen.bin), so an ad
that was not there the day before is known to be new, and the page can say when it was first seen. From then on it is counted,
sorted and dropped after 30 days like any other. The ads that were already up on the first day have no known age; they go 30
days after that, when they are known to be older than the rest of what the page shows.

All undated ads are noted, not only the large employers', so that more of them can be let in later with their ages known.
The file is 12 bytes an ad: 6 of a hash of its link, the day it was first seen, 1 when that day tells its age, the last day it was there."""
import collections, hashlib, re

import coverage, redated

FILE = "seen.bin"
LIVE = redated.LIVE.replace("dates.bin", FILE)
# Hiring systems that large employers run themselves. On the others anyone can open an account in a large firm's name: one of
# them had 112 "Lockheed Martin" jobs that Lockheed Martin does not list.
SYSTEMS = {"successfactors", "avature", "brassring", "taleo", "taleo_enterprise", "workday", "phenom", "talentbrew", "jobvite", "peopleadmin",
           "career_site", "google", "meta", "tesla", "tiktok", "bytedance"}
NEW = .3              # when more than this share of an employer's ads are new at once, its list has just arrived and says nothing of their age
ENOUGH = 4            # an employer with fewer ads than this may well replace half of them in a day
WORDS = re.compile(r"(?<=/job/)[^/]+/(?=\d{5,}/?$)")


def key(url):
    """The ad's link, without the title and town many of them hold: an ad keeps its number when those are corrected."""
    return hashlib.blake2b(WORDS.sub("", url).encode(), digest_size=6).digest()


def update(seen, rows, today):
    """rows: (hiring system, employer, link) of every undated ad there is today. seen: what the last build kept.
    Returns what to keep, and {code: (day first seen, whether that tells its age)} for today's ads."""
    day, theirs = redated.number(today), collections.defaultdict(set)
    for system, company, url in rows:
        theirs[system, company].add(key(url))
    now = {}
    for codes in theirs.values():
        known = codes & seen.keys()
        fresh = len(codes) - len(known)
        tells = bool(known) and (fresh <= NEW * len(codes) or len(codes) < ENOUGH)
        for code in codes:
            first, sure, _ = seen.get(code, (day, int(tells), day))
            now[code] = min(now.get(code, (first, sure)), (first, sure))
    kept = {code: row for code, row in seen.items() if code not in now and row[2] >= day - redated.KEEP}
    kept.update({code: (first, sure, day) for code, (first, sure) in now.items()})
    return kept, now


def names(companies, clean=lambda name: name):
    """companies: every employer with undated ads, as the source writes it.
    Returns {as the source writes it: as the page shows it} for the large ones."""
    spelled, own, found = coverage.spellings(), coverage.own_names(), {}
    for company in companies:
        name = clean(company)
        main, unlike = spelled.get(coverage.core(name), (None, ()))
        if main and name not in unlike and company not in unlike:
            found[company] = name if coverage.core(name) in own else main
    return found


# Ads abroad that the source files under the United States: "Pune, MH, IN, 411001" (India, not Indiana), "CA-Ontario-Windsor", "IND-27, IN"
CODE = re.compile(r"[A-Z]{2}")
ELSEWHERE = re.compile(r"IND-\d|CA-(?:Alberta|British Columbia|Manitoba|New Brunswick|Nova Scotia|Ontario|Quebec|Saskatchewan)\b|North York, CA|Camana Bay, KY|Bar Lev, IL|Tahliwal, IN|Kejayan|CABA, AR")


def abroad(location):
    """Two codes one after the other are a region and its country, and here the country is not US."""
    parts = [part.strip() for part in (location or "").split(",")]
    return bool(ELSEWHERE.match(location or "")) or any(CODE.fullmatch(a) and CODE.fullmatch(b) and a != b and "US" not in parts for a, b in zip(parts, parts[1:]))
