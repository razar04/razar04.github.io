"""Builds the job search behind the page: every US office job ad of the last 30 days, and those of large employers whose
systems give no date (scripts/undated.py), from an open dataset of company hiring sites, cut into small files by the words in the title, so a browser fetches only what a search needs.

    python scripts/build_jobs.py               # download, then write market/data/jobs/
    python scripts/build_jobs.py --cache DIR   # keep the download in DIR and reuse it
    python scripts/build_jobs.py --source FILE # read a Parquet file already here, and download nothing

The dataset is one Parquet file of about 5 GB, mostly ad text. The columns used here are fetched by byte range.
The text is read only for a stated pay range, for skills, and for whether the job manages people; none of it is kept.
Needs: pip install duckdb.

What is written, under market/data/jobs/:
  meta.json            counts, and which words have a file of their own
  suggest.json         common titles, to complete what someone types
  r/<role>.json        the ads of a job role (market/roles.json)
  w/<word>.json        the ads whose title has this word
  w/<word>/...         for the very common words: one file per state, one for remote, a summary of all of them, and
                       at_<n>.json with every ad of the n-th employer the summary lists
  w/<a>/and_<b>.json   the ads with two very common words, so "sales manager" is complete too
  w/_/<ab>.json        the ads for all rarer words starting "ab"

A file of ads is {"c": [employer, ...], "i": [the industries of each employer, as one number (scripts/industries.py)], "r": [row, ...]}, newest first, a row being
[title, employer number, place, "ny,nj", remote 0/1 (2: a remote job open to the listed states only, counted in none), days old, link, level, pay low, pay high, pay source, pay unit].
Pay is a year's figure (0 = not given); source is 1 for the ad's pay fields, 2 for its text, 3 for a visa filing, 4 for pay that could
not be read and 5 when the ad's text has not reached the source yet, as with most ads up to 3 days old; unit is "h" when
the ad gave it by the hour. Level is a position in listings.LEVELS. After those, when there are any: the skill numbers,
then 1 if the ad says the job manages people or 2 if it says nobody reports to it (scripts/people.py), then, for an ad whose
posting date was moved, how many days old its earlier date is (scripts/redated.py); "days old" is then the date it shows now.
An ad with no posting date has -1 there, and its "days old" counts from the day it was first seen, or is -1 when that is not known.
Then the years of experience the ad asks for (scripts/years.py), which also set the level where the title names none, and
last its towns, by their place in cities.json.
  cities.json          every town, with its position and how many ads name it, for a search by city and distance
  fit.json             which skills each role's ads name, for the resume page; pdf/ is the program it reads a PDF with (scripts/pdf_reader.py)
  d/<n>.json           the facts shown by the Details button (scripts/facts.py), by a code of the ad's link
  dates.bin            the dates each ad has carried, read back by the next build
  seen.bin             the ads with no posting date, and the day each was first seen, read back the same way

Dataset: https://github.com/stapply-ai/ats-scrapers (CC0, except the text of the postings, which is not republished).
"""
import argparse, collections, csv, datetime as dt, io, itertools, json, re, shutil, sys, tempfile, time, zlib
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import coverage
import facts
import industries
import geo
import listings
import outage
import parquet_columns
import pdf_reader
import pay_text
import places
import reading
import redated
import roles
import skills
import stores
import undated
import words

URL = "https://storage.stapply.ai/jobs/v1/all.parquet"
OUT = Path(__file__).resolve().parent.parent / "market" / "data" / "jobs"
COLUMNS = ("ats_type", "title", "company", "location", "locations", "country_iso", "is_remote", "url", "posted_at", "is_stale",
           "salary_min", "salary_max", "salary_currency", "salary_period", "description", "employment_type")
DAYS = 30
SPLIT = 30_000      # a word on more ads than this is cut by state
OWN = 150           # a word on fewer ads than this shares a file with others starting the same way
SKIP_SOURCES = {"builtin"}            # a job board, not an employer's own hiring system
FLOOR = 150_000                       # fewer ads than this means something is wrong with the download
SHARD = 1000                          # how many of a skill's links and places share a file
STALE = 3                             # days without a single new ad, and the dataset is not being updated
EMPLOYERS = 15                        # how many of a very common word's employers the page lists and can open
WIDE = 8                              # a remote ad open to more states than this is counted in none of them

# Office and professional work: a title needs one of these words, and none of the words below. Written for
# DuckDB's RE2 and for Python alike.
OFFICE = (r"\b(manager|mgr|analyst|engineer|director|lead|specialist|coordinator|consultant|architect|scientist|developer|designer|planner|"
          r"recruiter|accountant|controller|counsel|attorney|paralegal|executive|officer|president|vp|svp|evp|avp|strategist|writer|editor|"
          r"partner|administrator|auditor|underwriter|actuary|marketer|generalist|buyer|researcher|statistician|producer|advisor|adviser|"
          r"representative|owner|head|chief|supervisor|principal|intern|internship|programmer|bookkeeper|economist|trader|banker|sourcer|"
          r"trainer|assistant|operations|strategy|analytics|marketing|finance|receptionist|dispatcher|estimator|superintendent|inspector|"
          r"surveyor|adjuster|examiner|appraiser|negotiator|liaison|secretary|investigator|expert|agent|clerk|administration|compliance|"
          r"accounting|engineering|management|communications|recruiting|procurement|sales|product|program|project)s?\b")
NOT_OFFICE = (r"\b(store|shift|cashier|crew|barista|team member|teammate|stocker|stocking|stock associate|merchandiser|merchandising|restaurant|"
              r"server|bartender|cook|chef|dishwasher|busser|host|hostess|kitchen|culinary|food|deli|bakery|baker|grocery|produce|meat|"
              r"assistant manager|assistant (?:service|sales|store|general|shop) manager|manager in training|sales floor|sales associate|retail|key ?holder|seasonal|part[- ]?time|driver|courier|cdl|picker|packer|"
              r"loader|forklift|warehouse associate|warehouse worker|warehouse clerk|material handler|janitor|janitorial|custodian|custodial|"
              r"housekeeper|housekeeping|laundry|guard|security officer|caregiver|care ?giver|home health|aide|attendant|porter|valet|teacher|"
              r"tutor|paraprofessional|substitute|coach|rn|lpn|lvn|cna|nurse|nursing|physician|surgeon|surgical|dentist|dental|hygienist|"
              r"therapist|medical assistant|phlebotomist|phlebotomy|sonographer|radiologic|radiology|technologist|pharmacist|pharmacy|"
              r"veterinarian|veterinary|emt|paramedic|behavior|clinician|psychologist|psychiatrist|counselor|social worker|hospice|patient|"
              r"mechanic|electrician|plumber|carpenter|welder|painter|installer|hvac|technician|operator|assembler|laborer|journeyman|"
              r"lineman|roofer|landscaper|landscaping|cleaner|faculty|professor|adjunct|lecturer|postdoc|postdoctoral|deputy sheriff|police|"
              r"firefighter|correctional|teller|no experience|vacation planner|travel agent|entrepreneurial|be your own boss|commission only)s?\b")
