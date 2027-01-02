"""Reads where a job is, and how senior it is, from what an ad says."""
import re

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


LEVELS = ["Intern", "Early career", "Mid-level", "Senior", "Manager", "Staff / lead", "Director+", "Not stated"]

CODE_RX = re.compile(r"(?:,\s*|\bUS-|\bRemote - )(AL|AK|AZ|AR|CA|CO|CT|DE|DC|FL|GA|HI|ID|IL|IN|IA|KS|KY|LA|ME|MD|MA|MI|MN|MS|MO|MT|NE|NV|NH|NJ|NM|NY|NC|ND|OH|OK|OR|PA|RI|SC|SD|TN|TX|UT|VT|VA|WA|WV|WI|WY)\b")
CITY = {"san francisco": "ca", "bay area": "ca", "palo alto": "ca", "mountain view": "ca", "san mateo": "ca", "los angeles": "ca", "new york city": "ny",
        "nyc": "ny", "seattle": "wa", "bellevue": "wa", "austin": "tx", "boston": "ma", "chicago": "il", "atlanta": "ga", "denver": "co",
        "jersey city": "nj", "hoboken": "nj", "kansas city": "mo", "dallas": "tx", "houston": "tx"}
NON_US = rx(r"canada|united kingdom|\buk\b|ireland|india|singapore|japan|germany|france|spain|poland|netherlands|australia|korea|mexico|brazil|israel|china|taiwan|saudi|emirates|dubai|london|dublin|toronto|bengaluru|tokyo|paris|berlin|sydney|amsterdam|emea|apac|latam|europe")
# CA, DE, IN, CO and IL are country codes as well as states: after one of these cities or provinces, it is the country
COUNTRY_CODE = rx(r"\b(?:(?:toronto|vancouver|montr[e\u00e9]al|ottawa|calgary|waterloo|ON|BC|QC|AB),\s*CA|(?:berlin|munich|hamburg|frankfurt|cologne),\s*DE"
                  r"|(?:bengaluru|bangalore|hyderabad|pune|mumbai|new delhi|gurgaon|gurugram|noida|chennai),\s*(?:[A-Z]{2},\s*)?IN"
                  r"|(?:bogot[a\u00e1]|medell[i\u00ed]n),\s*CO|tel aviv,\s*IL)\b")
# the ways hiring systems say a job is done from home; a "virtual care" centre is a building
HOME = r"remote|distributed|work(?:ing)? (?:from|at) home|work-at-home|home[- ]?based|virtual(?!\s+care)|telework\w*|telecommut\w*|anywhere"
REMOTE = rx(HOME)
# "Remote within Canada or United States": the US is named as somewhere the remote role can sit, with no office wording between
DC = rx(r"washington,?\s*(?:district of columbia|d\.?\s?c\b\.?)|district of columbia")
FRIENDLY = rx(r"remote[\s-]*friendly")   # in practice hybrid or flexible: never enough to call a role remote
REMOTE_IN_US = rx(r"\bremote\b(?![\s-]*friendly)(?:(?!hybrid|on-?site|office|in-person).)*?(?:\bunited states\b|\busa\b|\bu\.s\.|\bus\b)")
# words that say how someone works, not where: what is left after removing them is a place
NOT_A_PLACE = rx(rf"\b({HOME}|hybrid|friendly|first|fully|travel|required|global(ly)?|worldwide|north america|americas?)\b")


# words that look like a rank and are part of the job's name; market/search.js reads typed titles the same way
JOB_WORDS = re.compile(r"\b(staff (accountant|attorney|auditor|assistant|counsel|nurse|writer|augmentation)|lead gen(eration)?|"
                       r"senior (living|care|center|services|housing)|head teller)\b")


# at investment, global and custody banks, large asset managers and the big insurers, "Vice President" is a middle rank
# that most staff reach within ten years or so. Regional banks and credit unions use it both ways, so they are not listed.
BANKS = re.compile(r"\b(jp ?morgan|j p morgan|citi|citigroup|state street|bny|goldman sachs|morgan stanley|mufg|blackrock|barclays|bmo|"
                   r"deutsche bank|rbc|royal bank of canada|mizuho|houlihan lokey|jefferies|cantor fitzgerald|wells fargo|bank of america|"
                   r"guggenheim (?:securities|investments)|moelis|william blair|pimco|alliancebernstein|icapital|blackstone|kkr|apollo global|ares management|"
                   r"natixis|cibc|rabobank|santander|sumitomo mitsui|smbc|ubs|hsbc|nomura|bnp paribas|societe generale|lazard|evercore|"
                   r"neuberger berman|northern trust|bbva|keybank|raymond james|voya|tiaa|nuveen|new york life|lpl financial|bain capital|"
                   r"ameriprise|brookfield asset|blue owl|antares capital)\b|^(?:td|td bank|td securities|fidelity|fidelity investments)$")
