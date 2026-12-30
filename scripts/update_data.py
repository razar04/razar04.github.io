#!/usr/bin/env python3
"""Builds the data for the job market dashboard:

  market/data/market.json    the home page and the current dashboard
  market/data/outlook.json   the market figures behind the job search page

Sources (all public, no keys needed):
  FRED            US openings, hires, layoffs, quits, unemployment, jobless claims
  Indeed Hiring Lab  job postings index by field, state and metro; wages; remote; AI share
  LISEP            True Rate of Unemployment, from their spreadsheet
  Company career boards (Greenhouse, Ashby, Lever)  open roles today
  market/data/challenger.json  announced job cuts, typed in from the monthly report
  market/data/reports.json     true unemployment and applications per hire, typed in from published reports

Run: python3 scripts/update_data.py
Every check in validate() and outlook.validate() must pass or nothing is written.
"""
import calendar, collections, csv, datetime as dt, io, json, re, sys, time, urllib.request
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

import outlook

ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / "market" / "data" / "market.json"
AGENT = "job-market-dashboard/1.0"
LAB = "https://raw.githubusercontent.com/hiring-lab/"
TODAY = dt.datetime.now(dt.timezone.utc)


def fetch(url, tries=5):
    """Open a URL. If the server is busy, wait a bit longer each time and try again."""
    for i in range(tries):
        try:
            # FRED leaves a request without an Accept header hanging
            headers = {"User-Agent": AGENT, "Accept": "text/csv,application/json,text/html,*/*"}
            return urllib.request.urlopen(urllib.request.Request(url, headers=headers), timeout=90)
        except Exception as e:
            if i == tries - 1 or getattr(e, "code", 0) == 404:
                raise
            time.sleep(3 * 2 ** i)


def get(url):
    with fetch(url) as r:
        return r.read().decode("utf-8-sig")


def rows(url):
    """Stream a CSV line by line. The metro file alone is over 60 MB."""
    with fetch(url) as r:
        yield from csv.DictReader(io.TextIOWrapper(r, encoding="utf-8-sig", newline=""))


def lab(repo, path):
    return rows(f"{LAB}{repo}/HEAD/{path}")


# ---------- FRED ----------
FRED = {
    "openings": "JTSJOL", "hires_rate": "JTSHIR", "layoff_rate": "JTSLDR", "quit_rate": "JTSQUR",
    "layoffs": "JTSLDL", "unemployment": "UNRATE", "unemployed": "UNEMPLOY", "claims": "ICSA",
    "weeks_out": "UEMPMED", "long_term_share": "LNS13025703", "payrolls": "PAYEMS",
    "underemployment": "U6RATE", "degree_unemployment": "LNS14027662",
    "weeks_under5": "UEMPLT5", "weeks_5_14": "UEMP5TO14", "weeks_15_26": "UEMP15T26", "weeks_27_up": "UEMP27OV",
    "professional_unemployment": "LNU04032215",
}


def fred(series, start="2019-01-01"):
    out = []
    for r in csv.reader(io.StringIO(get(f"https://fred.stlouisfed.org/graph/fredgraph.csv?id={series}&cosd={start}"))):
        try:
            out.append([r[0], float(r[1])])
        except (ValueError, IndexError):
            continue  # header row, or a month with no reading
    return out


# ---------- Best time of year, and competition ----------
# Three sectors where most corporate jobs sit. These series are NOT seasonally adjusted: the seasons are the point.
SECTORS = {
    "Professional and business services": ("JTU540099HIL", "JTU540099JOL", "LNU03032239"),
    "Finance, insurance and real estate": ("JTU510099HIL", "JTU510099JOL", "LNU03032238"),
    "Information": ("JTU5100HIL", "JTU5100JOL", "LNU03032237"),
}


def together(series):
    """Add up several monthly series, keeping only months they all have."""
    maps = [dict(x) for x in series]
    return [(m, sum(x[m] for x in maps)) for m in sorted(set.intersection(*map(set, maps)))]


