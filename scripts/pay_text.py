"""Reads the pay an ad states in its own text. Only the numbers are kept; the text is not republished.

Built to miss rather than guess: first a range with two dollar ends and nearby wording that says it is pay; failing
that, one figure ("$65,000 annually", "starting at $18 an hour") right beside such wording.
"""
import html, itertools, re

PER_YEAR = {"YEAR": 1, "MONTH": 12, "WEEK": 52, "DAY": 260, "HOUR": 2080}
# what a stated figure has to fall inside to be believed: a year's pay, and an hour's
LOWEST, HIGHEST, HOURS = 20_000, 900_000, (7.25, 250)
WIDEST = 5          # a top more than this many times the bottom is two different things
# another country's dollar, written before the sign ("CA$") or after the figures ("$90,000 CAD")
OTHER_BEFORE = re.compile(r"(?:\b(?:CA|AU|MX|NZ|HK|SG|C|A)|(?i:\b(?:CAD|AUD|INR|MXN|GBP|EUR|NZD|HKD|SGD))[\s:)\]]{0,3})$")
OTHER_AFTER = re.compile(r"(?i)^\s?\(?\s?(?:CAD|AUD|INR|MXN|GBP|EUR|NZD|HKD|SGD)\b")

NUMBER = r"(\d{1,3}(?:,\d{3})+(?:\.\d{1,2})?|\d+(?:\.\d{1,4})?)\s?([kK])?(?![\d,]*\d)"
# between the two ends: "-", "to", "and", the dashes, and the replacement character a mangled dash becomes
JOIN = (r"\s?(?:(?:USD|US|/\s?(?:hr|hour|yr|year)|per (?:hour|year)|annually|hourly)\.?\s?)?"
        r"(?:-{1,3}|[\u2010-\u2015]|\u2212|\ufffd|~|to\b|and\b|up to\b|through\b)\s?(?:USD\s?)?")
RANGE = re.compile(r"(?:USD\s?)?\$\s?" + NUMBER + JOIN + r"(?:\$\s?)?" + NUMBER, re.I)

PAY_WORD = re.compile(r"salar(?:y|ies)\b|\bpay\b|compensation|\bbase\b|\bwages?\b|\bhourly\b|per hour|per year|per annum|annually|annualized|yearly|\bOTE\b|"
                      r"earnings|\brate\b|/\s?(?:hr|hour|yr|year)\b|hiring range|\brange\b", re.I)
# what a figure is when it is not the pay for the job
NOT_PAY = re.compile(r"bonus|sign[- ]?on|referral|401|revenue|funding|raised|valuation|billion|million|\bARR\b|assets|budget|"
                     r"tuition|reimburs|stipend|allowance|deductible|portfolio|deal size|quota|contracts? (?:worth|valued)", re.I)
# a label right before the figures: nothing named earlier in the ad ("…tuition reimbursement. Pay Range: $60,000 - $80,000") is meant
LABEL = re.compile(r"(?<!bonus )(?<!commission )(?<!incentive )(?<!referral )(?<!retention )\b(?:salary|pay|payrate|compensation|wages?|(?:hiring|base|hourly|pay) (?:range|rate))(?: (?:range|rate|scale|band|description))?(?: \([^()$]{1,40}\))?\s?(?:is|:|-)?\s?$", re.I)
SENTENCE = re.compile(r"[.!?)]\s")
# figures that stand on their own line, in an ad that spoke of pay shortly before: by town ("McLean, VA: $111,200 - $126,900"), or in the form
# hiring systems print them ("$150,000 - $175,000 USD", Google's "US: $240000 - $333000 (USD) + 25% bonus target")
TOWN = re.compile(r"(?:[A-Z][\w.'-]+(?: [A-Z][\w.'-]+){0,3}, [A-Z]{2}|\bZone \w|\bTier \w)\s?:?\s?$")
DOLLARS = re.compile(r"^\s?\(?USD\b")
SPOKEN = re.compile(r"\bsalar(?:y|ies)\b|\b(?:base|hourly|total)? ?pay\b|\bcompensation\b|\bhiring range\b", re.I)
FAR = 900
HOUR = re.compile(r"per hour|an hour|hourly|/\s?(?:hr|hour)\b|\bhr\.", re.I)
YEAR = re.compile(r"per year|a year|per annum|annual|/\s?(?:yr|year)\b|\bsalary\b|\bbase\b|\bOTE\b", re.I)
MONTH = re.compile(r"per month|a month|monthly|/\s?(?:mo|month)\b", re.I)
WEEK = re.compile(r"per week|a week|weekly|/\s?(?:wk|week)\b", re.I)
TAG = re.compile(r"<[^>]*>")


