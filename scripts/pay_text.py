"""Reads the pay range an ad states in its own text. Only the two numbers are kept; the text is not republished.

Built to miss rather than guess: it takes a range with two dollar ends and nearby wording that says it is pay,
and nothing else. A single figure ("starting at $18") is left alone.
"""
import html, re

PER_YEAR = {"YEAR": 1, "MONTH": 12, "WEEK": 52, "DAY": 260, "HOUR": 2080}

NUMBER = r"(\d{1,3}(?:,\d{3})+(?:\.\d{1,2})?|\d+(?:\.\d{1,2})?)\s?([kK])?(?![\d,]*\d)"
# between the two ends: "-", "to", "and", the dashes, and the replacement character a mangled dash becomes
JOIN = (r"\s?(?:(?:USD|US|/\s?(?:hr|hour|yr|year)|per (?:hour|year)|annually|hourly)\.?\s?)?"
        r"(?:-{1,2}|[\u2010-\u2015]|\u2212|\ufffd|~|to\b|and\b|up to\b|through\b)\s?(?:USD\s?)?")
RANGE = re.compile(r"(?:USD\s?)?\$\s?" + NUMBER + JOIN + r"(?:\$\s?)?" + NUMBER, re.I)

PAY_WORD = re.compile(r"salary|\bpay\b|compensation|\bbase\b|\bwages?\b|\bhourly\b|per hour|per year|per annum|annually|annualized|\bOTE\b|"
                      r"earnings|\brate\b|/\s?(?:hr|hour|yr|year)\b|hiring range|\brange\b", re.I)
# what a figure is when it is not the pay for the job
NOT_PAY = re.compile(r"bonus|sign[- ]?on|referral|401|revenue|funding|raised|valuation|billion|million|\bARR\b|assets|budget|"
                     r"tuition|reimburs|stipend|allowance|deductible|portfolio|deal size|quota|contracts? (?:worth|valued)", re.I)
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


def one(text, match):
    """(low, high, period) for one range, as written, or None."""
    low_digits, low_k, high_digits, high_k = match.groups()
    before, after = text[max(0, match.start() - 110):match.start()], text[match.end():match.end() + 45]
    if not (PAY_WORD.search(before) or PAY_WORD.search(match.group(0)) or PAY_WORD.search(after)):
        return None
    if NOT_PAY.search(before[-40:]) or re.match(r"\s?(?:million|billion|[MB]\b|bonus|in (?:revenue|funding|assets|sales))", after, re.I):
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
    if high < 200:                              # only an hourly figure is this small
        period = "HOUR" if period in ("", "HOUR", "YEAR") else ""
    elif low >= 20_000:                         # only a year's figure is this large
        period = "YEAR"
    elif period not in ("MONTH", "WEEK"):
        period = ""
    if not period:
        return None
    yearly_low, yearly_high = low * PER_YEAR[period], high * PER_YEAR[period]
    if yearly_low < 20_000 or yearly_high > 900_000 or yearly_high > 3 * yearly_low:
        return None
    return low, high, period


def read(text):
    """(low, high, period) for the pay an ad states, or None. Ranges that overlap the first one (one per state,
    or per level) widen it; a range that does not overlap it is a different thing and is ignored."""
    if not text or "$" not in text and "&#36;" not in text:
        return None
    text = plain(text)
    found = None
    for match in RANGE.finditer(text):
        got = one(text, match)
        if not got:
            continue
        if not found:
            found = got
        elif got[2] == found[2] and got[0] <= found[1] and got[1] >= found[0]:
            low, high = min(found[0], got[0]), max(found[1], got[1])
            if high <= 3 * low:
                found = (low, high, found[2])
    return found