def seasons(points):
    """How far each month usually sits above or below the average of the 12 months around it."""
    found = {m: [] for m in range(1, 13)}
    for i in range(6, len(points) - 6):
        window = points[i - 6:i + 7]
        if window[-1][0] >= "2020-03" and window[0][0] <= "2021-06-30":
            continue  # the pandemic would swamp the usual pattern
        v = [x[1] for x in window]
        middle = (sum(v) - (v[0] + v[-1]) / 2) / 12
        found[int(points[i][0][5:7])].append(points[i][1] / middle * 100 - 100)
    return [{"avg": round(sum(v) / len(v), 1), "low": round(min(v), 1), "high": round(max(v), 1),
             "below": sum(x < 0 for x in v), "years": len(v)} for v in found.values()]


def per_day(points):
    """Monthly totals as if every month were the same length, so a short February is not read as slow hiring."""
    return [(m, v * 30.4375 / calendar.monthrange(int(m[:4]), int(m[5:7]))[1]) for m, v in points]


def yearly(points, d):
    """12-month average, to smooth out noise and seasons."""
    return [[points[i][0], round(sum(x[1] for x in points[i - 11:i + 1]) / 12, d)] for i in range(11, len(points))]


def timing():
    hires, openings, seekers = (together([fred(x[i], "2009-01-01") for x in SECTORS.values()]) for i in range(3))
    jobs, everyone = dict(openings), dict(fred("UNEMPLOY", "2000-01-01"))
    ratio = [(m, v / jobs[m]) for m, v in seekers if m in jobs]
    degree = [(m, v / everyone[m] * 100) for m, v in fred("LNS13027662", "2000-01-01") if m in everyone]
    # hires happen over a month, so they are counted per day; openings are a count on one day
    return {"sectors": list(SECTORS), "through": hires[-1][0], "hires": seasons(per_day(hires)), "openings": seasons(openings),
            "seekers_per_opening": yearly(ratio, 3), "degree_share": yearly(degree, 2)}


# ---------- Indeed Hiring Lab ----------
# Only fields that are mainly office or professional jobs inside companies.
# Left out: medical, legal, education, trades, retail, food, driving and similar work.
CORPORATE = [
    "Software Development", "IT Systems & Solutions", "IT Infrastructure, Operations & Support", "Data & Analytics",
    "Project Management", "Management", "Banking & Finance", "Accounting",
    "Insurance", "Human Resources", "Administrative Assistance", "Marketing",
    "Media & Communications", "Sales", "Customer Service", "Logistic Support",
    "Mechanical Engineering", "Electrical Engineering", "Industrial Engineering", "Civil Engineering",
]


def weekly(points):
    """Keep one reading every 7 days, counting back from the latest."""
    points.sort()
    return points[::-7][::-1]


def on_or_before(points, day):
    best = None
    for d, v in points:
        if d > day:
            break
        best = v
    return best


def back(day, days):
    return (dt.date.fromisoformat(day) - dt.timedelta(days=days)).isoformat()


def pct(now, then):
    return None if not then or now is None else round((now / then - 1) * 100, 1)