# a notice placed for a work-visa filing: the figure is what the employer filed, not an offer to the market
FILING = re.compile(r"(?i)\bindicate\s+job\s+code\b")
FILING_TERMS = re.compile(r"(?i)foreign\s+(?:degree\s+)?equivalent|equivalent\s+foreign|\bin\s+(?:the\s+)?(?:job|position)\s+offered\b")
JOB_CODE = re.compile(r"(?i)\breference(?:\s+the)?\s+job\s+code\b")


def filing(text):
    """True for a visa filing notice: it tells applicants to quote a job code, in the wording those notices use."""
    return bool(FILING.search(text) or (JOB_CODE.search(text) and FILING_TERMS.search(text)))


def plain(text):
    """Ad text without its markup. Unescaped twice: several systems escape their HTML a second time."""
    return " ".join(TAG.sub(" ", html.unescape(html.unescape(text or ""))).replace("\xa0", " ").split())


def amount(digits, k):
    return float(digits.replace(",", "")) * (1000 if k else 1)


# "Minimum $133,827 Midpoint $177,320 Maximum $220,792", "Minimum Posting Range: $24.08 Maximum Posting Range: $40.15", "Pay Range - Start: $70,320.00 Pay Range - End: $105,480.00"
LABELLED = re.compile(r"\b(?:minimum|min|start|low(?: end)?)\b(?: posting range)?[^$\w]{0,8}(?:USD\s?)?\$\s?" + NUMBER + r"[^$]{0,45}(?:\b(?:median|mid[- ]?point|mid)\b[^$\w]{0,8}\$\s?[\d,.]+[^$]{0,45})?"
                      r"\b(?:maximum|max|end|high(?: end)?)\b(?: posting range)?[^$\w]{0,8}(?:USD\s?)?\$\s?" + NUMBER, re.I)
# "the current range for this role is $91,800.00 $223,700.00": the dash was lost
BESIDE = re.compile(r"\$\s?" + NUMBER + r"\s(?:USD\s)?\$\s?" + NUMBER)
RANGE_WORD = re.compile(r"\brange\b[^$]{0,60}$", re.I)

FIGURE = re.compile(r"\$\s?" + NUMBER + r"(\s?\+)?")
LEAD = re.compile(r"(?:salary|\bpay(?:ing|s)?\b|compensation|\bwages?\b|\brate\b|\bhourly\b|\bbase\b|\bearn\b|\bstarting\b|\bstarts\b|how much|hiring|\bOTE\b)[^$.;!?]{0,70}$", re.I)
CLOSE = re.compile(r"(?:salary|\bpay|\bwage|\brate|compensation)\b[^$.;!?]{0,60}\b(?:is|will be)\W{1,5}$|(?:salary|\bpay(?: ?rate)?|compensation|\bwage|\b(?:hourly|pay|base) rate|rate of pay)(?: range| details| information| band)?\W{0,4}(?:(?:is|of|at|starts?|starting|from|up to|approximately|range|minimum|maximum|usd)\W{0,3}){0,4}$", re.I)
AN_HOUR = re.compile(r"^\W{0,3}(?:USD\W{0,2})?(?:(?:an|per|/|p)\W{0,2})?(?:hour|hourly|hr)\b", re.I)
A_YEAR = re.compile(r"^\W{0,3}(?:USD\W{0,2})?(?:(?:a|per|/)\W{0,2})?(?:year|yearly|yr|annum|annually|annual|annualized|base|salary)\b", re.I)
OTHER_UNIT = re.compile(r"^\W{0,3}(?:USD\W{0,2})?(?:(?:a|an|per|/|every)\W{0,2})?(?:month|monthly|mo|week|weekly|bi-?weekly|day|daily|visit|shift|session|class|semester|credit|mile|unit|sale|deal|hire|case|lead|pay period|paycheck|stop|load)\b", re.I)
EXTRA = re.compile(r"additional|\bextra\b|differential|overtime|\bsav(?:e|es|ings)\b|premium|incentive|commission|per diem|mileage|phone|wellness|donat|volunteer|deposit|\bfees?\b|insurance|coverage|match|gift|award|prize|"
                   r"reward|training|performers|first[- ]year|could|discount|scholarship|equipment|credit|benefits? (?:worth|valued|up)|paid out|retention|equity|stock|shares|profit|sales of|\bover\b|more than|average (?:client|deal|order)|minimum wage|grants?\b|loans?\b|salaries|guarantee", re.I)
