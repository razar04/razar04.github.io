"""The plain facts of an ad that people open it for, read from its own words: the degree it asks for, days in the office,
travel, visa sponsorship, citizenship, clearance. Each is a short code for the page to word; the text itself is not kept.
A fact is given only when the ad says it outright, so a missing one means "not said", never "no"."""
import re

NUMBERS = {"one": 1, "two": 2, "three": 3, "four": 4, "five": 5}
STOP = re.compile(r"[.;•\n!?]")


def around(text, match, before=90, after=90):
    """The words of the same sentence on each side of a match."""
    left, right = text[max(0, match.start() - before):match.start()], text[match.end():match.end() + after]
    cut = max((m.end() for m in STOP.finditer(left)), default=0)
    stop = STOP.search(right)
    return left[cut:], right[:stop.start()] if stop else right


DEGREE = re.compile(r"\b(?:(?P<h>high school|ged\b|hs diploma)|(?P<a>associate['’]?s?(?: degree| of|['’]s in)|two[- ]year degree)|(?P<b>bachelor['’]?s?|baccalaureate|b\.?s\.?(?:/b\.?a\.?)? (?:degree|in)|b\.?a\.?(?:/b\.?s\.?)? (?:degree|in)|b\.?[as]\.? ?(?:/|or) ?m\.?[as]\.?|four[- ]year degree|4[- ]year degree|undergraduate degree|college degree)"
                    r"|(?P<m>master['’]s\b|masters (?:degree|in|level)|master degree|master of (?:science|arts|business|public|social|engineering|education|fine|laws)|m\.?s\.? (?:degree|in)|mba\b)|(?P<p>ph\.? ?d\b|doctorate|doctoral degree)|(?P<j>juris doctor|j\.?d\.?(?: degree| from)|law degree))")
WANTED = re.compile(r"\b(?:preferred|preferably|desired|desirable|a plus|nice to have|ideally|bonus|advantage|beneficial|helpful|tuition|reimburse\w*|assistance|pursu\w+|enrolled|toward)\b")
ORDER = "habmpj"


def degree(text):
    """The least an ad will take: "b" for a bachelor's. A capital when it is only preferred. "" when it names none."""
    need, like = set(), set()
    for m in DEGREE.finditer(text):
        before, after = around(text, m, 60, 60)
        (like if WANTED.search(before[-45:] + " " + after) else need).add(m.lastgroup)
    return min(need, key=ORDER.index) if need else min(like, key=ORDER.index).upper() if like else ""


TRAVEL = re.compile(r"(?P<a>\d{1,3}) ?(?:-|–|to) ?(?P<b>\d{1,3}) ?% ?(?:of the time )?(?:[\w-]+ ){0,3}travel|(?P<c>\d{1,3}) ?% ?(?:of the time )?(?:[\w-]+ ){0,3}travel"
                    r"|travel(?:ing)?\b[^.;%]{0,60}?(?:(?P<d>\d{1,3}) ?%? ?(?:-|–|to) ?)?(?P<e>\d{1,3}) ?%")


BENEFIT = re.compile(r"^ ?(?:medical|dental|vision|health|paid|cover|employer|company|match|401|off\b|remote|of (?:your |the |employee )?(?:premium|cost|salary|fee|expens))")


def travel(text):
    """The most travel it names, in per cent."""
    for m in TRAVEL.finditer(text):
        n = int(m["b"] or m["c"] or m["e"])
        if 0 < n <= 100 and not re.search(r"reimburs|discount|match|bonus|paid|insurance|stipend|off\b", m.group()) and not BENEFIT.match(text[m.end():m.end() + 30]):
            return n
    return 0


DAYS = re.compile(r"\b(?P<n>[1-5]|one|two|three|four|five)(?: ?\([1-5]\))?\+?(?: ?(?:-|–|to|or) ?(?P<m>[1-5]|two|three|four|five))? days? ?(?:a|per|each|every|/|in the) ?(?:work ?)?week")
OFFICE = re.compile(r"\b(?:in[- ](?:the |our |person|office)|on[- ]?site|office|in person|hybrid)")
HOME = re.compile(r"\b(?:remote|from home|telework|wfh|off\b|vacation)")


