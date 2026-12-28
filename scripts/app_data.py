"""Builds the data for the new dashboard page:

  market/data/app.json               everything the page needs to open
  market/data/listings/<field>.json  recent roles, one file per field, fetched only when needed

It works from what update_data.py has already downloaded; nothing is fetched here.
"""
import collections, datetime as dt, json

import listings

# (short id, Indeed's name, label, words people might type to find it)
FIELDS = [
    ("data", "Data & Analytics", "Data & Analytics", "data analyst, data scientist, business intelligence, bi, analytics engineer, statistician, sql"),
    ("software", "Software Development", "Software", "software engineer, developer, programmer, full stack, front end, back end, machine learning engineer"),
    ("itsys", "IT Systems & Solutions", "IT Systems", "systems analyst, business systems, security analyst, salesforce admin, erp, solutions"),
    ("itops", "IT Infrastructure, Operations & Support", "IT Operations", "devops, sre, network engineer, system administrator, help desk, it support, cloud"),
    ("pm", "Project Management", "Project Management", "project manager, program manager, scrum master, pmo, delivery"),
    ("mgmt", "Management", "Management", "general manager, operations manager, strategy and operations, business operations, chief of staff, supervisor"),
    ("finance", "Banking & Finance", "Banking & Finance", "finance, risk, credit, treasury, investment, fp&a, banker"),
    ("accounting", "Accounting", "Accounting", "accountant, financial analyst, controller, payroll, audit, tax, bookkeeper"),
    ("insurance", "Insurance", "Insurance", "underwriter, claims, actuary, insurance agent"),
    ("hr", "Human Resources", "Human Resources", "recruiter, talent acquisition, hr, people operations, compensation, benefits"),
    ("admin", "Administrative Assistance", "Admin", "administrative assistant, executive assistant, office manager, receptionist, coordinator"),
    ("marketing", "Marketing", "Marketing", "marketing manager, digital marketing, growth, brand, seo, lifecycle"),
    ("media", "Media & Communications", "Media & Comms", "communications, content, writer, editor, public relations, video, photographer"),
    ("sales", "Sales", "Sales", "account executive, sales representative, business development, sdr, account manager, partnerships"),
    ("service", "Customer Service", "Customer Service", "customer support, customer success, call center, client services"),
    ("logistics", "Logistic Support", "Logistics", "supply chain, procurement, logistics, inventory, planner, dispatcher, buyer"),
    ("mecheng", "Mechanical Engineering", "Mechanical Eng.", "mechanical engineer, thermal, propulsion, cad"),
    ("eleceng", "Electrical Engineering", "Electrical Eng.", "electrical engineer, controls engineer, hardware, rf, pcb, fpga"),
    ("indeng", "Industrial Engineering", "Industrial Eng.", "industrial engineer, process engineer, systems engineer, manufacturing, quality"),
    ("civeng", "Civil Engineering", "Civil Eng.", "civil engineer, structural, environmental health and safety, ehs"),
]
SLUGS = [f[0] for f in FIELDS]
FIRST_DAY = dt.date(2020, 2, 7)
WINDOW = 8        # the page averages this many weekly readings
LONGEST = 156     # and compares as far back as three years
METROS = ["New York", "Los Angeles", "Chicago", "Dallas", "Houston", "Washington-", "Philadelphia", "Miami", "Atlanta", "Boston",
          "Phoenix", "San Francisco", "Seattle", "Minneapolis", "Denver", "Austin"]
MACRO = ("unemployment", "underemployment", "degree_unemployment", "weeks_out", "long_term_share", "openings", "hires_rate", "layoff_rate")


def weekly_dates(latest):
    """Every seventh day back from the latest reading, oldest first."""
    day, out = dt.date.fromisoformat(latest), []
    while day >= FIRST_DAY:
        out.append(day.isoformat())
        day -= dt.timedelta(days=7)
    return out[::-1]


