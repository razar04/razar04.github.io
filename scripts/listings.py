"""Turns the raw company job boards into a short list of recent US roles for each of the 20 fields.

The field is guessed from the job title, so some roles are missed or misfiled. The page says so.
"""
import collections, datetime as dt, re

KEEP_DAYS = 60

STATES = {
    'al': 'Alabama', 'ak': 'Alaska', 'az': 'Arizona', 'ar': 'Arkansas', 'ca': 'California', 'co': 'Colorado', 'ct': 'Connecticut', 'de': 'Delaware',
    'dc': 'District of Columbia', 'fl': 'Florida', 'ga': 'Georgia', 'hi': 'Hawaii', 'id': 'Idaho', 'il': 'Illinois', 'in': 'Indiana', 'ia': 'Iowa',
    'ks': 'Kansas', 'ky': 'Kentucky', 'la': 'Louisiana', 'me': 'Maine', 'md': 'Maryland', 'ma': 'Massachusetts', 'mi': 'Michigan', 'mn': 'Minnesota',
    'ms': 'Mississippi', 'mo': 'Missouri', 'mt': 'Montana', 'ne': 'Nebraska', 'nv': 'Nevada', 'nh': 'New Hampshire', 'nj': 'New Jersey',
    'nm': 'New Mexico', 'ny': 'New York', 'nc': 'North Carolina', 'nd': 'North Dakota', 'oh': 'Ohio', 'ok': 'Oklahoma', 'or': 'Oregon',
    'pa': 'Pennsylvania', 'ri': 'Rhode Island', 'sc': 'South Carolina', 'sd': 'South Dakota', 'tn': 'Tennessee', 'tx': 'Texas', 'ut': 'Utah',
    'vt': 'Vermont', 'va': 'Virginia', 'wa': 'Washington', 'wv': 'West Virginia', 'wi': 'Wisconsin', 'wy': 'Wyoming'}


def rx(pattern):
    return re.compile(pattern, re.I)


# First match wins. Role words beat topic words: a "Software Engineer, Analytics" is software.
RULES = [
    (None, rx(r"\bproduct (manager|management|lead|director|owner|designer|design)\b")),  # no matching Indeed field
    ("sales", rx(r"account executive|solutions? (engineer|architect|consultant)|sales engineer|\bsdr\b|\bbdr\b|sales (development|representative)|business development")),
    ("software", rx(r"software (engineer|developer|development)|\bswe\b|(backend|back[- ]end|frontend|front[- ]end|full[- ]?stack|mobile|ios|android|web) (engineer|developer)|machine learning engineer|\bml engineer|firmware (engineer|developer)")),
    ("data", rx(r"\bdata (analyst|scien\w*|analytics|engineer\w*|analysis)\b|analytics engineer|business intelligence|\bbi (analyst|developer|engineer|manager)\b|statistician|decision scien|\b(analyst|scientist)\b[^,;|]{0,30}\banalytics\b|\banalytics\b[^,;|]{0,30}\b(analyst|scientist|manager|lead|director|associate|specialist|intern|partner)\b|\b(manager|director|head|lead)\b[, ]{1,3}(of )?analytics\b|\bsales analytics\b|\bdata science\b")),
    ("service", rx(r"customer (support|service|success|care|experience)|support (specialist|associate|representative|advocate)|client service")),
    ("hr", rx(r"recruit|talent|\bsourcer\b|people (partner|operations|ops|team|business)|human resources|\bhr\b|compensation|benefits")),
    ("marketing", rx(r"marketing|\bbrand\b|demand gen|\bseo\b|lifecycle|growth (manager|lead|marketer)")),
    ("media", rx(r"\bcommunications\b|content (writer|strategist|designer|producer|manager|marketing)|public relations|\beditor\b|\bwriter\b|videograph|photograph|social media")),
    ("accounting", rx(r"account(ant|ing)\b|\bcontroller\b|payroll|accounts (payable|receivable)|\btax\b|\baudit|financial analyst|finance analyst|bookkeep")),
    ("insurance", rx(r"insurance|underwrit|\bclaims\b|actuar")),
    ("finance", rx(r"\brisk\b|\bfraud\b|\bcredit\b|treasury|investment|\bfp&a\b|financ(e|ial)|\baml\b|banking|\bbsa\b")),
    ("logistics", rx(r"supply chain|logistics|procurement|\bbuyer\b|sourcing (manager|specialist|lead)|dispatch|inventory|fulfil|material planner|warehouse (planner|coordinator)")),
    ("pm", rx(r"(project|program) (manager|management|coordinator|lead)|\bpmo\b|\btpm\b|scrum master")),
    ("admin", rx(r"administrative|executive assistant|office (manager|coordinator|assistant|administrator)|receptionist|workplace (coordinator|associate)")),
    ("itops", rx(r"devops|\bsre\b|site reliability|infrastructure engineer|network (engineer|administrator)|\bit support|help ?desk|system administrator|sysadmin|cloud engineer|data ?center|it operations")),
    ("itsys", rx(r"security (engineer|analyst)|\bit (manager|analyst|systems)|business systems|salesforce (admin|developer)|\berp\b|systems analyst|netsuite|workday (analyst|admin)")),
    ("eleceng", rx(r"electrical|controls engineer|\brf\b|power electronics|avionics|\bpcb\b|\bfpga\b|\basic\b|silicon|hardware engineer")),
    ("mecheng", rx(r"mechanical|propulsion|thermal|structures engineer|fluids")),
    ("civeng", rx(r"civil engineer|structural engineer|environmental health|\behs\b|safety (specialist|engineer|manager)")),
    ("indeng", rx(r"manufacturing engineer|process engineer|industrial engineer|quality engineer|production engineer|systems engineer|supplier (quality|development)")),
    ("sales", rx(r"\bsales\b|account (manager|director)|partnerships?\b|go-to-market|\bgtm\b|revenue op|deal desk")),
    ("mgmt", rx(r"general manager|operations manager|shift (lead|manager|supervisor)|store manager|strategy (&|and) operations|strategic operations|business operations|chief of staff|\bbiz ?ops\b")),
    ("software", rx(r"\bdeveloper\b|programmer")),
]