OFFICE_RX, NOT_OFFICE_RX = re.compile(OFFICE, re.I), re.compile(NOT_OFFICE, re.I)
# a store or restaurant manager posted with the store's number or street address
NUMBERED_STORE = re.compile(r"\bgeneral manager\b.*\d|\bmanager\b.*\b\d{5}\b", re.I)


# a territory written at the end of a title: "... - AZ/N. CA", "... (Ohio/Indiana)"
TAIL = re.compile(r"(?:\s[-\u2013\u2014|]\s*|\s*[(\[]\s*|,\s*)([^-\u2013\u2014|()\[\]]{2,40})[)\]]?\s*$")
# two letters that often mean something else in a title (AR, MD, CT, NE ...) do not show a territory by themselves
VAGUE = set("al ar co ct dc de hi id in la ma md me mo ms mt ne ok or pa washington".split())


CODE = "|".join(code.upper() for code in listings.STATES)
# "NV or CA", "(TX / OK)", "Remote MD, VA, NC": state codes written as a list
CODE_LIST = re.compile(rf"\b(?:{CODE})\b\s*(?:,|/|&|\bor\b|\band\b)\s*(?:(?:or|and)\s+)?(?:{CODE})\b")
AFTER_REMOTE = re.compile(rf"(?i:\bremote\b)(\s*[\-\u2013:,(]\s*|\s+)(?:(?i:in|within)\s+)?({CODE})\b")


def ending(title):
    """The states a title ends by naming, or none when that is not clear."""
    tail = TAIL.search(title)
    if not tail:
        return set()
    names = {name.lower(): code for code, name in listings.STATES.items()}
    named, sure = set(), False
    for part in re.split(r"\s*(?:/|&|,|\band\b)\s*", tail.group(1).strip()):
        word = re.sub(r"^(?:N|S|E|W|No|So|North(?:ern)?|South(?:ern)?|East(?:ern)?|West(?:ern)?|Central)\.?\s+", "", part.strip(), flags=re.I)
        code = word.lower() if len(word) == 2 and word.isupper() and word.lower() in listings.STATES else names.get(part.strip().lower()) or names.get(word.lower())
        if not code:
            return set()
        named.add(code)
        sure = sure or (word.lower() not in VAGUE and code not in ("dc",))
    return named if sure else set()


def limited(title):
    """The states a title limits a remote job to. Wider than ending(): after "remote", or in a list, two capital
    letters are a state. "Remote OK" and "Remote MA plans" are not."""
    named = set(ending(title))
    if any(set(re.findall(r"[A-Z]{2}", found)) - {v.upper() for v in VAGUE} for found in CODE_LIST.findall(title)):
        named |= {code.lower() for code in re.findall(rf"\b(?:{CODE})\b", title)}
    for gap, code in AFTER_REMOTE.findall(title):
        if code.lower() not in VAGUE or (gap.strip() and code != "OK"):
            named.add(code.lower())
    return named


STATE_NAMES = {name.lower(): code for code, name in listings.STATES.items()}
STATE_NAMED = re.compile(r"\b(" + "|".join(sorted(map(re.escape, STATE_NAMES), key=len, reverse=True)) + r")(?!\w)", re.I)
NOT_THE_STATE = re.compile(r"\bkansas city\b|\bgeorgia[- ]pacific\b|\bnew york life\b", re.I)


def mentioned(title):
    """Every state written out in a title: "Remote NW Ohio", "(remote New York)"."""
    text, dc = re.subn(r"\bwashington,? d\.?c\.?(?!\w)", " ", title, flags=re.I)
    return {STATE_NAMES[name.lower()] for name in STATE_NAMED.findall(NOT_THE_STATE.sub(" ", text))} | ({"dc"} if dc else set())


# "Pittsburgh, PA" in a title is a place even when the two letters could mean something else
CITY_STATE = re.compile(rf"([A-Z][A-Za-z.']+(?:[ \-][A-Z][A-Za-z.']+){{0,3}}),\s*({CODE})\b")
# "(On-site)", "On-site: ...", "... - Onsite": not remote, whatever the hiring system's flag says. "Onsite Engineer" is a job.
ON_SITE = re.compile(r"\(\s*on[- ]?site\b|\bon[- ]?site\s*[:)\]]|[\-\u2013\u2014|,]\s*on[- ]?site\s*$", re.I)


def towns(title, cities):
    """The states of "City, ST" in a title. Where the letters are vague, the city has to be one of that state's."""
    return {code.lower() for city, code in CITY_STATE.findall(title) if code.lower() not in VAGUE or cities.find(city, code.lower())}


def office(title):
    title = title.replace("_", " ")          # "Clinical Nurse_Care Coordinator"
    return bool(OFFICE_RX.search(title)) and not NOT_OFFICE_RX.search(title) and not NUMBERED_STORE.search(title)


def tidy(title):
    """A title as a person would read it: no requisition numbers or stray punctuation, no shouting."""
    # a dash or apostrophe that was mangled on the way arrives as U+FFFD
    t = re.sub(r"(?<=[A-Za-z])\ufffd(?=(?:s|t|re|ve|ll|d)\b)", "'", title)
    t = " ".join(t.replace("\ufffd", "-").split())
    t = re.sub(r"^\s*[\(\[](?:USA?|U\.S\.A?\.?)[\)\]]\s*[\-:|]?\s*", "", t)      # a country tag some hiring systems put first
    t = re.sub(r"\s*[\(\[]?\b(?:req(?:uisition)?|job)\s*(?:id|no\.?|number|#)?\s*[:#\-]?\s*[A-Z]{0,4}[\-_]?\d{3,}[\)\]]?", "", t, flags=re.I)
    t = re.sub(r"\s*[(\[][^()\[\]]*(?:#|\bno\b|\bid\b)[^()\[\]]*\d{3,}[)\]]\s*$", "", t, flags=re.I)          # "(PC #: 35552)"
    cut = re.sub(r"\s*[\-\u2013\u2014|#:(\[]*\s*\b(?:JR|REQ|R)?[\-_]?(?!20[2-3]\d\b)\d{4,}[\)\]]?\s*$", "", t, flags=re.I)
    t = cut if cut.count("(") <= cut.count(")") or t.count("(") > t.count(")") else t          # "(Summer 2027)" and "(IATF 16949)" stay whole
    t = t.strip(" -\u2013\u2014|*\u2022:,/#")
    if t == t.upper() and len(t) > 6:
        t = " ".join(w if len(w) <= 3 or re.search(r"\d|&", w) else w.capitalize() for w in t.split())
    return t


