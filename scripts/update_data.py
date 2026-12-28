#!/usr/bin/env python3
"""Builds market/data/market.json for the job market dashboard.

Sources (all public, no keys needed):
  FRED            US openings, hires, layoffs, quits, unemployment, jobless claims
  Indeed Hiring Lab  job postings index by field, state and metro; wages; remote; AI share
  Company career boards (Greenhouse, Ashby, Lever)  open roles today
  market/data/challenger.json  announced job cuts, typed in from the monthly report

Run: python3 scripts/update_data.py
Every check in validate() must pass or nothing is written.
"""
import collections, csv, datetime as dt, io, json, re, sys, urllib.request
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / "market" / "data" / "market.json"
AGENT = "job-market-dashboard/1.0 (+https://razar04.github.io/market/)"
LAB = "https://raw.githubusercontent.com/hiring-lab/"
TODAY = dt.datetime.now(dt.timezone.utc)


def get(url, tries=3):
    for i in range(tries):
        try:
            req = urllib.request.Request(url, headers={"User-Agent": AGENT})
            with urllib.request.urlopen(req, timeout=90) as r:
                return r.read().decode("utf-8-sig")
        except Exception:
            if i == tries - 1:
                raise


def rows(url):
    """Stream a CSV line by line. The metro file alone is over 60 MB."""
    req = urllib.request.Request(url, headers={"User-Agent": AGENT})
    with urllib.request.urlopen(req, timeout=90) as r:
        yield from csv.DictReader(io.TextIOWrapper(r, encoding="utf-8-sig", newline=""))


def lab(repo, path):
    return rows(f"{LAB}{repo}/HEAD/{path}")


# ---------- FRED ----------
FRED = {
    "openings": "JTSJOL", "hires_rate": "JTSHIR", "layoff_rate": "JTSLDR", "quit_rate": "JTSQUR",
    "layoffs": "JTSLDL", "unemployment": "UNRATE", "unemployed": "UNEMPLOY", "claims": "ICSA",
    "weeks_out": "UEMPMED", "long_term_share": "LNS13025703", "payrolls": "PAYEMS",
}


def fred(series):
    out = []
    for r in csv.reader(io.StringIO(get(f"https://fred.stlouisfed.org/graph/fredgraph.csv?id={series}&cosd=2019-01-01"))):
        try:
            out.append([r[0], float(r[1])])
        except (ValueError, IndexError):
            continue  # header row, or a month with no reading
    return out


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




def postings():
    total, new = collections.defaultdict(list), collections.defaultdict(list)
    for r in lab("job_postings_tracker", "US/job_postings_by_sector_US.csv"):
        if r["display_name"] not in CORPORATE:
            continue
        target = total if r["variable"] == "total postings" else new
        target[r["display_name"]].append((r["date"], float(r["indeed_job_postings_index"])))
    us = [(r["date"], float(r["indeed_job_postings_index_SA"]))
          for r in lab("job_postings_tracker", "US/aggregate_job_postings_US.csv") if r["variable"] == "total postings"]
    us.sort()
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

    def area(path, key):
        g = collections.defaultdict(list)
        since = back(latest, 420)  # only the last year is shown
        for r in lab("job_postings_tracker", path):
            if r["date"] >= since and r["indeed_job_postings_index"] not in ("", "NA"):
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
        "states": area("US/state_job_postings_us.csv", "state"),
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
            jobs = [(j["title"], j.get("first_published")) for j in json.loads(get(f"https://boards-api.greenhouse.io/v1/boards/{slug}/jobs"))["jobs"]]
            link = f"https://job-boards.greenhouse.io/{slug}"
        elif kind == "a":
            jobs = [(j["title"], j.get("publishedAt")) for j in json.loads(get(f"https://api.ashbyhq.com/posting-api/job-board/{slug}"))["jobs"]]
            link = f"https://jobs.ashbyhq.com/{slug}"
        else:
            jobs = [(j["text"], dt.datetime.fromtimestamp(j["createdAt"] / 1000, dt.timezone.utc).isoformat())
                    for j in json.loads(get(f"https://api.lever.co/v0/postings/{slug}?mode=json"))]
            link = f"https://jobs.lever.co/{slug}"
    except Exception as e:
        print(f"skipped {name}: {e}", file=sys.stderr)
        return None
    if not jobs:
        return None
    mix, fresh, dated = collections.Counter(), collections.Counter(), 0
    for title, when in jobs:
        f = classify(title.strip())
        mix[f] += 1
        if when:
            dated += 1
            if (TODAY - dt.datetime.fromisoformat(when.replace("Z", "+00:00"))).days <= 30:
                fresh[f] += 1
    return {"name": name, "url": link, "open": len(jobs), "new30": sum(fresh.values()) if dated else None,
            "mix": dict(mix), "fresh": dict(fresh)}


def boards():
    items = [("g", *x) for x in GREENHOUSE.items()] + [("a", *x) for x in ASHBY.items()] + [("l", *x) for x in LEVER.items()]
    with ThreadPoolExecutor(8) as pool:
        found = [b for b in pool.map(board, items) if b]
    return {"checked": len(items), "functions": [n for n, _ in FUNCTIONS], "companies": sorted(found, key=lambda b: -b["open"])}


# ---------- Checks ----------
def validate(d):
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
    check("Each company's roles add up", all(sum(x["mix"].values()) == x["open"] for x in b["companies"]), "")
    check("Job cuts by industry add up to the total", sum(x["ytd"] for x in c["industries"]) == c["ytd"], sum(x["ytd"] for x in c["industries"]))
    check("Last year's cuts by industry add up", sum(x["prev"] for x in c["industries"]) == c["prev_ytd"], sum(x["prev"] for x in c["industries"]))
    check("Job cuts by reason add up to the total", sum(x["ytd"] for x in c["reasons"]) == c["ytd"], sum(x["ytd"] for x in c["reasons"]))
    check("Monthly cuts add up to the total", sum(c["monthly"]) == c["ytd"], sum(c["monthly"]))
    return checks


def main():
    data = {
        "built": TODAY.strftime("%Y-%m-%dT%H:%MZ"),
        "fred": {k: fred(s) for k, s in FRED.items()},
        "postings": postings(),
        "boards": boards(),
        "challenger": json.loads((ROOT / "market/data/challenger.json").read_text()),
    }
    data["checks"] = validate(data)
    for c in data["checks"]:
        print("PASS" if c["ok"] else "FAIL", c["name"], c["detail"])
    if not all(c["ok"] for c in data["checks"]):
        sys.exit("A check failed, so the dashboard keeps its last good data.")
    OUT.write_text(json.dumps(data, separators=(",", ":"), ensure_ascii=False))
    print(f"wrote {OUT} ({OUT.stat().st_size / 1024:.0f} KB)")


if __name__ == "__main__":
    main()