def postings(raw):
    """Returns the figures for market.json, and fills `raw` with the full daily series behind the new page."""
    total, new = collections.defaultdict(list), collections.defaultdict(list)
    for r in lab("job_postings_tracker", "US/job_postings_by_sector_US.csv"):
        if r["display_name"] not in CORPORATE and r["display_name"] not in [name for _, name, _ in outlook.SECTORS]:
            continue
        target = total if r["variable"] == "total postings" else new
        target[r["display_name"]].append((r["date"], float(r["indeed_job_postings_index"])))
    national = list(lab("job_postings_tracker", "US/aggregate_job_postings_US.csv"))
    us = [(r["date"], float(r["indeed_job_postings_index_SA"])) for r in national if r["variable"] == "total postings"]
    us.sort()
    for key, column in (("national", "indeed_job_postings_index_SA"), ("national_unadjusted", "indeed_job_postings_index_NSA")):
        raw[key] = {kind: {r["date"]: float(r[column]) for r in national if r["variable"] == f"{kind} postings"} for kind in ("total", "new")}
    raw["sector"] = {name: {"total": dict(total[name]), "new": dict(new[name])} for name in total}
    raw["states"] = {}
    latest = us[-1][0]
    wages = {}
    for r in lab("indeed-wage-tracker", "posted-wage-growth-by-sector.csv"):
        if r["jobcountry"] == "US" and r["posted_wage_growth_yoy_3moavg"] not in ("", "NA"):
            wages[r["sector"]] = (round(float(r["posted_wage_growth_yoy_3moavg"]) * 100, 1), r["month"])
    examples = {r["sector"]: r["job_titles"] for r in lab("job_postings_tracker", "sector-job-title-examples.csv")}
    dates = [d for d, _ in weekly(us)]
    fields = []
    for name, pts in total.items():
        pts.sort(); new[name].sort()
        if name not in CORPORATE:
            continue
        now = pts[-1][1]
        by_day = dict(pts)
        fields.append({
            "name": name, "examples": examples.get(name, ""), "now": round(now, 1),
            "yoy": pct(now, on_or_before(pts, back(latest, 364))),
            "q": pct(now, on_or_before(pts, back(latest, 91))),
            "new_now": round(new[name][-1][1], 1) if new[name] else None,
            "new_yoy": pct(new[name][-1][1], on_or_before(new[name], back(latest, 364))) if new[name] else None,
            "wage": wages.get(name, (None,))[0],
            "series": [round(by_day.get(d) or on_or_before(pts, d), 1) for d in dates],
        })
    fields.sort(key=lambda f: -f["now"])

    def area(path, key, full=None):
        g = collections.defaultdict(list)
        since = back(latest, 420)  # only the last year is shown
        for r in lab("job_postings_tracker", path):
            if r["indeed_job_postings_index"] in ("", "NA"):
                continue
            if full is not None:  # the new page charts the whole history
                full.setdefault(r[key], {})[r["date"]] = float(r["indeed_job_postings_index"])
            if r["date"] >= since:
                g[r[key]].append((r["date"], float(r["indeed_job_postings_index"])))
        out = []
        for k, p in g.items():
            p.sort()
            out.append({"name": k, "now": round(p[-1][1], 1), "yoy": pct(p[-1][1], on_or_before(p, back(p[-1][0], 364)))})
        return sorted(out, key=lambda x: -x["now"])

    def share(repo, path, col):
        p = sorted((r["date"], float(r[col])) for r in lab(repo, path) if r["jobcountry"] == "US")
        monthly = {}
        for d, v in p:
            monthly[d[:7]] = round(v, 2)  # last reading of each month
        return {"date": p[-1][0], "now": round(p[-1][1], 1), "year_ago": round(on_or_before(p, back(p[-1][0], 364)), 1),
                "series": [[k, v] for k, v in monthly.items()]}

    return {
        "date": latest, "dates": dates,
        "us": {"now": round(us[-1][1], 1), "yoy": pct(us[-1][1], on_or_before(us, back(latest, 364))),
               "q": pct(us[-1][1], on_or_before(us, back(latest, 91))), "series": [round(v, 1) for _, v in weekly(us)]},
        "fields": fields,
        "states": area("US/state_job_postings_us.csv", "state", raw["states"]),
        "metros": area("US/metro_job_postings_us.csv", "metro"),
        "wage_month": max((w[1] for w in wages.values()), key=lambda m: dt.datetime.strptime(m, "%b-%y")),
        "ai_share": share("ai-tracker", "AI_posting.csv", "AI_share_postings"),
        "remote_share": share("remote-tracker", "remote_postings.csv", "remote_share_postings"),
    }