# pay above this is believed only of the people who run a company
EXECUTIVE_PAY = 750_000
SINGLE_PAY = 500_000     # one figure and no range, this high, is more often a typing slip than an offer
EXECUTIVE = re.compile(r"(?i)\b(?:chief [a-z &]*officer|c[efotim]o|chro|clo|evp|executive vice president|(?<!vice )president)\b")


def unsaid(low, high):
    """The period of pay given without one: a figure of five digits is a year's, and one of two digits an hour's."""
    ends = [v for v in (low, high) if v and v > 0]
    return "" if not ends else "YEAR" if min(ends) >= 20_000 else "HOUR" if max(ends) < 100 and min(ends) >= pay_text.HOURS[0] else ""


def yearly(low, high, currency, period, title=""):
    """The pay as (low, high, unit), each end a year's figure and 0 when not given. None when it cannot be trusted."""
    period = (period or "").upper() or unsaid(low, high)
    times = pay_text.PER_YEAR.get(period)
    if not times or currency not in (None, "", "USD"):
        return None
    stated = [v for v in (low, high) if v and v > 0]
    if period != "YEAR" and any(v >= 20_000 for v in stated):
        return None            # a year's figure filed as a month's or a week's: not guessed at
    if period == "HOUR" and any(not pay_text.HOURS[0] <= v <= pay_text.HOURS[1] for v in stated):
        return None
    low, high = (v * times if v and v > 0 else 0 for v in (low, high))
    if low and high:
        low, high = min(low, high), max(low, high)
    ends = [v for v in (low, high) if v]
    runs = EXECUTIVE.search(title)
    top = pay_text.HIGHEST if runs else EXECUTIVE_PAY if low != high and low and high else SINGLE_PAY
    if not ends or period != "HOUR" and min(ends) < pay_text.LOWEST or max(ends) > top or max(ends) > pay_text.WIDEST * min(ends):
        return None
    return round(low), round(high), "h" if period == "HOUR" else ""


# Some hiring systems give a web page's own words as the employer's name: "Careers at X", "X Job Board", an address.
ADDRESS = re.compile(r"\s*\((?:https?://|www\.)[^)]*\)|\s+https?://\S+|^www\.")
RAN_ON = re.compile(r"(?<=[a-z'\u2019]{3})\. +(?:This|We|Our|Please|Apply)\b.*$")        # a sentence after the name
# Narrow on purpose: words that can belong to a real name stay. "Welcome to" goes only from a career page's own title.
BEFORE_NAME = re.compile(r"(?i)^(?:welcome to (?:the )?(?=.*\bcareer (?:center|site|page)\b)|careers at |jobs at |working at (?!heights?\b)|join the team at )")
SITE_NOTE = re.compile(r"(?i)\s*\([^)]*\bcareer site\b[^)]*\)")            # "Career Center" alone can be a school's name
AFTER_NAME = re.compile(r"(?i)(?:\s+[-\u2013|]\s+(?:(?:global|internal|corporate) )?(?:careers|all jobs)"       # set off by a dash
                        r"|(?:\s+[-\u2013|])?\s+(?:(?-i:global )|internal )?"                 # "Global" with a capital stays
                        r"(?:(?:recruitment|recruiting|careers?) (?:page|portal|site)|internal career center|job (?:board|portal)"
                        r"|candidate portal|job openings))!?$")


FOR_YEARS = re.compile(r"(?i)^for (?:nearly|almost|over|more than) \d+ years?,? +")      # "For nearly 160 years, PNC"
# one employer that posts each department's jobs under its own name
DEPARTMENT = re.compile(r"^(Charlie Health) (?:Behavioral Health Operations|Engineering, Product & Design|Clinical|Strategy & Operations|Outreach)$")
LEFTOVERS = {"internal", "external", "corporate", "global", "the", "our"}       # not an employer on its own


def employer(name):
    """The employer's name without a web page's own words. A name left empty, or as one filler word, is kept as given."""
    name = " ".join((name or "").replace("~", "-").split())          # the page puts "~" between the employers of one search
    short = DEPARTMENT.sub(r"\1", FOR_YEARS.sub("", ADDRESS.sub("", name)))
    if RAN_ON.search(short):
        short = re.sub(r" offers? .*$", "", RAN_ON.sub("", short))
    short = AFTER_NAME.sub("", SITE_NOTE.sub("", BEFORE_NAME.sub("", short)))
    if short == name:
        return name
    short = short.strip(" -\u2013|,:")
    return name if not short or short.lower() in LEFTOVERS else short


def plain(company):
    """An employer's name without punctuation, "Inc." or a country tag, so two spellings are seen as one."""
    return re.sub(r"(?: (?:inc|incorporated|corp|corporation|llc|ltd|limited|plc|us|usa))+$", "", " ".join(re.sub(r"[^a-z0-9&]+", " ", company.lower()).split()))


def one_name(companies):
    """For each plain name, the spelling used most."""
    seen = collections.defaultdict(collections.Counter)
    for company in companies:
        seen[plain(company)][company] += 1
    return {key: max(found, key=lambda name: (found[name], -len(name))) for key, found in seen.items()}


# only: the states a remote ad is open to when they are too many to count it in each; states is then empty
# first: for an ad whose date was moved, how many days old its earlier date is, else 0. shown is then the age by the date it
# gives now, and age, which everything is sorted and counted by, goes by the earlier one (at most DAYS: it is still up).
Ad = collections.namedtuple("Ad", "company title place states remote age url level low high source unit skills only team first shown years towns facts", defaults=((), 0, 0, 0, 0, (), None))
dated = lambda ad: ad.shown if ad.first else ad.age
NO_DATE = -1            # as "first": the ad gives no posting date, and "shown" counts from the day it was first seen, or is -1 too when that says nothing


