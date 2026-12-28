"""Pay by occupation, from the Bureau of Labor Statistics (Occupational Employment and Wage Statistics).

National figures come from BLS's public data API, which needs no key. BLS publishes new figures once a
year, in spring, so this is run by hand then, not by the twice-weekly refresh:

    python scripts/pay_data.py

If any figure is missing or implausible nothing is written, and the page keeps the last good file.
"""
import datetime as dt
import json
import re
import sys
import urllib.request
from pathlib import Path

OUT = Path(__file__).resolve().parent.parent / "market" / "data" / "pay.json"
API = "https://api.bls.gov/publicAPI/v1/timeseries/data/"
AGENT = "job-market-dashboard/1.0"
BATCH = 25          # the most series BLS takes in one request without a key (and 25 requests a day)

# 2018 SOC code: short name shown on the page
OCCUPATIONS = {
    "15-2051": "Data scientists", "15-2031": "Operations research analysts", "15-2041": "Statisticians",
    "15-1252": "Software developers", "15-1253": "Software testers and QA analysts", "15-1254": "Web developers",
    "15-1211": "Computer systems analysts", "15-1212": "Information security analysts", "15-1242": "Database administrators",
    "15-1244": "Network and systems administrators", "15-1232": "Computer user support specialists",
    "15-1231": "Computer network support specialists", "15-1241": "Computer network architects", "11-3021": "IT managers",
    "13-1082": "Project management specialists",
    "11-1021": "General and operations managers",
    "13-2051": "Financial and investment analysts", "11-3031": "Financial managers",
    "13-2072": "Loan officers", "13-2052": "Personal financial advisors",
    "13-2011": "Accountants and auditors", "43-3031": "Bookkeeping and accounting clerks", "43-3051": "Payroll clerks",
    "13-2053": "Insurance underwriters", "13-1031": "Claims adjusters and investigators", "41-3021": "Insurance sales agents",
    "15-2011": "Actuaries",
    "13-1071": "Human resources specialists", "11-3121": "Human resources managers",
    "13-1141": "Compensation and benefits specialists", "13-1151": "Training and development specialists",
    "43-6014": "General administrative assistants", "43-6011": "Executive assistants",
    "43-4171": "Receptionists", "11-3012": "Administrative services managers",
    "13-1161": "Market research and marketing specialists", "11-2021": "Marketing managers",
    "27-3031": "Public relations specialists", "27-3043": "Writers and authors", "27-3041": "Editors",
    "27-3042": "Technical writers", "11-2032": "Public relations managers",
    "41-3091": "Sales representatives, services", "41-4012": "Wholesale sales representatives, non-technical",
    "41-4011": "Wholesale sales representatives, technical", "41-9031": "Sales engineers",
    "11-2022": "Sales managers",
    "43-4051": "Customer service representatives",
    "13-1081": "Logisticians", "11-3071": "Transportation and distribution managers", "13-1020": "Buyers and purchasing agents",
    "43-5061": "Production and planning clerks", "43-5032": "Dispatchers",
    "17-2141": "Mechanical engineers", "17-2071": "Electrical engineers", "17-2072": "Electronics engineers", "17-2061": "Computer hardware engineers",
    "17-2112": "Industrial engineers", "17-2051": "Civil engineers",
}
ALL = "00-0000"     # every occupation together, for comparison

# The closest government job titles to each field, following how match.js sorts job titles (an IT manager is
# under IT operations, a financial analyst appears under both accounting and finance).
FIELDS = {
    "data": ["15-2051", "15-2031", "15-2041"], "software": ["15-1252", "15-1253", "15-1254"], "itsys": ["15-1211", "15-1212", "15-1242"],
    "itops": ["15-1244", "15-1232", "15-1231", "15-1241", "11-3021"], "pm": ["13-1082"], "mgmt": ["11-1021"],
    "finance": ["13-2051", "11-3031", "13-2072", "13-2052"], "accounting": ["13-2011", "43-3031", "13-2051", "43-3051"],
    "insurance": ["13-2053", "13-1031", "41-3021", "15-2011"], "hr": ["13-1071", "11-3121", "13-1141", "13-1151"],
    "admin": ["43-6014", "43-6011", "43-4171", "11-3012"], "marketing": ["13-1161", "11-2021"],
    "media": ["27-3031", "27-3043", "27-3041", "27-3042", "11-2032"], "sales": ["41-3091", "41-4012", "41-4011", "41-9031", "11-2022"],
    "service": ["43-4051"], "logistics": ["13-1081", "11-3071", "13-1020", "43-5061", "43-5032"],
    "mecheng": ["17-2141"], "eleceng": ["17-2071", "17-2072", "17-2061"], "indeng": ["17-2112"], "civeng": ["17-2051"],
}
# said under a field's table where a common job title has no government title of its own
NOTES = {
    "data": "The government has no separate \u201cdata analyst\u201d title, so analysts are counted under several titles.",
    "pm": "The government has no separate \u201cproduct manager\u201d title.",
}
MEASURES = {"jobs": "01", "p25": "12", "median": "13", "p75": "14"}