# ---------- Company career boards ----------
GREENHOUSE = {
    "anthropic": "Anthropic", "stripe": "Stripe", "databricks": "Databricks", "airbnb": "Airbnb", "coinbase": "Coinbase",
    "cloudflare": "Cloudflare", "datadog": "Datadog", "mongodb": "MongoDB", "figma": "Figma", "brex": "Brex", "gusto": "Gusto",
    "robinhood": "Robinhood", "pinterest": "Pinterest", "reddit": "Reddit", "lyft": "Lyft", "instacart": "Instacart",
    "dropbox": "Dropbox", "twilio": "Twilio", "okta": "Okta", "scaleai": "Scale AI", "spacex": "SpaceX", "waymo": "Waymo",
    "affirm": "Affirm", "sofi": "SoFi", "asana": "Asana", "samsara": "Samsara", "verkada": "Verkada", "roblox": "Roblox",
    "duolingo": "Duolingo", "toast": "Toast", "chime": "Chime", "andurilindustries": "Anduril", "coreweave": "CoreWeave",
    "nebius": "Nebius", "rubrik": "Rubrik", "zscaler": "Zscaler", "elastic": "Elastic", "gitlab": "GitLab",
    "intercom": "Intercom", "faire": "Faire", "carta": "Carta", "mercury": "Mercury", "flexport": "Flexport",
    "block": "Block", "doordashusa": "DoorDash", "lucidmotors": "Lucid Motors", "peloton": "Peloton",
}
ASHBY = {
    "openai": "OpenAI", "ramp": "Ramp", "notion": "Notion", "perplexity": "Perplexity", "plaid": "Plaid", "vanta": "Vanta",
    "snowflake": "Snowflake", "harvey": "Harvey", "elevenlabs": "ElevenLabs", "cohere": "Cohere", "decagon": "Decagon", "sierra": "Sierra",
}
LEVER = {"palantir": "Palantir", "veeva": "Veeva"}
SERVICES = {"Greenhouse": GREENHOUSE, "Ashby": ASHBY, "Lever": LEVER}

FUNCTIONS = [  # first match wins, so the narrower groups come first
    ("Interns & new grads", r"\b(intern|internship|new grad|apprentice|university grad|co-?op)\b"),
    ("Data & analytics", r"\b(data (scien|analy|engineer|platform|govern)|analytics|business intelligence|bi (engineer|analyst|developer)|statistician|decision scien|quantitative)"),
    ("Sales & go-to-market ops", r"\b(sales op|revenue op|rev ?ops|gtm|go-to-market|sales strategy|field op|deal desk|sales planning|sales compensation|business operations|strategy (&|and) operations|strategic operations|biz ?ops)"),
    ("Research & machine learning", r"\b(research|machine learning|ml |ai scien|applied ai|applied scien)"),
    ("Sales & account management", r"\b(sales|account (exec|manag|dev)|business development|sdr|bdr|partner(ship)?s? (manag|lead|dev)|solutions? (engineer|architect|consult)|customer success|area vice president|regional vice president)"),
    ("Product & design", r"\b(product (manag|design|lead|owner|op)|designer|design|ux|user research)"),
    ("Marketing & communications", r"\b(marketing|brand|communications|content|social media|growth|events|pr )"),
    ("Software & IT engineering", r"\b(software|engineer(ing)?|developer|devops|sre|security|infrastructure|architect|it support|programmer)\b"),
    ("Finance, legal & people", r"\b(financ|account(ant|ing)|tax|treasury|audit|legal|counsel|attorney|compliance|recruit|talent|people|human resources|hr|payroll|risk)"),
    ("Support, operations & skilled trades", r"."),
]
FUNCTIONS = [(n, re.compile(p, re.I)) for n, p in FUNCTIONS]


def classify(title):
    return next(n for n, p in FUNCTIONS if p.search(title))