KINDS = {"PART_TIME": "p", "CONTRACT": "c", "TEMPORARY": "t"}          # the hiring system's own field; full time goes without saying


RENAMED = coverage.renamed()
PAY_LEFT_OUT = {"meta", "tiktok", "bytedance"}        # their ads list pay in a part of the page the source does not pass on


def collect(records, cities, today, earlier=None, reader=None, watched=None, shown_as=None, workers=1):
    """records: (system, title, employer, location, locations JSON, remote flag, link, posted, pay low, pay high,
    currency, period, text or None, kind of employment or nothing). earlier: {code: the earlier date} of ads whose date was moved (scripts/redated.py).
    reader: gathers what tells an employer's industry (scripts/industries.py). watched: {code: (day first seen, whether that
    tells its age)} of the ads with no posting date, and shown_as: {employer: its name on the page} of those let in (scripts/undated.py).
    workers: how many processors read the texts, None for all there are (scripts/reading.py).
    Returns the ads, newest first, one per employer, title and place."""
    found, where_of, earlier = {}, {}, earlier or {}

    def wanted(record):
        """(title, employer, text) as the page has them, or None for an ad that has no place on it."""
        system, title, company, location, _, _, url, posted, *_ = record
        if not posted and (system not in undated.SYSTEMS or company not in (shown_as or {}) or undated.abroad(location)):
            return None
        name = employer(company) if posted else shown_as[company]
        company, title = RENAMED.get(name, name), tidy(title or "")
        if system in SKIP_SOURCES or not company or not title or not office(title) or stores.floor(title, company) or not (url or "").startswith(("https://", "http://")):
            return None
        return title, company, record[12]

    for record, (title, company, text), (said, shows) in reading.ahead(records, wanted, workers):
        system, given, _, location, structured, flag, url, posted, low, high, currency, period, _, *kind = record
        undated_ad = not posted
        if undated_ad:
            began, sure = (watched or {}).get(undated.key(url), (redated.number(today), 0))
            age = redated.number(today) - began
        else:
            try:
                age = (today - dt.date.fromisoformat(posted[:10])).days
            except ValueError:
                continue
        if not -1 <= age <= DAYS:
            continue
        pairs = places.parts(structured)
        labels = tuple(f"{city}, {state.upper()}" for city, state in pairs) or (location or "",)
        labels = tuple(places.marked(x) for x in labels)
        text_of_place = " | ".join([places.marked(location), *labels])
        if text_of_place not in where_of:
            where_of[text_of_place] = listings.places([places.marked(location), *labels], False)
        where = where_of[text_of_place]
        if where is None:
            continue
        states, remote = where[0], bool(where[1])
        # the system's own "remote" flag is believed only when the ad names no town or street
        if not remote and flag and not pairs and not re.search(r"\d", location or "") and not any(cities.find(location or "", s) for s in states):
            remote = True
        pay, source = yearly(low, high, currency, period, title), 1
        if not pay:
            got = said.pay
            pay, source = (yearly(got[0], got[1], "USD", got[2], title) if got else None), 2
            if pay and said.filing:
                pay, source = (0, 0, ""), 3       # the ad states a figure, but it is a visa filing's, not an offer
        if not pay:
            pay, source = (0, 0, ""), 4 if any(v and v >= 7 for v in (low, high)) or said.mentions or system in PAY_LEFT_OUT else 0 if text else 5
        # a title can say where the job is, against the listing or where the listing says nothing
        if ON_SITE.search(title):
            remote = False
        named = limited(title) if remote else ending(title)
        if remote and not states:
            named |= mentioned(title) | towns(title, cities)     # nothing else says where, so any place in the title does
        other = bool(states) and bool(named) and not named & set(states)
        narrowed = remote and bool(named)        # remote, for people in these states only
        if narrowed:
            states = tuple(sorted(named & set(states) or named))
        only = ()
        if remote and len(states) > WIDE:
            only, states = tuple(states), ()          # counted once, as remote, and under no state
        named = places.towns(places.marked(location), () if narrowed and other else pairs, states, cities)
        place = places.show(places.marked(location), (), states, remote, cities, named)
        if only and len(only) < 50:
            place = f"Remote · {len(only)} states"
        if other and not remote:
            states = ()          # listed in one state and titled for another: shown nationwide only, under neither
        key = (plain(company), roles.norm(title), tuple(states), remote, place, only)
        was = found.get(key)
        shown = max(age, 0)
        before = earlier.get(redated.key(url, given or "")) if earlier and not undated_ad else None
        first = (today - redated.DAY0).days - before if before else 0
        first = first if first - shown >= redated.GAP else 0
        age = max(shown, min(first, DAYS))
        if undated_ad:
            first = NO_DATE
            shown, age = (shown, age) if sure else (NO_DATE, DAYS)     # no known age: kept, and after everything that has one
        if was and (age, not (pay[0] or pay[1])) >= (was.age, not (was.low or was.high)):     # the newest copy, or one that lists pay
            continue
        asks, told = said.years, said.facts
        if reader:
            reader.add(company, title, said.about)
        if kind and KINDS.get(kind[0]):
            told["k"] = KINDS[kind[0]]
        found[key] = Ad(company, title, place, tuple(states), remote, age, url, listings.level(title, company, asks), pay[0], pay[1], source, pay[2], shows, only, said.people, first, shown if first else 0, asks or 0, tuple(() if other and not remote else named), told)
    names = one_name(ad.company for ad in found.values())
    # newest first; ads of the same day in a fixed mixed order, so no employer leads for its place in the alphabet
    kept = stores.branches([ad._replace(company=names[plain(ad.company)]) for ad in found.values()], roles.norm)
    return sorted(kept, key=lambda a: (a.age, zlib.crc32(a.url.encode())))


APART = {("mercy", "mercy health")}          # two hospital groups, though one lists many of the other's jobs
NOT_A_NAME = re.compile(r"(?i)\(|linkedin|\bboard$|referrals?$|recruiting$|careers?$|\bn\.?a\.?$")