def on_or_before(series, day):
    d = dt.date.fromisoformat(day)
    for _ in range(14):
        if d.isoformat() in series:
            return series[d.isoformat()]
        d -= dt.timedelta(days=1)
    raise KeyError(f"no reading within two weeks of {day}")


def sample(series, dates):
    return [round(on_or_before(series, d), 2) for d in dates]


def season(adjusted, unadjusted):
    """How new and all ads usually move by month, from the last five full years, all US jobs."""
    last = int(max(adjusted["total"])[:4])
    first, end = f"{last - 5}-01-01", f"{last - 1}-12-31"
    out = {}
    for kind in ("new", "total"):
        by_month = collections.defaultdict(lambda: collections.defaultdict(list))
        for day, value in adjusted[kind].items():
            if first <= day <= end:
                by_month[int(day[5:7])][day[:4]].append(unadjusted[kind][day] / value)
        ratio = {m: {y: sum(v) / len(v) for y, v in years.items()} for m, years in by_month.items()}
        mean = sum(sum(y.values()) / len(y) for y in ratio.values()) / 12
        out[kind] = [{"pct": round((sum(ratio[m].values()) / len(ratio[m]) / mean - 1) * 100, 1),
                      "years": len(ratio[m]), "below": sum(v < mean for v in ratio[m].values())} for m in range(1, 13)]
    return out


def macro(points):
    """Latest monthly value, the same month a year earlier, and the path since 2022."""
    month, now = points[-1]
    year_before = str(int(month[:4]) - 1) + month[4:]
    return {"month": month, "now": now, "year_ago": [v for d, v in points if d <= year_before][-1],
            "trend": [[d, v] for d, v in points if d >= "2022"]}


def build(data, raw, today):
    """data is what goes into market.json; raw holds the full daily series and job boards behind it."""
    latest = max(raw["national"]["total"])
    dates = weekly_dates(latest)
    by_name = {f["name"]: f for f in data["postings"]["fields"]}

    series = {"all": {k: sample(raw["national"][k], dates) for k in ("total", "new")}}
    for slug, name, _, _ in FIELDS:
        series[slug] = {k: sample(raw["sector"][name][k], dates) for k in ("total", "new")}

    summary, rows = listings.build(raw["boards"], today, SLUGS)
    boards, c, p = data["boards"], data["challenger"], data["postings"]
    metros = [next((m for m in p["metros"] if m["name"].startswith(prefix)), None) for prefix in METROS]

    app = {
        "meta": {"through": latest, "built": data["built"]},
        # examples: Indeed's own sample job titles, shown so people can see what a field really holds
        "fields": [{"slug": s, "name": n, "short": short, "words": words, "examples": by_name[n].get("examples", ""), "wage": by_name[n]["wage"]}
                   for s, n, short, words in FIELDS],
        "states": listings.STATES,
        "dates": dates,
        "series": series,
        "state_series": {state: sample(values, dates) for state, values in sorted(raw["states"].items())},
        "season": season(raw["national"], raw["national_unadjusted"]),
        "timing": data["timing"],
        "fred": {k: macro(data["fred"][k]) for k in MACRO},
        "reports": data["reports"],
        "layoffs": {**{k: c[k] for k in ("report", "published", "through", "url", "ytd", "prev_ytd", "ai_ytd", "ai_prev_ytd",
                                         "hiring_ytd", "hiring_seasonal", "monthly", "monthly_prev")},
                    "industries": sorted(c["industries"], key=lambda x: -x["ytd"]),
                    "reasons": sorted(c["reasons"], key=lambda x: -x["ytd"])},
        "wage_month": p["wage_month"],
        "ai_share": p["ai_share"],
        "remote_share": p["remote_share"],
        "metros": [m for m in metros if m],
        "companies": boards["companies"],
        "functions": boards["functions"],
        "openings": {"fetched": data["built"], "checked": boards["checked"], "answered": len(raw["boards"]),
                     "listed": {slug: len(found) for slug, found in rows.items()}, **summary},
    }
    return app, rows