def board(item):
    kind, slug, name = item
    try:
        if kind == "g":
            jobs = [{"title": j["title"], "date": j.get("first_published"), "url": j.get("absolute_url"),
                     "locations": [(j.get("location") or {}).get("name")], "remote": False}
                    for j in json.loads(get(f"https://boards-api.greenhouse.io/v1/boards/{slug}/jobs"))["jobs"]]
            link = f"https://job-boards.greenhouse.io/{slug}"
        elif kind == "a":
            jobs = [{"title": j["title"], "date": j.get("publishedAt"), "url": j.get("jobUrl"),
                     "locations": [j.get("location")] + [x.get("location") for x in j.get("secondaryLocations") or []],
                     "remote": j.get("workplaceType") == "Remote"}   # "isRemote" is true for hybrid roles too
                    for j in json.loads(get(f"https://api.ashbyhq.com/posting-api/job-board/{slug}"))["jobs"]]
            link = f"https://jobs.ashbyhq.com/{slug}"
        else:
            jobs = []
            for j in json.loads(get(f"https://api.lever.co/v0/postings/{slug}?mode=json")):
                where = j.get("categories") or {}
                jobs.append({"title": j["text"], "date": dt.datetime.fromtimestamp(j["createdAt"] / 1000, dt.timezone.utc).isoformat(),
                             "url": j.get("hostedUrl"), "locations": where.get("allLocations") or [where.get("location")],
                             "remote": j.get("workplaceType") == "remote"})
            link = f"https://jobs.lever.co/{slug}"
    except Exception as e:
        print(f"skipped {name}: {e}", file=sys.stderr)
        return None
    if not jobs:
        return None
    mix, fresh, dated = collections.Counter(), collections.Counter(), 0
    for job in jobs:
        when = job["date"]
        f = classify(job["title"].strip())
        mix[f] += 1
        if when:
            dated += 1
            if (TODAY - dt.datetime.fromisoformat(when.replace("Z", "+00:00"))).days <= 30:
                fresh[f] += 1
    summary = {"name": name, "url": link, "open": len(jobs), "new30": sum(fresh.values()) if dated else None,
               "mix": dict(mix), "fresh": dict(fresh)}
    return summary, {"company": name, "jobs": jobs}


def boards(raw):
    items = [("g", *x) for x in GREENHOUSE.items()] + [("a", *x) for x in ASHBY.items()] + [("l", *x) for x in LEVER.items()]
    with ThreadPoolExecutor(8) as pool:
        found = [b for b in pool.map(board, items) if b]
    raw["boards"] = [roles for _, roles in found]
    # a company counts for its service only if its roles can be listed: each needs a title, a date and a link
    listable = {b["company"] for b in raw["boards"] if any(j["title"] and j["date"] and j["url"] for j in b["jobs"])}
    raw["services"] = {service: (len(listable & set(names.values())), len(names)) for service, names in SERVICES.items()}
    found = [summary for summary, _ in found]
    return {"checked": len(items), "functions": [n for n, _ in FUNCTIONS], "companies": sorted(found, key=lambda b: -b["open"])}