def joined(ads):
    """One employer listed twice under two forms of its name, "Micron" and "Micron Technology", made one.

    Two names are one employer when one is the start of the other and enough of the smaller one's jobs (same title, same place)
    are under both. "Delta" and "Delta Dental" share hardly any, so they stay two. Where the lists are much the same, or the
    longer name only adds a note in brackets, all the ads get one name; otherwise only the repeated ads go.
    Returns (ads, {name no longer used: the name its ads are under})."""
    size, same, shared = collections.Counter(ad.company for ad in ads), collections.defaultdict(lambda: collections.defaultdict(list)), collections.defaultdict(list)
    for ad in ads:
        same[roles.norm(ad.title), ad.place][ad.company].append(ad)
    for found in same.values():
        if 1 < len(found) < 40:
            for a, b in itertools.combinations(sorted(found), 2):
                short, long = sorted((a, b), key=lambda name: len(plain(name)))
                if plain(short) and plain(long).startswith(plain(short) + " ") and (plain(short), plain(long)) not in APART:
                    shared[short, long].append(found)
    drop, now = set(), {}
    for (short, long), jobs in shared.items():
        less, more = sorted((short, long), key=lambda name: (size[name], name))
        part = len(jobs) / size[less]
        if len(jobs) < 2 or part < .3:
            continue
        note = bool(NOT_A_NAME.search(long))
        if note or part >= .4 and size[less] >= size[more] * .6:
            old, new = (long, short) if note else (short, long)
            now[old] = new
        else:
            drop.update(id(ad) for found in jobs for ad in found[less])
    for old in now:                       # a name that was itself joined to another
        while now[old] in now and now[now[old]] != old:
            now[old] = now[now[old]]
    kept = {}
    for ad in ads:
        if id(ad) not in drop:
            ad = ad._replace(company=now.get(ad.company, ad.company))
            key = (ad.company, roles.norm(ad.title), ad.place, ad.states, ad.remote, ad.only)
            was = kept.get(key)
            if not was or (ad.age, not (ad.low or ad.high)) < (was.age, not (was.low or was.high)):
                kept[key] = ad
    left = {ad.company for ad in kept.values()}
    gone = {name for name in size if name not in left and name not in now}        # every one of its ads was a repeat
    now.update({less: more for (a, b) in shared for less, more in [sorted((a, b), key=lambda name: (size[name], name))] if less in gone})
    return sorted(kept.values(), key=lambda a: (a.age, zlib.crc32(a.url.encode()))), now


def reach(a):
    """The states and remote columns. 2 in the second: open to these states only, and counted in none."""
    return (",".join(a.only), 2) if a.only else (",".join(a.states), int(a.remote))


def trimmed(tail):
    """The end of a row, without the empty values nothing follows."""
    while tail and not tail[-1]:
        tail.pop()
    return tail


def town_table(ads, positions):
    """cities.json: every town, the ones with most ads first, as [name, state, latitude, longitude, ads]. An ad names its
    towns by their place in this list. Returns that list and {(state, key): place}."""
    counts, spelled = collections.Counter(), collections.defaultdict(collections.Counter)
    for ad in ads:
        for city, state in ad.towns:
            at = (state, geo.key(city, state))
            counts[at] += 1
            spelled[at][city] += 1
    rows, number = [], {}
    for at, n in sorted(counts.items(), key=lambda item: (-item[1], item[0])):
        here = positions.get(at)
        number[at] = len(rows)
        rows.append([geo.NAMED.get(at) or max(spelled[at], key=lambda name: (spelled[at][name], name)), at[0], *((here[1], here[2]) if here else (None, None)), n])
    for at, (name, lat, lon, people) in sorted(positions.items(), key=lambda item: (-item[1][3], item[0])):
        if at not in number and people >= geo.SMALL:
            rows.append([geo.NAMED.get(at, name), at[0], lat, lon, 0])
    return rows, number


NUMBER = {}             # the towns' places in cities.json, set by index()
TRADE = {}              # {employer: its industries as one number}, set by index()


def town_numbers(ad):
    return [NUMBER[state, geo.key(city, state)] for city, state in ad.towns if (state, geo.key(city, state)) in NUMBER]


def detail_key(url):
    return f"{stamp(url)}{len(url)}"


def detail_files(ads):
    """What the Details button opens: d/<n>.json holds {link code: facts} (scripts/facts.py) for one ad in DETAILS."""
    files = collections.defaultdict(dict)
    for ad in ads:
        if ad.facts:
            files[f"d/{int(stamp(ad.url), 16) % DETAILS}.json"][detail_key(ad.url)] = ad.facts
    return files


def pack(ads, ids):
    """The file form of some ads (see the top of this file)."""
    employers, rows = {}, []
    for i in ids:
        a = ads[i]
        row = [a.title, employers.setdefault(a.company, len(employers)), a.place, *reach(a), dated(a),
               a.url, a.level, a.low, a.high, a.source, a.unit]
        rows.append(row + trimmed([list(a.skills), a.team, a.first, a.years, town_numbers(a)]))
    return {"c": list(employers), "i": [TRADE.get(company, 0) for company in employers], "r": rows}


def file_name(word):
    return word.replace("&", "_n_")


DETAILS = 1024          # as many files for the facts behind the Details button
FIRM_FILES = 1024       # every employer's ads are in one of this many files, by its name
FILLER = {"the", "of", "and", "for", "group", "company", "co"}


def firm_file(company):
    """The file with an employer's ads. market/search.js works out the same one."""
    return f"e/{int(stamp(company), 16) % FIRM_FILES}.json"


def firm_files(ads, undated=()):
    """Every employer's ads, for a search by company, and the names to find one by. c/fi.json lists each employer with a
    word starting "fi", as [name, jobs], most jobs first. firms.json has the largest, and which well-known employers are
    here and which are not. companies.csv is the whole list, to download. Jobs are counted the way the page counts them."""
    groups, titles = collections.defaultdict(list), collections.defaultdict(set)
    for i, ad in enumerate(ads):
        groups[firm_file(ad.company)].append(i)
        if ad.level:                            # internships are not in the page's default view
            titles[ad.company].add(roles.norm(ad.title))
    files, found = {path: pack(ads, ids) for path, ids in groups.items()}, collections.defaultdict(list)
    ranked = sorted(([company, len(seen)] for company, seen in titles.items()), key=lambda row: (-row[1], row[0]))
    for row in ranked:
        for start in {word[:2] for word in plain(row[0]).split() if len(word) > 1 and word not in FILLER}:
            found[start].append(row)
    for start, rows in found.items():
        files[f"c/{file_name(start)}.json"] = rows
    files["firms.json"] = {"n": len(ranked), "top": ranked[:100], "majors": coverage.report(dict(ranked), undated)}
    sheet = io.StringIO()
    out = csv.writer(sheet)
    out.writerow(["Company", "Office jobs (last 30 days, or open with no posting date)"])
    out.writerows([["'" + name if name[0] in "=+-@" else name, n] for name, n in sorted(ranked, key=lambda row: row[0].lower())])
    files["companies.csv"] = "\ufeff" + sheet.getvalue()       # the mark makes Excel read accents right
    return files


