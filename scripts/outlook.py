"""Builds market/data/outlook.json: every market figure the page shows, from what update_data.py has downloaded,
plus the True Rate of Unemployment from LISEP's published spreadsheet.
"""
import collections, datetime as dt, io, json, re, urllib.request, zipfile
import xml.etree.ElementTree as ET

import listings

# (short id, Indeed's name for the sector, what the page calls it)
SECTORS = [
    ("data", "Data & Analytics", "Data & Analytics"), ("software", "Software Development", "Software Development"),
    ("itsys", "IT Systems & Solutions", "IT Systems & Solutions"), ("itops", "IT Infrastructure, Operations & Support", "IT Operations & Support"),
    ("pm", "Project Management", "Project Management"), ("mgmt", "Management", "Management"),
    ("finance", "Banking & Finance", "Banking & Finance"), ("accounting", "Accounting", "Accounting"),
    ("insurance", "Insurance", "Insurance"), ("hr", "Human Resources", "Human Resources"),
    ("admin", "Administrative Assistance", "Administrative"), ("marketing", "Marketing", "Marketing"),
    ("media", "Media & Communications", "Media & Communications"), ("sales", "Sales", "Sales"),
    ("service", "Customer Service", "Customer Service"), ("logistics", "Logistic Support", "Logistics & Supply Chain"),
    ("legal", "Legal", "Legal"), ("science", "Scientific Research & Development", "Scientific R&D"),
    ("mecheng", "Mechanical Engineering", "Mechanical Engineering"), ("eleceng", "Electrical Engineering", "Electrical Engineering"),
    ("indeng", "Industrial Engineering", "Industrial Engineering"), ("civeng", "Civil Engineering", "Civil Engineering"),
    ("production", "Production & Manufacturing", "Manufacturing"), ("architecture", "Architecture", "Architecture"),
]
FIRST_DAY = dt.date(2020, 2, 7)
SINCE = "2019-01"
LISEP_PAGE = "https://www.lisep.org/tru"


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
    return [round(on_or_before(series, d), 1) for d in dates]


def season(adjusted, unadjusted):
    """How new and all job ads usually move by month, from the last five full years, all US jobs."""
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


def sheet_rows(blob, sheet_name):
    """The cells of one sheet of an .xlsx file as {column letter: text}, a row at a time. Standard library only."""
    ns = "{http://schemas.openxmlformats.org/spreadsheetml/2006/main}"
    rel = "{http://schemas.openxmlformats.org/officeDocument/2006/relationships}id"
    book = zipfile.ZipFile(io.BytesIO(blob))
    shared = ["".join(t.text or "" for t in item.iter(ns + "t")) for item in ET.fromstring(book.read("xl/sharedStrings.xml"))]
    ids = {r.get("Id"): r.get("Target") for r in ET.fromstring(book.read("xl/_rels/workbook.xml.rels"))}
    target = next(ids[s.get(rel)] for s in ET.fromstring(book.read("xl/workbook.xml")).iter(ns + "sheet") if s.get("name") == sheet_name)
    path = target.lstrip("/") if target.startswith("/") else "xl/" + target
    for row in ET.fromstring(book.read(path)).iter(ns + "row"):
        cells = {}
        for cell in row.findall(ns + "c"):
            value = cell.find(ns + "v")
            if value is not None:
                cells[re.sub(r"\d", "", cell.get("r"))] = shared[int(value.text)] if cell.get("t") == "s" else value.text
        yield cells


def tru_series(blob):
    """[[month, True Rate of Unemployment in percent], ...] from LISEP's spreadsheet."""
    out = []
    for cells in sheet_rows(blob, "TRU by Demographics (Seas)"):
        try:
            day, rate = float(cells["A"]), float(cells["B"])
        except (KeyError, ValueError):
            continue
        month = (dt.date(1899, 12, 30) + dt.timedelta(days=int(day))).isoformat()[:8] + "01"
        out.append([month, round(rate * 100, 1)])
    return [x for x in sorted(out) if x[0] >= SINCE]