def figures(values):
    """The averages behind everything the page says about one series. Raises if any of them cannot be worked out."""
    roll = [sum(values[max(0, i - WINDOW + 1):i + 1]) / len(values[max(0, i - WINDOW + 1):i + 1]) for i in range(len(values))]
    return [roll[-1], *((roll[-1] / roll[-1 - weeks] - 1) * 100 for weeks in (13, 52, LONGEST))]


def usable(values, length):
    return len(values) == length and length > LONGEST + WINDOW and all(isinstance(v, (int, float)) and 0 < v < 10000 for v in values)


def validate(app, rows, data):
    checks = []

    def check(name, ok, detail=""):
        checks.append({"name": name, "ok": bool(ok), "detail": str(detail)})

    n, o = len(app["dates"]), app["openings"]
    names = {f["name"] for f in app["fields"]}
    check("The new page's field list matches the dashboard's", names == {f["name"] for f in data["postings"]["fields"]}, len(names))

    broken = [f"{slug} {kind}" for slug in ["all", *SLUGS] for kind, values in app["series"][slug].items() if not usable(values, n)]
    if not broken:
        broken = [slug for slug in ["all", *SLUGS] for values in app["series"][slug].values() if not all(x == x for x in figures(values))]
    check("Every field figure the page shows can be worked out", not broken, broken[:5])

    short = [s for s, v in app["state_series"].items() if not usable(v, n)]
    check("All 50 states and DC have a full weekly history", len(app["state_series"]) == 51 and not short, short[:5] or len(app["state_series"]))

    newest = {f["name"]: f["now"] for f in data["postings"]["fields"]}
    apart = [f["slug"] for f in app["fields"] if abs(app["series"][f["slug"]]["total"][-1] - newest[f["name"]]) >= 0.15]
    check("The new page agrees with the dashboard's latest week", not apart, apart or app["meta"]["through"])

    check("The season pattern uses five years and averages out to zero",
          all(len(m) == 12 and all(x["years"] == 5 for x in m) and abs(sum(x["pct"] for x in m)) < 3 for m in app["season"].values()),
          [round(sum(x["pct"] for x in m), 1) for m in app["season"].values()])
    check("Every headline government figure has a value and a year-earlier value",
          all(v["now"] is not None and v["year_ago"] is not None and v["trend"] for v in app["fred"].values()), len(app["fred"]))

    found = [r for field in rows.values() for r in field]
    check("At least 1,000 recent US roles to show", len(found) >= 1000, len(found))
    matched = (o["us_roles"] - o["unmatched"]) / max(1, o["us_roles"])
    check("At least half of US roles fit one of the fields", matched >= 0.5, f"{matched:.0%}")

    today = dt.date.fromisoformat(data["built"][:10])
    bad = [r for r in found if not (r[7].startswith(("https://", "http://")) and 0 <= (today - dt.date.fromisoformat(r[5])).days + 1 <= listings.KEEP_DAYS + 1
                                    and r[1] and all(s in listings.STATES for s in r[3]))]
    check("Every listed role has a title, a web link and a recent date", not bad, bad[:2])
    repeats = sum(len(field) - len({(r[7], r[1].lower(), tuple(r[3]), r[4]) for r in field}) for field in rows.values())
    check("No ad is listed twice", repeats == 0, repeats)
    return checks


def write(folder, app, rows):
    compact = lambda x: json.dumps(x, separators=(",", ":"), ensure_ascii=False)
    (folder / "app.json").write_text(compact(app), encoding="utf-8")
    (folder / "listings").mkdir(exist_ok=True)
    for slug, found in rows.items():
        # one role per line, so git stores only what changed
        body = ",\n".join(compact(r) for r in found)
        (folder / "listings" / f"{slug}.json").write_text('{"built":%s,"rows":[\n%s\n]}\n' % (compact(app["meta"]["built"]), body), encoding="utf-8", newline="\n")
    return sum(f.stat().st_size for f in (folder / "listings").glob("*.json"))