FIT = 45                # the skills kept for a role in fit.json


def fit_table(ads, by_role):
    """What each role's ads ask for, as {"all": {skill number: how many in 1,000 ads name it}, "roles": {role: {the same}}}, of the
    ads that name at least two skills. The resume page sets someone's skills beside these to suggest titles they have not held."""
    def shares(chosen, most=None):
        named = [ad.skills for ad in chosen if len(ad.skills) > 1]
        count = collections.Counter(number for skills_ in named for number in skills_)
        return {number: round(1000 * n / len(named)) for number, n in count.most_common(most) if 1000 * n >= 20 * len(named)} if len(named) >= 30 else {}
    found = {role: shares([ads[i] for i in ids], FIT) for role, ids in by_role.items()}
    every = collections.Counter(number for ad in ads if len(ad.skills) > 1 for number in ad.skills)
    total = sum(len(ad.skills) > 1 for ad in ads) or 1
    return {"all": {number: max(1, round(1000 * n / total)) for number, n in every.items()}, "roles": {role: table for role, table in found.items() if table}}


def index(ads, today, split=SPLIT, own=OWN, undated=(), positions=None, reader=None):
    """Every file to write, as {path: contents}."""
    towns, number = town_table(ads, positions or {})
    NUMBER.clear()
    NUMBER.update(number)
    TRADE.clear()
    if reader:
        TRADE.update((company, industries.number(reader.of(company))) for company in {ad.company for ad in ads})
    by_word, by_role, matched = collections.defaultdict(list), collections.defaultdict(list), {}
    for i, ad in enumerate(ads):
        for word in words.words(ad.title):
            by_word[word].append(i)
        if ad.title not in matched:
            matched[ad.title] = roles.matches(ad.title)
        for role in matched[ad.title]:
            by_role[role].append(i)
    files, shared, counts, cut = {}, collections.defaultdict(set), {}, []
    for word, ids in by_word.items():
        if len(ids) < own:
            shared[word[:2]].update(ids)
            continue
        counts[word] = len(ids)
        name = file_name(word)
        if len(ids) <= split:
            files[f"w/{name}.json"] = pack(ads, ids)
            continue
        cut.append(word)
        by_state, remote = {state: [] for state in listings.STATES}, []      # every state has a file, even an empty one
        cards = {}      # (employer, title): [employer, states, remote], the way the page counts jobs
        for i in ids:
            ad = ads[i]
            if ad.remote:
                remote.append(i)
            for state in ad.states:
                by_state[state].append(i)
            if ad.level:                        # internships are not in the page's default view
                card = cards.setdefault((ad.company.lower(), roles.norm(ad.title)), [ad.company, set(), False])
                card[1].update(ad.states)
                card[2] = card[2] or ad.remote
        for state, found in by_state.items():
            files[f"w/{name}/{state}.json"] = pack(ads, found)
        files[f"w/{name}/remote.json"] = pack(ads, remote)
        top = collections.Counter(card[0] for card in cards.values()).most_common(EMPLOYERS)
        theirs = {company: [] for company, _ in top}
        for i in ids:
            if ads[i].company in theirs:
                theirs[ads[i].company].append(i)
        for n, (company, _) in enumerate(top):
            files[f"w/{name}/at_{n}.json"] = pack(ads, theirs[company])
        files[f"w/{name}/summary.json"] = {"n": len(cards), "states": collections.Counter(s for card in cards.values() for s in card[1]),
                                           "remote": sum(card[2] for card in cards.values()), "companies": top, **pack(ads, ids[:1500])}
    for a, b in itertools.combinations(sorted(cut), 2):
        other = set(by_word[b])
        files[f"w/{file_name(a)}/and_{file_name(b)}.json"] = pack(ads, [i for i in dict.fromkeys(by_word[a]) if i in other])
    for prefix, ids in shared.items():
        files[f"w/_/{file_name(prefix)}.json"] = pack(ads, sorted(ids))
    for role, ids in by_role.items():
        files[f"r/{role}.json"] = pack(ads, ids)
    found = skill_files(ads, today, matched, files)
    files.update(firm_files(ads, undated))
    files.update(detail_files(ads))
    files["cities.json"] = {"c": towns}
    files["fit.json"] = fit_table(ads, by_role)

    titles, spelled = collections.Counter(), collections.defaultdict(collections.Counter)
    for ad in ads:
        if len(ad.title) <= 45 and not re.search(r"\d|\(|,| - ", ad.title):
            key = " ".join(roles.norm(ad.title).split())
            titles[key] += 1
            spelled[key][ad.title] += 1
    files["suggest.json"] = [[spelled[key].most_common(1)[0][0], n] for key, n in titles.most_common(2000) if n >= 20]

    states = collections.Counter(s for ad in ads for s in ad.states)
    files["meta.json"] = {
        "built": today.isoformat(), "days": DAYS, "jobs": len(ads), "employers": len({a.company for a in ads}),
        "paid": sum(a.source in (1, 2) for a in ads), "paid_text": sum(a.source == 2 for a in ads), "textless": sum("n" in (a.facts or ()) and a.first != NO_DATE for a in ads),
        "redated": sum(a.first > 0 for a in ads), "dates_since": redated.SINCE, "undated": sum(a.first == NO_DATE for a in ads),
        "remote": sum(a.remote for a in ads), "states": dict(states), "names": listings.STATES,
        "words": counts, "split": sorted(cut), "buckets": sorted(file_name(p) for p in shared),
        "roles": {role: len(ids) for role, ids in by_role.items()},
        "skills": skills.listing(found), "shard": SHARD,
        "firms": sorted(path[2:-5] for path in files if path.startswith("c/")), "firm_files": FIRM_FILES, "detail_files": DETAILS, "placed": sum(TRADE.get(a.company, 0) > 0 for a in ads),
    }
    return files


def stamp(url):
    """A short code for a posting's link. market/search.js works out the same one."""
    h, units = 2166136261, url.encode("utf-16-le")
    for i in range(0, len(units), 2):
        h = ((h ^ (units[i] | units[i + 1] << 8)) * 16777619) & 0xFFFFFFFF
    return format(h, "x")


