"""How many years of experience an ad asks for, from its own words. Most titles say no level, and this is what then tells
an early job from a senior one. Only a plain request counts: an ad that gives no number gets none."""
import re

WORDS = {"zero": 0, "one": 1, "two": 2, "three": 3, "four": 4, "five": 5, "six": 6, "seven": 7, "eight": 8, "nine": 9, "ten": 10,
         "eleven": 11, "twelve": 12, "fifteen": 15, "twenty": 20}
MOST = 20                        # a larger number is nearly always the employer's own age
N = r"(?:\d{1,2}(?:\.5)?|" + "|".join(WORDS) + r")"
# "5 years", "5+ yrs", "five (5) or more years", "3-5 years", "3 to 5+ years", "between 3 and 5 years"
ASKED = re.compile(
    rf"(?<![\w$.,/-])(?P<low>{N})(?: plus)?(?: ?\(\d{{1,2}} ?\+?\)|\))? ?\+?(?: ?(?:-|–|—|to|and|or) ?(?P<high>{N})(?: ?\(\d{{1,2}} ?\+?\))? ?\+?)?"
    r"(?: or more| plus| \(or more\))?[ -]?(?:\+ ?)?(?:full |calendar )?(?:years?|yrs?)\b\.?['’]?")
MONTHS = re.compile(r"(?<![\w$.,/-])(?:six|twelve|eighteen|6|9|12|18) ?(?:\(\d+\) ?)?(?:\+ ?)?(?:or more )?months?['’]? (?:of )?(?:[\w/&-]+ ){0,5}experience")
NO_YEARS = re.compile(r"\bno (?:prior |previous |work |professional |relevant |specific )*experience (?:is )?(?:required|necessary|needed)|\bentry[- ]level (?:role|position|job|opportunity)|"
                      r"\brecent (?:college |university )?graduates? (?:are )?(?:welcome|encouraged)|\b(?:ideal|perfect|great) for (?:a )?recent (?:college |university )?grad")

# right after the number: what the years are of
OF_WORK = re.compile(r"^ (?:of|as|in)\b(?! (?:the )?(?:a|an|business|20\d\d|19\d\d)\b)|^(?! ?,)[^.;•*\n]{0,90}?\b(?:experience|exp\b|working|work in|background|expertise|track record|industry|practice|practicing|managing|leading|building|developing|designing|selling|"
                     r"hands[- ]on|post[- ]?(?:grad|bar|mba|qualif)|of (?:relevant|related|progressive|professional|proven|direct|prior|applicable|successful))")
# right before it: "Experience: 5+ years"
LED = re.compile(r"\b(?:experience|minimum|requires?|requirements?|qualifications?|at least)\b[^.;•*\n]{0,45}$")
# the years are a length of time, an age, or someone else's
OTHER = re.compile(
    r"^ ?(?:old\b|(?:or|and|&) (?:older|above|over|up)\b|of age\b|ago\b|contract\b|term\b|in (?:a row|business|prison|length)\b|warranty|anniversary|history\b|after\b|from (?:now|the)\b|following|prior to|preceding|as an? (?:company|team|organization|firm|leader|employer)"
    r"|(?:of )?(?:college|university|undergraduate|post-?secondary|higher education|schooling|coursework|accredited)\b|degree\b|program\b|of (?:service|growth|innovation|success|excellence|history|stability|tenure|vesting|operation)\b)")
BEFORE = re.compile(
    r"\b(?:last|past|next|previous|first|every|each|within|after|over the|for (?:over|more than|nearly|almost|the)|celebrat\w+|nearly|almost|founded|since|age|aged|be(?:come)? eligible|vest\w*|valid|expires?|up to|"
    r"less than|no more than|under|for|grown?|projected|duration|term|commitment of|lasts?|renew\w*|every)\b[^.;•*\n]{0,14}$")