def lisep(fetch):
    """LISEP names the file for its month, so its address is read off their page each time."""
    with fetch(LISEP_PAGE) as reply:
        page = reply.read().decode("utf-8", "replace")
    links = re.findall(r'https://[^"\s]+TWE%20Data[^"\s]+\.xlsx', page)
    if not links:
        raise ValueError("no spreadsheet link on the LISEP page")
    with fetch(links[0]) as reply:
        series = tru_series(reply.read())
    if len(series) < 60 or not all(10 < v < 60 for _, v in series):
        raise ValueError("the LISEP spreadsheet does not look as expected")
    return series


RUNWAY = {"u3": "unemployment", "u6": "underemployment", "openings": "openings", "unemployed": "unemployed",
          "median_weeks": "weeks_out", "long_share": "long_term_share", "under5": "weeks_under5", "weeks5_14": "weeks_5_14",
          "weeks15_26": "weeks_15_26", "weeks27": "weeks_27_up", "professional": "professional_unemployment",
          "degree": "degree_unemployment", "layoff_rate": "layoff_rate", "hires_rate": "hires_rate", "quit_rate": "quit_rate"}


def build(data, raw, tru):
    """data is what goes into market.json; raw holds the full daily series behind it; tru is LISEP's history or None."""
    latest = max(raw["national"]["total"])
    dates = weekly_dates(latest)
    reported = data["reports"]["true_unemployment"]
    c = data["challenger"]
    return {
        "built": data["built"], "through": latest, "dates": dates, "states": listings.STATES,
        "all": sample(raw["national"]["total"], dates),
        "sectors": {slug: {"name": label, "indeed": name, "values": sample(raw["sector"][name]["total"], dates)} for slug, name, label in SECTORS},
        "state_series": {state: sample(values, dates) for state, values in sorted(raw["states"].items())},
        "season": season(raw["national"], raw["national_unadjusted"]),
        "jolts": data["timing"],
        "runway": {key: data["fred"][source] for key, source in RUNWAY.items()},
        "true_rate": {"series": tru or [[reported["month"], reported["all"]]], "url": reported["url"], "pay_floor": reported["pay_floor"]},
        "applications": data["reports"]["applications"],
        "layoffs": {k: c[k] for k in ("report", "published", "url", "ytd", "prev_ytd", "ai_ytd")},
    }


def validate(out):
    checks = []

    def check(name, ok, detail=""):
        checks.append({"name": name, "ok": bool(ok), "detail": str(detail)})

    n = len(out["dates"])
    every = [out["all"], *(s["values"] for s in out["sectors"].values()), *out["state_series"].values()]
    check("Every sector and state has a full weekly history of job ads",
          n > 160 and len(out["sectors"]) == len(SECTORS) and len(out["state_series"]) == 51
          and all(len(v) == n and all(0 < x < 10000 for x in v) for v in every), n)
    check("The season pattern uses five years and averages out to zero",
          all(len(m) == 12 and all(x["years"] == 5 for x in m) and abs(sum(x["pct"] for x in m)) < 3 for m in out["season"].values()),
          [round(sum(x["pct"] for x in m), 1) for m in out["season"].values()])
    r = out["runway"]
    check("Every unemployment series loaded", all(len(v) > 60 for v in r.values()), {k: len(v) for k, v in r.items()})
    newest = {k: v[-1][1] for k, v in r.items() if v}
    parts = sum(newest.get(k, 0) for k in ("under5", "weeks5_14", "weeks15_26", "weeks27"))
    check("The lengths of unemployment add up to everyone unemployed", abs(parts / newest["unemployed"] - 1) < 0.05 if newest.get("unemployed") else False,
          f"{parts:.0f} of {newest.get('unemployed')}")
    tru = out["true_rate"]["series"][-1][1]
    check("The broader measures are higher than the official rate", newest.get("u3", 99) < newest.get("u6", 0) < tru, [newest.get("u3"), newest.get("u6"), tru])
    return checks