# ---------- Checks ----------
def validate(d, services):
    checks = []

    def check(name, ok, detail=""):
        checks.append({"name": name, "ok": bool(ok), "detail": str(detail)})

    f, p, b, c = d["fred"], d["postings"], d["boards"], d["challenger"]
    check("Every government series loaded", all(len(v) > 60 for v in f.values()), {k: len(v) for k, v in f.items()})
    check("Unemployment rate is plausible", 2 < f["unemployment"][-1][1] < 20, f["unemployment"][-1])
    check("Openings are in thousands", 2000 < f["openings"][-1][1] < 20000, f["openings"][-1])
    check("Postings start at 100 in February 2020", all(abs(x["series"][0] - 100) < 12 for x in p["fields"]), "")
    check("Every corporate field found, with every week filled", {x["name"] for x in p["fields"]} == set(CORPORATE) and all(len(x["series"]) == len(p["dates"]) for x in p["fields"]), len(p["fields"]))
    check("Postings are less than 45 days old", (TODAY.date() - dt.date.fromisoformat(p["date"])).days < 45, p["date"])
    check("All 50 states and DC present", len(p["states"]) == 51, len(p["states"]))
    check("At least 40 company boards answered", len(b["companies"]) >= 40, len(b["companies"]))
    # the total alone would not notice a whole service going quiet: Ashby and Lever together are only 14 of 61
    check("Each job-board service returned roles for at least half its companies", all(2 * n >= total for n, total in services.values()),
          ", ".join(f"{service} {n} of {total}" for service, (n, total) in services.items()))
    check("Each company's roles add up", all(sum(x["mix"].values()) == x["open"] for x in b["companies"]), "")
    check("Job cuts by industry add up to the total", sum(x["ytd"] for x in c["industries"]) == c["ytd"], sum(x["ytd"] for x in c["industries"]))
    check("Last year's cuts by industry add up", sum(x["prev"] for x in c["industries"]) == c["prev_ytd"], sum(x["prev"] for x in c["industries"]))
    check("Job cuts by reason add up to the total", sum(x["ytd"] for x in c["reasons"]) == c["ytd"], sum(x["ytd"] for x in c["reasons"]))
    t, a = d["timing"], d["reports"]["applications"]
    check("Every month has at least 10 years behind it", all(x["years"] >= 10 for x in t["hires"] + t["openings"]), t["hires"][0]["years"])
    check("The 12 months average out to zero", all(abs(sum(x["avg"] for x in t[k])) < 12 for k in ("hires", "openings")), [round(sum(x["avg"] for x in t[k]), 1) for k in ("hires", "openings")])
    check("Job seeker and degree figures are plausible", 0.1 < t["seekers_per_opening"][-1][1] < 10 and 5 < t["degree_share"][-1][1] < 60, [t["seekers_per_opening"][-1], t["degree_share"][-1]])
    check("Broader unemployment measures are higher than the official one", f["unemployment"][-1][1] < f["underemployment"][-1][1] < d["reports"]["true_unemployment"]["all"], "")
    check("Application steps shrink in order", 1000 > a["per_1000"]["screened"] > a["per_1000"]["interviewed"] > a["per_1000"]["hired"] > 0, "")
    check("Monthly cuts add up to the total", sum(c["monthly"]) == c["ytd"], sum(c["monthly"]))
    return checks


def main():
    raw = {}  # downloaded detail that only the search page's file needs
    data = {
        "built": TODAY.strftime("%Y-%m-%dT%H:%MZ"),
        "fred": {k: fred(s) for k, s in FRED.items()},
        "postings": postings(raw),
        "boards": boards(raw),
        "timing": timing(),
        "reports": json.loads((ROOT / "market/data/reports.json").read_text(encoding="utf-8")),
        "challenger": json.loads((ROOT / "market/data/challenger.json").read_text(encoding="utf-8")),
    }
    data["checks"] = validate(data, raw["services"])
    try:
        tru = outlook.lisep(fetch)
    except Exception as e:      # the typed figure in reports.json is shown instead
        print(f"LISEP history not read: {e}", file=sys.stderr)
        tru = None
    page = outlook.build(data, raw, tru)
    checks = data["checks"] + outlook.validate(page)
    for c in checks:
        print("PASS" if c["ok"] else "FAIL", c["name"], c["detail"])
    if not all(c["ok"] for c in checks):
        sys.exit("A check failed, so the dashboard keeps its last good data.")
    compact = lambda x: json.dumps(x, separators=(",", ":"), ensure_ascii=False)
    OUT.write_text(compact(data), encoding="utf-8")
    (OUT.parent / "outlook.json").write_text(compact(page), encoding="utf-8")
    for name in ("market.json", "outlook.json"):
        print(f"wrote {OUT.parent / name} ({(OUT.parent / name).stat().st_size / 1024:.0f} KB)")


if __name__ == "__main__":
    main()