def office(text):
    """Days a week in the office, where an ad gives them."""
    for m in DAYS.finditer(text):
        before, after = around(text, m, 60, 50)
        if re.match(r"^[^,]{0,25}" + HOME.pattern, after) or not (OFFICE.search(after[:40]) or OFFICE.search(before[-45:])) or HOME.search(before[-20:]):
            continue
        n = m["m"] or m["n"]
        n = NUMBERS.get(n) or int(n)
        return n if n < 5 or "hybrid" not in text else 0
    return 0


SPONSOR = re.compile(r"\bsponsor(?:ship|ed|ing)?\b")
VISA = re.compile(r"\b(?:visas?|immigration|h-?1b|work authorization|employment authorization|authorized to work|employment[- ]based|work permit|legally authorized)\b")
REFUSE = re.compile(r"\b(?:not|no|unable|cannot|can['’]t|won['’]t|isn['’]t|aren['’]t|without|neither|nor|never|ineligible|unavailable|don['’]t)\b")
OFFER = re.compile(r"\b(?:sponsorship (?:is |may be )?(?:available|offered|provided|considered)|(?:offer|provide|open to|pleased to|happy to|willing to|able to|do|will|can) (?:\w+ ){0,3}?sponsor)")


def visa(text):
    """"n" when the ad says it will not sponsor a visa, "y" when it says it can."""
    for m in SPONSOR.finditer(text):
        before, after = around(text, m, 130, 90)
        line = before + m.group() + after
        if not VISA.search(line) and not re.search(r"without (?:the need for )?(?:current or future |employer |company )*sponsor|(?:require|need) (?:\w+ ){0,2}sponsorship", line):
            continue
        if re.search(r"case[- ]by[- ]case|depend|some (?:roles|positions)|certain", line) or re.match(r"\W*(?:yes|will you)", line):
            return ""
        if re.search(r"(?:will you|do you) (?:now|require|need)", line):       # a question on the form, not a rule
            continue
        if REFUSE.search(line):
            return "n"
        if OFFER.search(line):
            return "y"
    return ""


CITIZEN = re.compile(r"(?:\bu\.? ?s\.? |\bunited states |\bamerican )citizen(?:s|ship)?\b")
FAIR = re.compile(r"regardless|without regard|discriminat|status|national origin|permanent resident|green card|lawful|refugee|asylee|or authoriz|noncitizen|or a? ?(?:person|national)|customers|help|serve|(?:all|some|certain|select) (?:\w+ )?positions")
MUST = re.compile(r"\b(?:must|required?|requires|requirement|only|need(?:ed)?|mandatory|due to|necessary)\b")


def citizen(text):
    """True when only US citizens can have the job."""
    for m in CITIZEN.finditer(text):
        before, after = around(text, m, 90, 90)
        if MUST.search(before + " " + after) and not FAIR.search(before[-70:] + " " + after):
            return True
    return False


CLEARANCE = re.compile(r"\b(?P<t>ts ?/ ?sci|top secret)|\b(?P<s>secret)(?= (?:security )?clearance|[- ]level| or (?:higher|above|top))|\b(?P<p>public trust)\b|\b(?P<c>(?:security|dod|doe|government|federal|active) clearance|[ql] clearance)\b")


def clearance(text):
    """("t" top secret, "s" secret, "p" public trust or "c" one not named), with "+" when it can be got after joining."""
    for m in CLEARANCE.finditer(text):
        before, after = around(text, m, 110, 110)
        line = before + " " + after
        if re.search(r"\b(?:preferred|a plus|desired|nice to have|not required|no security|may be required|bonus|helpful|all positions|some positions|certain)\b", line) or not re.search(r"clearance|public trust|sci", m.group() + after[:40]):
            continue
        later = re.search(r"\b(?:ability to|able to|eligib\w+|obtain\w*|must be able|willing\w*|capable|qualify)\b", line)
        held = re.search(r"\b(?:active|current|existing|hold)\w*\b", before[-50:])
        if later or held or MUST.search(line) or re.search(r"clearance\W", line):
            return m.lastgroup + ("+" if later and not held else "")
    return ""


def read(text):
    """{code: value} for the facts an ad gives."""
    text = text.lower().replace("**", "")
    got = {"d": degree(text), "o": office(text) if "week" in text else 0, "t": travel(text) if "travel" in text and "%" in text else 0,
           "v": visa(text) if "sponsor" in text else "", "u": int(citizen(text)) if "citizen" in text else 0,
           "s": clearance(text) if "clearance" in text or "public trust" in text or "ts/sci" in text else ""}
    return {code: value for code, value in got.items() if value}