EXTRA_AFTER = re.compile(r"^[^.;$]{0,28}(?:bonus|stipend|allowance|tuition|commissions? only|differential|towards?|\bon (?:insurance|your)|reimburs|\bin (?:sales|revenue|funding|assets|premium|benefits|equity|stock|savings)|budget|deductible|match|signing|sign-on)", re.I)
AT_LEAST = re.compile(r"(?:starting|starts?|begin\w*|from|minimum|min|at least|no less than)(?:\W{1,3}(?:at|pay|salary|wage|rate|is|of|hourly|base|hiring)){0,4}\W{0,4}$", re.I)
AT_MOST = re.compile(r"(?:up to|maximum|max|as (?:much|high) as|potential(?: of)?)(?:\W{1,3}(?:of|is))?\W{0,4}$", re.I)


# "Salary Range = 145,000 - 235,000 USD Annual", "Base salary range of 88,000-94,000 per year": no dollar sign, so both the word before and the one after are asked for
BARE = re.compile(r"\b(?:salary|pay|compensation)\b[^.;!?$\d]{0,70}(?<![\d,.])(\d{2,3},\d{3})(?:\.\d\d)?\s?(?:USD\s?)?(?:-{1,2}|[\u2010-\u2015]|to\b)\s?(\d{2,3},\d{3})(?:\.\d\d)?(?![\d,])\s?"
                  r"(?:USD\b|U\.?S\.? dollars|per (?:year|annum)\b|annual|a year\b|/\s?y(?:ea)?r\b)", re.I)


def bare(text):
    """(low, high, "YEAR") from a range written without a dollar sign, or None."""
    for match in BARE.finditer(text):
        low, high = amount(match[1], ""), amount(match[2], "")
        if LOWEST <= low <= high <= HIGHEST and high <= 3 * low and not NOT_PAY.search(match.group(0)) and not OTHER_BEFORE.search(text[:match.start(1)][-30:]):
            return low, high, "YEAR"
    return None


def single(text):
    """(low, high, period) from one stated figure, with 0 for an end the ad leaves open, or None."""
    for match in FIGURE.finditer(text):
        before, after = text[max(0, match.start() - 90):match.start()], text[match.end():match.end() + 45]
        near = before[-55:]
        if OTHER_BEFORE.search(before) or OTHER_AFTER.search(after) or OTHER_UNIT.search(after) or EXTRA_AFTER.search(after):
            continue
        if not LEAD.search(before) or NOT_PAY.search(near) or EXTRA.search(near) or re.match(r"\s?(?:million|billion|[MB]\b)", after, re.I):
            continue
        value, close = amount(match[1], match[2]), CLOSE.search(before)
        on = re.match(r"\s?(?:-{1,2}|[\u2010-\u2015]|\u2212|~|to\b)\s?\$?\s?\d", after)      # the start of a range that could not be read whole
        hourly, a_year = AN_HOUR.search(after), A_YEAR.search(after)
        if value < 300 and (hourly or close and value < 100 and not a_year):
            period, fits = "HOUR", HOURS[0] <= value <= HOURS[1]
        elif (a_year or close) and not hourly:
            period, fits = "YEAR", LOWEST <= value <= 500_000
        else:
            continue
        if fits:
            return (value, 0, period) if match[3] or on or AT_LEAST.search(before) else (0, value, period) if AT_MOST.search(before) else (value, value, period)
    return None