LEVELS = ["Intern / new grad", "Early career", "Mid-level", "Senior", "Manager", "Staff / lead", "Director+"]

CODE_RX = re.compile(r"(?:,\s*|\bUS-|\bRemote - )(AL|AK|AZ|AR|CA|CO|CT|DE|DC|FL|GA|HI|ID|IL|IN|IA|KS|KY|LA|ME|MD|MA|MI|MN|MS|MO|MT|NE|NV|NH|NJ|NM|NY|NC|ND|OH|OK|OR|PA|RI|SC|SD|TN|TX|UT|VT|VA|WA|WV|WI|WY)\b")
CITY = {"san francisco": "ca", "bay area": "ca", "palo alto": "ca", "mountain view": "ca", "san mateo": "ca", "los angeles": "ca", "new york city": "ny",
        "nyc": "ny", "seattle": "wa", "bellevue": "wa", "austin": "tx", "boston": "ma", "chicago": "il", "atlanta": "ga", "denver": "co",
        "jersey city": "nj", "hoboken": "nj", "kansas city": "mo", "dallas": "tx", "houston": "tx"}
NON_US = rx(r"canada|united kingdom|\buk\b|ireland|india|singapore|japan|germany|france|spain|poland|netherlands|australia|korea|mexico|brazil|israel|china|taiwan|saudi|emirates|dubai|london|dublin|toronto|bengaluru|tokyo|paris|berlin|sydney|amsterdam|emea|apac|latam|europe")
# CA, DE, IN, CO and IL are country codes as well as states: after one of these cities or provinces, it is the country
COUNTRY_CODE = rx(r"\b(?:(?:toronto|vancouver|montr[e\u00e9]al|ottawa|calgary|waterloo|ON|BC|QC|AB),\s*CA|(?:berlin|munich|hamburg|frankfurt|cologne),\s*DE"
                  r"|(?:bengaluru|bangalore|hyderabad|pune|mumbai|new delhi|gurgaon|gurugram|noida|chennai),\s*(?:[A-Z]{2},\s*)?IN"
                  r"|(?:bogot[a\u00e1]|medell[i\u00ed]n),\s*CO|tel aviv,\s*IL)\b")
REMOTE = rx(r"remote|distributed|work from home|anywhere")
# "Remote within Canada or United States": the US is named as somewhere the remote role can sit, with no office wording between
DC = rx(r"washington,?\s*(?:district of columbia|d\.?\s?c\b\.?)|district of columbia")
FRIENDLY = rx(r"remote[\s-]*friendly")   # in practice hybrid or flexible: never enough to call a role remote
REMOTE_IN_US = rx(r"\bremote\b(?![\s-]*friendly)(?:(?!hybrid|on-?site|office|in-person).)*?(?:\bunited states\b|\busa\b|\bu\.s\.|\bus\b)")
# words that say how someone works, not where: what is left after removing them is a place
NOT_A_PLACE = rx(r"\b(remote|distributed|work from home|anywhere|hybrid|friendly|first|fully|travel|required|global(ly)?|worldwide|north america|americas?)\b")


def level(title):
    """A rough seniority, as a position in LEVELS."""
    t = title.lower()
    if re.search(r"\b(intern|internship|new grad|university grad|apprentice|co-?op)\b", t):
        return 0
    if re.search(r"\b(director|head of|vp|vice president|chief)\b", t):
        return 6
    if re.search(r"\b(staff|principal|distinguished|lead)\b", t):
        return 5
    if re.search(r"\bmanager\b", t) and not re.search(r"\b(account|program|project|product|community|office|case) manager\b", t):
        return 4
    if re.search(r"\b(senior|sr\.?|iii)\b", t):
        return 3
    if re.search(r"\b(junior|jr\.?|entry|associate|i)\b", t):
        return 1
    return 2