FINANCE = re.compile(r"\b(bank|bancorp|credit union|financial|insurance|securities|asset management|investments|mutual|life|capital group|morningstar|assurance|reinsurance)\b")
BANK_VP = re.compile(r"\b(?:(?:assistant|associate|corporate) )?vice president(?: ii)?\b|\ba?vp\b")
JUNIOR_VP = re.compile(r"\b(?:assistant|associate) (?:vice president|vp)\b|\bavp\b")
# ranks above it, which stay "Director+"
ABOVE_VP = re.compile(r"\b(director|head|chief(?! investment office)|svp|evp|(senior|sr\.?|executive|group|managing|regional|area|division|divisional) (vice president|vp))\b")
# a bank's senior vice president who is named for their own work, and not for a group they run
SENIOR_VP = re.compile(r"\b(?:senior|sr\.?) (?:vice president|vp)\b|\bsvp\b")
OWN_WORK = re.compile(r"\b(engineer|developer|architect|analyst|scientist|attorney|counsel|auditor|product (?:manager|owner)|planner|consultant|trader|portfolio (?:monitoring|management))\b(?! manager)")
STILL_ABOVE = re.compile(r"\b(director|head|chief|evp|executive|group|managing|regional|area)\b")


# a number after the job ("Engineer 3", "Level 2"), and the letter and number some defense firms end a title with ("- E4")
GRADE = re.compile(r"\b(?:level|lvl)[ -]*([1-6])\b|\b(?:engineer|engineering|scientist|analyst|developer|programmer|administrator|specialist|coordinator|accountant|designer|consultant|assistant|"
                   r"representative|rep|associate|buyer|planner|architect|auditor|tester|manager|technologist)[ ,-]+([1-6])\b(?! ?(?:st|nd|rd|th|x|hours?|hrs?|days?|weeks?|months?|years?|yrs?|openings?|positions?|of)\b)|[-(] ?e([1-6])\b\)?\s*$")
MID = re.compile(r"\b(?:ii|mid|mid[- ]?level|intermediate|mid[- ]career)\b")
EARLY = re.compile(r"\b(?:junior|jr\.?|entry|asc|new grad(?:uate)?|university grad(?:uate)?|apprentice(?:ship)?|trainee|early[- ]careers?|rotational program)\b|\b20\d\d\b.*\bgrad(?:uate)?s?\b")
# With no level in the title, the years of experience asked for decide. The cut-offs follow what ads that do name a level ask:
# mostly 0 to 2 for "junior", 3 to 5 for "mid", and 5 or more for "senior".
by_years = lambda years: 7 if years is None else 1 if years <= 2 else 2 if years <= 5 else 3


def level(title, company="", years=None):
    """A rough seniority, as a position in LEVELS. The company matters only for a bank's vice presidents. years: the
    experience the ad asks for (scripts/years.py), used when the title names no level or only numbers it."""
    t = title.lower()
    t = re.sub(r"(?<=\w)(\W+)office of the .*", r"\1", t)              # "Executive Assistant, Office of the Vice President"
    t = JOB_WORDS.sub(" ", t)
    firm = " ".join(re.sub(r"[^a-z0-9]+", " ", company.lower()).split())
    bank = BANKS.search(firm)
    if (bank and BANK_VP.search(t) and not ABOVE_VP.search(t)
            or bank and SENIOR_VP.search(t) and OWN_WORK.search(t) and not STILL_ABOVE.search(t)
            or FINANCE.search(firm) and JUNIOR_VP.search(t) and not ABOVE_VP.search(t)):
        rest = level(BANK_VP.sub(" ", SENIOR_VP.sub(" ", t)))        # the job itself may say manager or lead
        return rest if rest in (0, 4, 5) else 3
    if re.search(r"\b(intern|internship|co-?op)\b", t):
        return 0
    if re.search(r"\b(director|head of|vp|vice president|chief)\b", t):
        return 6
    if re.search(r"\b(staff|stf|principal|distinguished|lead)\b", t):
        return 5
    if re.search(r"\b(manager|mgr)\b", t) and not re.search(r"\b(account|program|project|product|community|office|case) (manager|mgr)\b", t):
        return 4
    grade = next((int(n) for n in (GRADE.search(t) or re.match("", "")).groups() if n), 0)
    if re.search(r"\b(senior|sr\.?|(?<!title[ -])(?<!&)(?<!& )(?:iii|iv|v)(?!&| & ?v))\b", t) or grade > 2:
        return 3
    if EARLY.search(t):                                                 # a real job, not an internship
        return 1
    if MID.search(t) or grade == 2:                                     # "Engineer II" asking for ten years is a senior job
        return 3 if years is not None and years > 5 else 2
    if grade or re.search(r"(?<!title[ -])\bi\b", t):
        return max(1, by_years(years)) if years is not None and years > 2 else 1
    if re.search(r"\bassociate\b", t):                                 # the first rank in many trades, and a middle one in law and finance
        return by_years(years) if years is not None else 1
    return by_years(years)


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