def skill_files(ads, today, matched, files):
    """For each skill, one lean file of its ads, newest first: enough to count, filter and rank them. Their links and
    places are in files of a thousand, read only for the jobs on screen. Returns {skill number: how many ads}."""
    by_skill, primary, built = collections.defaultdict(list), {}, today.isoformat()
    # links are read only for the jobs on screen, so a posting that would otherwise look like another carries its code
    alike = lambda a: (a.company, a.title, reach(a)[0], dated(a))
    looks = collections.Counter(alike(a) for a in ads)
    for i, ad in enumerate(ads):
        for number in ad.skills:
            by_skill[number].append(i)
    for number, ids in by_skill.items():
        ids.sort(key=lambda i: ads[i].age)            # stable: a day's ads stay in the order they came
        employers, rows = {}, []
        for i in ids:
            a = ads[i]
            if a.title not in primary:
                primary[a.title] = roles.primary(a.title, matched[a.title])
            rows.append([a.title, employers.setdefault(a.company, len(employers)), *reach(a), dated(a),
                         a.level, a.low, a.high, a.source, a.unit, list(a.skills), primary[a.title]]
                        + trimmed(["" if looks[alike(a)] == 1 else stamp(a.url), a.team, a.first, a.years, town_numbers(a)]))
        name = f"s/{skills.IDS[number]}"
        files[f"{name}.json"] = {"b": built, "c": list(employers), "i": [TRADE.get(company, 0) for company in employers], "r": rows}
        for n in range(0, len(ids), SHARD):
            files[f"{name}/{n // SHARD}.json"] = {"b": built, "r": [[ads[i].url, ads[i].place] for i in ids[n:n + SHARD]]}
    return {number: len(ids) for number, ids in by_skill.items()}


def check(ads, files, previous, floor=FLOOR):
    """Refuses a result that looks like a broken download, so the last good one stays. A real fall this large
    is possible; to accept one, delete market/data/jobs and run again."""
    meta = files["meta.json"]
    if len(ads) < floor:
        raise ValueError(f"only {len(ads):,} ads; expected at least {floor:,}")
    newest = min(a.age for a in ads)
    if newest > STALE:
        raise ValueError(f"the newest ad is {newest} days old: the dataset has stopped updating")
    if previous and len(ads) < 0.7 * previous["jobs"]:
        raise ValueError(f"ads fell from {previous['jobs']:,} to {len(ads):,}")
    for role, before in (previous or {}).get("roles", {}).items():
        if before >= 500 and meta["roles"].get(role, 0) < 0.5 * before:
            raise ValueError(f"{role}: fell from {before:,} to {meta['roles'].get(role, 0):,}")
    missing = [path for path in expected(files) if path not in files]
    if missing:
        raise ValueError(f"{len(missing)} files the page would ask for are not there, such as {missing[0]}")
    bad = [a for a in ads if not (a.url.startswith(("https://", "http://")) and a.title and 0 <= a.age <= DAYS
                                  and all(s in listings.STATES for s in (*a.states, *a.only)))]
    if bad:
        raise ValueError(f"an ad without a web link, a title, a recent date or a real state: {bad[0]}")
    raw = [a for a in ads if re.search(r"\d|\(|\|", re.sub(r"^Remote · \d+ states$", "", a.place).split(" +")[0])]
    if raw:
        raise ValueError(f"a raw location would reach the page: {raw[0].place}")