PEOPLE = re.compile(r"\b(?:infants?|toddlers?|pediatrics?|adolescents?|adults?|geriatrics?|children|kids|students|patients|ages?|aged)\b[^a-z0-9]{0,4}$")     # who is cared for, by age
EMPLOYER = re.compile(r"\b(?:we|our|us|we['’]ve|company|firm|team|founders?|clients?|customers?|leaders?|history|heritage|legacy|combined|collective)\b[^.;•*\n]{0,60}$")
# wanted, not needed
LIKED = re.compile(r"\b(?:preferred|preferably|desired|desirable|a plus|nice to have|ideally|ideal|bonus|advantage(?:ous)?|optional)\b")
EXTRAS = re.compile(r"(?:^|[\n•*:.;>]) ?(?:preferred|desired|bonus|nice[- ]to[- ]haves?|additional|ideal|other)(?: \w+){0,2} ?(?:qualifications?|skills?|experience|requirements?|points|haves?|attributes)? ?(?:[:\n•*]|$)")
LONG = re.compile(r"\b(?:over|more than|nearly|almost)\b[^.;•*\n]{0,14}$")          # with a number this large, a firm's own years
BACHELOR = re.compile(r"\b(?:bachelor\w*|b\.?[as]\.?|bs/ba|ba/bs|undergraduate|four[- ]year|4[- ]year|college) ?(?:degree)?\b")
INSTEAD = re.compile(r"\b(?:master\w*|m\.?s\.?|mba|ph\.?d\.?|doctora\w*|advanced degree|high school|ged|associate['’]?s?(?: degree)?|in lieu|without a degree|no degree|waived|equivalent|substitut\w+)\b")
GRADE = re.compile(r"\b(?:level|grade|tier|engineer|analyst|specialist|scientist|developer) ?(?:i{1,3}|iv|vi?|[1-6])\b[^.;•*\n]{0,25}$")
YEAR = re.compile(r"(?:year|yr)s?")
NONE = object()
CUT = re.compile(r"[.;•*\n]")


def number(text):
    return WORDS[text] if text in WORDS else float(text)


def asks(text):
    """[(years, where it is, liked only, tied to a bachelor's degree, tied to another degree)] for each request in the text."""
    found, extras, last = [], None, 0
    for year in YEAR.finditer(text):                 # the pattern is slow, so it is tried only around the word "year"
        m = next((m for m in ASKED.finditer(text, max(last, year.start() - 60), year.end() + 2) if m.end() >= year.end()), None)
        if not m:
            continue
        last = m.end()
        low = number(m["low"])
        before, after = text[max(0, m.start() - 130):m.start()], text[m.end():m.end() + 130]
        if low > MOST or OTHER.search(after) or BEFORE.search(before) or PEOPLE.search(before) or low >= 15 and LONG.search(before) or not (OF_WORK.search(after) or LED.search(before)):
            continue
        if EMPLOYER.search(before) and not re.search(r"\b(?:you|candidate|must|require|minimum|at least|need|seeking|looking for)\w*\b[^.;•*\n]{0,60}$", before):
            continue
        extras = extras or EXTRAS.search(text) or NONE
        start = max((c.end() for c in CUT.finditer(before)), default=0)
        line = before[start:] + m.group() + CUT.split(after, maxsplit=1)[0]
        near = before[start:][-70:] + re.split(r"\bor\b|,|;|\.", after[:45])[0]
        found.append((low, m, bool(LIKED.search(line)) or extras is not NONE and m.start() > extras.end(), bool(BACHELOR.search(near)), bool(INSTEAD.search(near))))
    return found


def read(text):
    """The years asked for, rounded down, or None when the ad names none."""
    text = text.lower().replace("**", "").replace("__", "")
    found = asks(text) if "year" in text or "yr" in text else []
    for group in ([f for f in found if not f[2]], [f for f in found if f[2]]):
        if not group:
            continue
        if sum(bool(GRADE.search(text[max(0, f[1].start() - 40):f[1].start()])) for f in group) > 1:
            return int(min(f[0] for f in group))       # one ad for several grades: "Level II: three years, Level III: five"
        own = [f for f in group if f[3] and not f[4]] or [f for f in group if f[3]]
        if own and any(f[4] for f in group):           # "a bachelor's and 5 years, or a master's and 3": the bachelor's
            return int(own[0][0])
        plain = [f for f in group if not f[4]] or group
        return int(max(f[0] for f in plain))           # "7 years in all, 3 of them with SQL": the longest is the whole
    if NO_YEARS.search(text) or MONTHS.search(text):
        return 0
    return None