def series_id(code, measure):
    """National, all industries: OE, not adjusted, area 0000000, industry 000000, occupation, data type."""
    return f"OEUN{'0' * 13}{code.replace('-', '')}{MEASURES[measure]}"


def read_reply(reply):
    """BLS reply to {series: (year, number, capped)}. A wage above BLS's ceiling comes as '-' with the ceiling in a note."""
    if reply.get("status") != "REQUEST_SUCCEEDED":
        raise ValueError(f"BLS refused the request: {reply.get('status')} {reply.get('message')}")
    out = {}
    for series in reply["Results"]["series"]:
        if not series["data"]:
            continue
        newest = max(series["data"], key=lambda d: d["year"])
        text, capped = newest["value"].replace(",", ""), False
        if not re.fullmatch(r"\d+(\.\d+)?", text):
            notes = " ".join(f.get("text", "") for f in newest.get("footnotes", []) if f)
            ceiling = re.search(r"equal to or greater than.*?\$([\d,]+) per year", notes)
            if not ceiling:
                continue
            text, capped = ceiling.group(1).replace(",", ""), True
        out[series["seriesID"]] = (newest["year"], int(float(text)), capped)
    return out


def build(found, today):
    """Turn the series into the page's file, refusing anything incomplete or out of order."""
    occupations, years, problems = {}, set(), []
    for code, name in [*OCCUPATIONS.items(), (ALL, "All jobs")]:
        row = {"name": name}
        for measure in MEASURES:
            hit = found.get(series_id(code, measure))
            if not hit:
                problems.append(f"{name}: no {measure}")
                continue
            years.add(hit[0])
            row[measure] = hit[1]
            if hit[2]:
                row.setdefault("capped", []).append(measure)
        if all(m in row for m in MEASURES):
            if not (15_000 <= row["p25"] <= row["median"] <= row["p75"] <= 400_000 and row["jobs"] > 1_000):
                problems.append(f"{name}: implausible {row}")
            occupations[code] = row
    if len(years) > 1:
        problems.append(f"figures from different years: {sorted(years)}")
    if problems:
        raise ValueError("Pay data not written. " + "; ".join(problems[:6]))
    return {
        "year": years.pop(), "month": "May", "retrieved": today.isoformat(),
        "all": occupations.pop(ALL), "occupations": occupations, "fields": FIELDS, "notes": NOTES,
    }


def save(data, out=OUT):
    """Replace the file in one step, and never with an older year's figures."""
    if out.exists():
        have = json.loads(out.read_text(encoding="utf-8"))["year"]
        if data["year"] < have:
            raise ValueError(f"Pay data not written: BLS returned {data['year']}, older than the {have} already on the page.")
    temp = out.with_name(out.name + ".tmp")
    temp.write_text(json.dumps(data, separators=(",", ":")), encoding="utf-8")
    temp.replace(out)


def fetch(ids):
    body = json.dumps({"seriesid": ids}).encode()
    request = urllib.request.Request(API, data=body, headers={"Content-Type": "application/json", "User-Agent": AGENT})
    with urllib.request.urlopen(request, timeout=60) as reply:
        return read_reply(json.load(reply))


def main():
    ids = [series_id(code, measure) for code in [*OCCUPATIONS, ALL] for measure in MEASURES]
    found = {}
    for start in range(0, len(ids), BATCH):
        found.update(fetch(ids[start:start + BATCH]))
    try:
        data = build(found, dt.date.today())
        save(data)
    except ValueError as problem:
        sys.exit(str(problem))
    print(f"wrote {OUT}: {len(data['occupations'])} occupations, {data['month']} {data['year']}")


if __name__ == "__main__":
    main()