def places(locations, remote_flag):
    """US states named, plus remote: 1 = open to the US, 2 = remote with no country given. None = not a US role."""
    states, us, remote, elsewhere, plain = set(), False, 0, False, False
    for raw in locations:
        if any(REMOTE_IN_US.search(piece) for piece in re.split(r"[|;\u2022]", raw or "")):
            remote = 1
        for part in re.split(r"[|;\u2022]|\bor\b", raw or ""):
            p = part.strip()
            if not p:
                continue
            low = p.lower()
            found = set(c.lower() for c in CODE_RX.findall(COUNTRY_CODE.sub(" ", p)))
            if "amsterdam" in low:
                found.discard("nh")  # "Amsterdam, NH" is North Holland, not New Hampshire
            if DC.search(low):
                found.add("dc")
                low = DC.sub("", low)   # so the "Washington" in it is not read as the state
            named = low.replace("kansas city", "")  # the city is mostly in Missouri
            for code, name in STATES.items():
                if code != "dc" and re.search(r"\b" + name.lower() + r"\b", named) and not (code == "wa" and "washington, dc" in low):
                    if code == "va" and "west virginia" in low:
                        continue
                    found.add(code)
            if not found and not NON_US.search(low):
                for city, code in CITY.items():
                    if re.search(r"\b" + city + r"\b", low):
                        found.add(code)
            is_us = bool(re.search(r"united states|\busa\b|\bu\.s\.|\bus\b|\bus-", low))
            states |= found
            us = us or is_us or bool(found)
            # a place that is not recognisably American counts against "remote, no country given"
            placed = bool(re.search(r"[a-z]{2}", NOT_A_PLACE.sub("", low)))
            elsewhere = elsewhere or (placed and not (is_us or found))
            if REMOTE.search(FRIENDLY.sub("", p)):
                if is_us or found:
                    remote = 1
                elif not placed and remote != 1:
                    remote = 2
                    plain = True
    if remote == 2 and us and plain:  # a bare "Remote" listed beside US places; "Remote-Friendly" is not enough
        remote = 1
    if remote_flag and not remote and (us or states):
        remote = 1
    if not (remote or us or elsewhere) and any(FRIENDLY.search(raw or "") for raw in locations):
        remote = 2   # still listed when no country is given, but not under the Remote filter
    if not (us or (remote and not elsewhere)):
        return None
    return sorted(states), remote


def build(boards, today, slugs):
    """boards: [{"company", "jobs": [{"title", "locations", "date", "url", "remote"}]}].

    Returns (summary, rows), where rows[slug] is a newest-first list of
    [company, title, place, states, remote, date, level, url].
    """
    rows = {slug: [] for slug in slugs}
    seen, linked, totals, titles, analysts = set(), set(), collections.Counter(), collections.defaultdict(collections.Counter), collections.Counter()
    us_roles = unmatched = duplicates = 0
    for board in boards:
        company = board["company"]
        for job in sorted(board["jobs"], key=lambda j: j.get("date") or "", reverse=True):
            where = places(job["locations"], job.get("remote"))
            if where is None:
                continue
            title = " ".join(job["title"].split())
            slug = next((s for s, pattern in RULES if pattern.search(title)), None)
            # Counting: the same title, at one employer, in one place, is one role however many ads it has.
            key = (company, title.lower(), tuple(where[0]), where[1])
            if key in seen:
                duplicates += 1
            else:
                seen.add(key)
                us_roles += 1
                if re.search(r"\banalyst\b", title, re.I):
                    analysts[slug or "other"] += 1
                if not slug:
                    unmatched += 1
                else:
                    totals[slug] += 1
                    base = re.split(r"\s*[,\-\u2013\u2014(|:]\s*", title)[0]
                    base = re.sub(r"\b(senior|sr\.?|junior|jr\.?|staff|principal|lead|associate|head of|director,?|i{1,3}|iv)\b", "", base, flags=re.I)
                    base = " ".join(base.split()).strip(" ,.-")
                    if 3 < len(base) < 40:
                        titles[slug][base.lower()] += 1
            # Listing: every ad that can be shown keeps its own row and link, even when its title repeats.
            # This runs after counting on purpose, so an ad that can't be shown never hides one that can.
            if not slug:
                continue
            url = job.get("url") or ""
            if not job.get("date") or not url.startswith(("https://", "http://")):  # never link to anything but a web page
                continue
            posted = dt.datetime.fromisoformat(job["date"].replace("Z", "+00:00")).date()
            if not -1 <= (today - posted).days <= KEEP_DAYS:  # too old, or dated in the future
                continue
            ad = (url, *key[1:])
            if ad in linked:
                continue
            linked.add(ad)
            place = " / ".join(x for x in dict.fromkeys((x or "").strip() for x in job["locations"]) if x)
            rows[slug].append([company, title, place[:90], where[0], where[1], posted.isoformat(), level(title), url])
    for slug in rows:
        rows[slug].sort(key=lambda r: r[5], reverse=True)
    summary = {
        "levels": LEVELS, "us_roles": us_roles, "duplicates_removed": duplicates, "unmatched": unmatched,
        "open_by_field": dict(totals), "analyst_titles": dict(analysts),
        "titles": {s: [t for t, n in c.most_common(6) if n > 1] for s, c in titles.items()},
    }
    return summary, rows