def expected(files):
    """Every file of ads that market/search.js can ask for, given meta.json and the summaries it leads to. A missing
    one is a broken build."""
    meta = files["meta.json"]
    paths = [f"r/{role}.json" for role in meta["roles"]] + [f"w/_/{bucket}.json" for bucket in meta["buckets"]]
    names = [f"c/{start}.json" for start in meta["firms"]]
    paths += ["firms.json", "companies.csv", *names, *sorted({firm_file(company) for path in names for company, _ in files.get(path, [])})]
    for skill in meta["skills"]:
        if skill["n"]:
            paths += [f"s/{skill['id']}.json", *(f"s/{skill['id']}/{n}.json" for n in range((skill["n"] - 1) // meta["shard"] + 1))]
    for word in meta["words"]:
        name = file_name(word)
        if word not in meta["split"]:
            paths.append(f"w/{name}.json")
            continue
        listed = files.get(f"w/{name}/summary.json", {}).get("companies", [])
        paths += [f"w/{name}/{x}.json" for x in [*listings.STATES, "remote", "summary", *(f"at_{n}" for n in range(len(listed)))]]
    return paths + [f"w/{file_name(a)}/and_{file_name(b)}.json" for a, b in itertools.combinations(meta["split"], 2)]


def recover(folder):
    """An earlier run that stopped half way through the swap left the good copy under another name."""
    old = folder.with_name(folder.name + ".old")
    if old.exists() and not folder.exists():
        old.rename(folder)


def write(folder, files):
    """Everything is written beside the old copy first, then swapped in."""
    fresh, old = folder.with_name(folder.name + ".new"), folder.with_name(folder.name + ".old")
    recover(folder)
    shutil.rmtree(fresh, ignore_errors=True)
    size = 0
    for path, contents in files.items():
        target = fresh / path
        target.parent.mkdir(parents=True, exist_ok=True)
        text = contents if isinstance(contents, (str, bytes)) else json.dumps(contents, separators=(",", ":"), ensure_ascii=False)
        size += target.write_bytes(text if isinstance(text, bytes) else text.encode("utf-8"))
    if folder.exists():
        shutil.rmtree(old, ignore_errors=True)
        folder.rename(old)
    try:
        fresh.rename(folder)
    except OSError:
        recover(folder)
        raise
    shutil.rmtree(old, ignore_errors=True)
    return size


def read(path, today, known=()):
    """(cities, records) from the Parquet file. known: the employers whose undated ads are wanted too. A file without the ad text gives pay from the pay fields only."""
    import duckdb                        # only this step needs it, so the tests run without it
    con = duckdb.connect()
    columns = {name for name, in con.execute("select name from parquet_schema(?)", [str(path)]).fetchall()}
    cities = places.Cities()
    seen = con.execute("select locations from read_parquet(?) where country_iso = 'US' and locations is not null and locations != ''", [str(path)])
    while batch := seen.fetchmany(100_000):
        for structured, in batch:
            cities.add(places.parts(structured))
    text = "description" if "description" in columns else "null"      # for pay the fields do not give, and for skills
    kind = "employment_type" if "employment_type" in columns else "null"
    cursor = con.execute(
        "select ats_type, title, company, location, locations, is_remote, url, posted_at, "
        f"salary_min, salary_max, salary_currency, salary_period, {text}, {kind} from read_parquet(?) "
        "where country_iso = 'US' and (posted_at >= ? and posted_at < ? or posted_at is null and list_contains(?, company)) and not coalesce(is_stale, false) "
        "and title is not null and company is not null and url is not null "
        "and regexp_matches(title, ?, 'i') and not regexp_matches(title, ?, 'i')",
        [str(path), (today - dt.timedelta(days=DAYS)).isoformat(), (today + dt.timedelta(days=2)).isoformat(), list(known), OFFICE, NOT_OFFICE])

    def records():
        while batch := cursor.fetchmany(20_000):
            yield from batch
    return cities, records()


def every_date(path):
    """(system, link, title, posted) of every dated US office ad, however old: an ad from last spring can be given today's date."""
    import duckdb
    cursor = duckdb.connect().execute(
        "select ats_type, url, title, posted_at from read_parquet(?) where country_iso = 'US' and posted_at is not null and not coalesce(is_stale, false) "
        "and title is not null and url is not null and regexp_matches(title, ?, 'i') and not regexp_matches(title, ?, 'i')", [str(path), OFFICE, NOT_OFFICE])
    while batch := cursor.fetchmany(50_000):
        yield from batch


def back_on(path, systems):
    """The US employers with an ad from one of these hiring systems in the dataset today, however old the ad."""
    import duckdb
    return {company for company, in duckdb.connect().execute(
        "select distinct company from read_parquet(?) where list_contains(?, ats_type) and country_iso = 'US' and company is not null and not coalesce(is_stale, false)",
        [str(path), list(systems)]).fetchall()}


def dateless(path):
    """(system, employer, link) of every US office ad that gives no posting date."""
    import duckdb
    return duckdb.connect().execute(
        "select ats_type, company, url from read_parquet(?) where country_iso = 'US' and posted_at is null and not coalesce(is_stale, false) "
        "and company is not null and url is not null and regexp_matches(title, ?, 'i') and not regexp_matches(title, ?, 'i')", [str(path), OFFICE, NOT_OFFICE]).fetchall()


def main(argv=None):
    parser = argparse.ArgumentParser(description=__doc__.split("\n")[0])
    parser.add_argument("--cache", type=Path, help="folder to keep the download in, and reuse it from")
    parser.add_argument("--source", type=Path, help="a Parquet file already on this computer, read instead of downloading")
    parser.add_argument("--towns", type=Path, help="a copy of the GeoNames file, read instead of downloading it")
    parser.add_argument("--today", type=dt.date.fromisoformat, default=dt.date.today(), help="the day to count ad ages from")
    args = parser.parse_args(argv)
    recover(OUT)
    previous = json.loads((OUT / "meta.json").read_text(encoding="utf-8")) if (OUT / "meta.json").exists() else None

    with tempfile.TemporaryDirectory() as temp:
        columns = args.source or (args.cache or Path(temp)) / "columns-text.parquet"
        if not columns.exists():
            if args.source:
                raise ValueError(f"no such file: {columns}")
            columns.parent.mkdir(parents=True, exist_ok=True)
            started, part = time.time(), columns.with_suffix(".part")
            size = parquet_columns.download(URL, part, COLUMNS)
            part.replace(columns)
            print(f"downloaded {size / 1e6:.0f} MB in {time.time() - started:.0f}s", flush=True)
        started = time.time()
        without = dateless(columns)
        seen, watched = undated.update(redated.load(OUT, undated.LIVE, undated.FILE), without, args.today)
        shown_as = undated.names({company for system, company, _ in without if system in undated.SYSTEMS}, employer)
        cities, records = read(columns, args.today, shown_as)
        back = {RENAMED.get(employer(company), employer(company)) for company in back_on(columns, outage.SYSTEMS)}
        history, earlier, swept = redated.update(redated.load(OUT), every_date(columns), args.today, redated.seed())
        if swept:
            print(f"::warning title=Posting dates all moved at once::{', '.join(sorted(swept))}: these ads are not marked as re-dated")
        reader = industries.Reader()
        ads, renamed = joined(collect(records, cities, args.today, earlier, reader, watched, shown_as, None))
        print(f"read {len(ads):,} ads in {time.time() - started:.0f}s; {len(renamed)} employers were listed under two names", flush=True)
        positions = geo.positions(OUT / "cities.json", args.towns)

    files = index(ads, args.today, undated={company for _, company, _ in without}, positions=positions, reader=reader)
    files["meta.json"]["renamed"] = renamed
    offline = outage.down(args.today, files["firms.json"]["majors"]["missing"], {ad.company for ad in ads if ad.level}, back, plain)
    if offline:
        files["firms.json"]["down"] = offline
        files["meta.json"]["down"] = [len(offline["large"]), len(offline["other"])]
    files["dates.bin"] = redated.pack(history)
    files[undated.FILE] = redated.pack(seen)
    files.update(pdf_reader.files(OUT))
    files["meta.json"]["pdf"] = "pdf/pdf.js" in files
    check(ads, files, previous)
    before, now = OUT / "firms.json", files["firms.json"]["majors"]
    gone = coverage.lost(json.loads(before.read_text(encoding="utf-8"))["majors"] if before.exists() else None, now)
    print(f"large employers: {len(now['included'])} here, {len(now['undated'])} without dates, {len(now['missing'])} not in the source")
    if offline:
        print(f"hiring sites down with iCIMS: {len(offline['large'])} large employers and {len(offline['other']):,} others; {len(back):,} employers on it have ads")
    if gone:
        print(f"::warning title=Large employers gone since the last run::{', '.join(gone)}")       # shown on the run's page on GitHub
    size = write(OUT, files)
    meta = files["meta.json"]
    print(f"dates: {len(history):,} ads remembered; {meta['redated']:,} of the ads shown had an earlier date")
    print(f"no posting date: {len(seen):,} ads watched, {meta['undated']:,} of them shown, from {len(set(shown_as.values())):,} large employers")
    print(f"wrote {meta['jobs']:,} ads from {meta['employers']:,} employers, {meta['paid']:,} with pay "
          f"({meta['paid_text']:,} of them read from the ad text), {meta['placed']:,} at employers of a known industry; {len(files):,} files, {size / 1e6:.0f} MB")


if __name__ == "__main__":
    main()