def mentions(text):
    """True when the ad's text has a dollar figure next to wording about pay, readable or not."""
    return any(float(m[1].replace(",", "")) >= 7 and LEAD.search(text[max(0, m.start() - 90):m.start()]) and not NOT_PAY.search(text[max(0, m.start() - 55):m.start()])
               and not EXTRA.search(text[max(0, m.start() - 55):m.start()]) and not EXTRA_AFTER.search(text[m.end():m.end() + 45]) for m in FIGURE.finditer(text))


def one(text, match):
    """(low, high, period) for one range, as written, or None."""
    low_digits, low_k, high_digits, high_k = match.groups()
    before, after = text[max(0, match.start() - 110):match.start()], text[match.end():match.end() + 45]
    if OTHER_BEFORE.search(before) or OTHER_AFTER.search(after):
        return None
    introduced = SPOKEN.search(before)
    if not (PAY_WORD.search(before) or PAY_WORD.search(match.group(0)) or PAY_WORD.search(after) or re.match(r"\W{0,3}annual\b", after, re.I)):
        alone = TOWN.search(before) or DOLLARS.search(after) or SENTENCE.search(before[-2:] + " ")
        if not alone or min(amount(low_digits, low_k), amount(high_digits, high_k)) < LOWEST or not SPOKEN.search(text[max(0, match.start() - FAR):match.start()]):
            return None
        introduced = True
    lead = SENTENCE.split(before[-40:])[-1] if introduced else before[-40:]
    if NOT_PAY.search(lead) and not LABEL.search(before) or re.match(r"\s?(?:million|billion|[MB]\b|bonus(?! eligib)|in (?:revenue|funding|assets|sales))", after, re.I):
        return None
    low, high = amount(low_digits, low_k), amount(high_digits, high_k)
    if high_k and not low_k and low < 1000:     # "$150-180k": the k belongs to both
        low *= 1000
    if not low or not high or low > high:
        return None
    near = after[:30] + " " + match.group(0)
    spoken = before[-60:]
    for period, pattern in (("HOUR", HOUR), ("MONTH", MONTH), ("WEEK", WEEK), ("YEAR", YEAR)):
        if pattern.search(near):
            break
    else:
        period = next((p for p, pattern in (("HOUR", HOUR), ("MONTH", MONTH), ("WEEK", WEEK), ("YEAR", YEAR)) if pattern.search(spoken)), "")
        if high < 200 and period == "WEEK":     # "Weekly hours 40. Pay rate range $16.52 - $19.00"
            period = ""
    if high < 200:                              # only an hourly figure is this small
        # "Salary range $180 - $190", with no word about hours, more likely means thousands: neither is guessed
        period = "" if low >= 100 and not HOUR.search(near) and not HOUR.search(spoken) else "HOUR" if period in ("", "HOUR", "YEAR") else ""
    elif low >= 20_000:                         # only a year's figure is this large
        period = "YEAR"
    elif period not in ("MONTH", "WEEK"):
        period = ""
    if not period:
        return None
    yearly_low, yearly_high = low * PER_YEAR[period], high * PER_YEAR[period]
    if period != "HOUR" and yearly_low < LOWEST or yearly_high > HIGHEST or yearly_high > WIDEST * yearly_low or period == "HOUR" and (low < HOURS[0] or high > HOURS[1]):
        return None
    return low, high, period


def read(text):
    """(low, high, period) for the pay an ad states, or None. Ranges that overlap the first one (one per state,
    or per level) widen it; a range that does not overlap it is a different thing and is ignored."""
    if not text:
        return None
    if "$" not in text and "&#36;" not in text:
        return bare(plain(text).replace("**", "")) if "USD" in text or "year" in text or "annu" in text.lower() else None
    text = plain(text).replace("**", "")
    found = None
    beside = (m for m in BESIDE.finditer(text) if RANGE_WORD.search(text[max(0, m.start() - 110):m.start()]) or AN_HOUR.search(text[m.end():m.end() + 20]) or A_YEAR.search(text[m.end():m.end() + 20]))
    for match in itertools.chain(RANGE.finditer(text), LABELLED.finditer(text), beside):
        got = one(text, match)
        if not got:
            continue
        if not found:
            found = got
        elif got[2] == found[2] and got[0] <= found[1] and got[1] >= found[0]:
            low, high = min(found[0], got[0]), max(found[1], got[1])
            if high <= 3 * low:
                found = (low, high, found[2])
    return found or bare(text) or single(text)
