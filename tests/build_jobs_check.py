"""The job builder: which ads are kept, how places and pay read, and which files are written. Run by build_jobs.test.js."""
import collections
import datetime as dt
import json
import sys
import zlib
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent / "scripts"))
import build_jobs  # noqa: E402
import pay_text  # noqa: E402
import places  # noqa: E402

TODAY = dt.date(2026, 12, 28)


def record(title="Product Manager", company="Acme", location="Newark, NJ", structured=None, flag=False, url=None,
           posted="2026-12-27", low=None, high=None, currency="USD", period="YEAR", text=None, system="greenhouse"):
    # crc32, not hash(): hash() changes from run to run, and the builder orders a day's ads by their link
    url = url if url is not None else f"https://example.com/{zlib.crc32(repr((title, company, location, posted)).encode())}"
    return (system, title, company, location, structured, flag, url, posted, low, high, currency, period, text)


def collect(*records):
    cities = places.Cities()
    for r in records:
        cities.add(places.parts(r[4]))
    return build_jobs.collect(records, cities, TODAY)


# Office work only, from the employer's own page, with a link, posted within the month, in the US.
kept = collect(record("Product Manager"), record("Store Manager"), record("Registered Nurse"), record("Shift Supervisor"),
               record("Surgical Services Supervisor"), record("Senior Analyst", url=""), record("Data Analyst", system="builtin"),
               record("Data Analyst", posted="2026-11-01"), record("Data Analyst", location="London, United Kingdom"))
assert [a.title for a in kept] == ["Product Manager"], [a.title for a in kept]

# One ad per employer, title and place: the newest, or among equals the one that lists pay.
same = collect(record(posted="2026-12-20", url="https://example.com/old"), record(url="https://example.com/new"),
               record(url="https://example.com/paid", low=100000, high=120000), record(company="Acme, Inc.", url="https://example.com/inc"))
assert [a.url for a in same] == ["https://example.com/paid"], same

# Pay comes from the system's field, else from a range the ad states; never a guess.
(wrong,) = collect(record("Product Manager - AZ/N. CA", location="Dallas, TX"))
assert wrong.states == () or wrong.states == [], wrong          # titled for other states: under none
(right,) = collect(record("Product Manager - AZ/N. CA", location="Phoenix, AZ"))
assert list(right.states) == ["az"], right
(far,) = collect(record("Data Engineer (Remote MD, VA, NC, TX)", location="Remote - US"))
assert far.remote and list(far.states) == ["md", "nc", "tx", "va"], far      # remote, but not from anywhere
(either,) = collect(record("Senior Program Manager - NV or CA", location="Remote - US"))
assert list(either.states) == ["ca", "nv"], either
for said, want in (("Senior Solutions Engineer (remote New York)", ["ny"]), ("People Operations Partner- Remote NW Ohio", ["oh"]),
                   ("Account Executive, Remote - Washington, DC", ["dc"])):
    (one,) = collect(record(said, location="Remote - US"))
    assert list(one.states) == want, one
# the builder learns town names from the ads' own place fields, so a vague pair of letters needs the town to be known
known = [record("Payroll Analyst", company=f"Town{i}", structured='[{"city": "Capitol Heights", "region": "MD", "country": "US"}]') for i in range(3)]
town = [a for a in collect(*known, record("Customer Service Specialist - Capitol Heights, MD", location="Remote - US")) if a.remote]
assert [list(a.states) for a in town] == [["md"]], town
(doctor,) = collect(record("Medical Affairs Manager, MD", location="Remote - US"))
assert not doctor.states, doctor                                # "Manager" is no town in Maryland
(there,) = collect(record("Network Engineer, On-site: Schriever Space Force Base, CO", location="Remote - US"))
assert not there.remote, there
(field_job,) = collect(record("Onsite Service Engineer", location="Remote - US"))
assert field_job.remote, field_job                             # there "onsite" is the job, not the place
(part,) = collect(record("Sales Manager (Remote - TX)", location="Remote - Texas | Remote - Oklahoma"))
assert part.remote and list(part.states) == ["tx"], part   # listed wider than its title: narrowed
for open_title in ("Project Manager, Kansas City Region", "Account Manager - Remote OK", "Remote MA Sales Manager", "Manager, IT/OR Systems", "Product Manager, Remote"):
    (anywhere,) = collect(record(open_title, location="Remote - US"))
    assert anywhere.remote and not anywhere.states, anywhere
# remote in nine states: offered in those, counted in none of them
nine = "Remote - Texas | Remote - Oklahoma | Remote - Ohio | Remote - Utah | Remote - Iowa | Remote - Idaho | Remote - Maine | Remote - Nevada | Remote - Kansas"
(wide,) = collect(record("Claims Analyst", location=nine))
assert wide.remote and not wide.states and len(wide.only) == 9 and wide.place == "Remote · 9 states", wide
assert build_jobs.pack([wide], [0])["r"][0][3:5] == [",".join(wide.only), 2]
(owed,) = collect(record("Accounting Manager (AR)", location="Liberal, KS"))
assert list(owed.states) == ["ks"], owed                       # receivables, not Arkansas
(field,) = collect(record(low=100000, high=140000))
assert (field.low, field.high, field.source) == (100000, 140000, 1), field
(worded,) = collect(record(text="The annual base salary range for this role is $150,000 - $180,000."))
assert (worded.low, worded.high, worded.source) == (150000, 180000, 2), worded
(none,) = collect(record(text="Join a company that raised $150,000 - $180,000 in bonus payments last year."))
assert (none.low, none.high, none.source) == (0, 0, 0), none
assert pay_text.read("We manage $2,000,000 - $5,000,000 in revenue.") is None
# pay listed by town or zone, or on a line of its own, some way after the words that introduce it
FAR = "The minimum and maximum full-time annual salaries for this role are listed below, by location. " + "Candidates are paid for the place they work in. " * 5
assert pay_text.read(FAR + "McLean, VA: $111,200 - $126,900 for Sr. Associate New York, NY: $121,300 - $138,400 for Sr. Associate") == (111200, 138400, "YEAR")
assert pay_text.read(FAR + "Employees may also be eligible for a bonus. $119,000.00 - $224,000.00 Benefits") == (119000, 224000, "YEAR")
assert pay_text.read("We offer a 401(k), tuition reimbursement and a yearly discretionary bonus. Compensation Range: $118,023 - $180,313") == (118023, 180313, "YEAR")
assert pay_text.read("medical, dental and tuition reimbursement Pay: $63,960.00 - $98,729.00/ Annual") == (63960, 98729, "YEAR")
assert pay_text.read("Bonus: $29,785 - $37,750 USD") is None and pay_text.read("You will manage a book of $150,000 - $400,000 USD") is None
assert pay_text.read("Our salaries are fair. Clients in McLean, VA hold $150,000 - $400,000 in assets") is None
assert build_jobs.yearly(50, 60, "USD", "HOUR") == (104000, 124800, "h")
assert build_jobs.yearly(5, 900000, "USD", "YEAR") is None
assert build_jobs.yearly(53000, 64000, "USD", "MONTH") is None                      # a year's figure filed as a month's
assert build_jobs.yearly(8000, 9000, "USD", "MONTH") == (96000, 108000, "")
assert build_jobs.yearly(13, 20, "USD", "HOUR") == (27040, 41600, "h")                # low, and really what the ad offers
assert build_jobs.yearly(3, 5, "USD", "HOUR") is None and build_jobs.yearly(200, 300, "USD", "HOUR") is None
assert build_jobs.yearly(9000, 12000, "USD", "YEAR") is None
# pay given with no period: five digits are a year's, two an hour's, and anything else is not guessed at
assert build_jobs.yearly(62868, 90000, "USD", None) == (62868, 90000, "")
assert build_jobs.yearly(18, 20, "USD", None) == (37440, 41600, "h")
assert build_jobs.yearly(1319.2, 1599, "USD", None) is None and build_jobs.yearly(0, 0, "USD", None) is None
(city,) = collect(record(low=62868, high=90000, period=None))
assert (city.low, city.high, city.source) == (62868, 90000, 1), city
(late,) = collect(record(text=""))
assert (late.source, late.facts) == (5, {"n": 1}) and not none.facts.get("n"), late      # no text yet: pay is not known, which is not the same as not listed
(unread,) = collect(record(low=1319.2, high=1599, period=None))
assert (unread.low, unread.high, unread.source) == (0, 0, 4), unread                 # the card says to see the ad, not "not listed"
assert build_jobs.yearly(760000, 800000, "USD", "YEAR", "Account Executive") is None
assert build_jobs.yearly(750000, 825000, "USD", "YEAR", "Chief Financial Officer") == (750000, 825000, "")
assert build_jobs.yearly(700000, 700000, "USD", "YEAR", "Account Payable Specialist") is None          # one figure, far too high
assert build_jobs.yearly(652293, None, "USD", "YEAR", "Sr. Coordinator") is None
assert build_jobs.yearly(400000, 400000, "USD", "YEAR", "Strategic Account Executive") == (400000, 400000, "")
assert build_jobs.yearly(600000, 700000, "USD", "YEAR", "Anesthesia Medical Director") == (600000, 700000, "")
import listings
assert listings.level("Title IV Specialist") == listings.level("Title Specialist") != listings.level("Engineer IV")
assert pay_text.read("Salary Range - $180 - $190") is None
# the forms large employers' own systems print: Google, PG&E, WEC Energy
assert pay_text.read("Individual pay is determined by factors including job-related skills, experience, and relevant education or training.\nUS: $240000 - $333000 (USD) + 25% bonus target + equity + benefits") == (240000, 333000, "YEAR")
assert pay_text.read("A reasonable salary range is: Bay Area Minimum: $140,000 Bay Area Mid-Point: $189,000 Bay Area Maximum: $238,000") == (140000, 238000, "YEAR")
assert pay_text.read("End Date: 01/08/2027 Minimum Posting Range: $24.08 Maximum Posting Range: $40.15 The pay range reflects") == (24.08, 40.15, "HOUR")
assert pay_text.read("Salary Range = 145,000 - 235,000 USD Annual + Benefits + Bonus") == (145000, 235000, "YEAR")
assert pay_text.read("Compensation * Base salary range of 88,000-94,000 per year * Target bonus 10%") == (88000, 94000, "YEAR")
assert pay_text.read("Compensation is fair. You will serve 10,000 - 20,000 customers a year") is None
assert pay_text.read("The pay range is 120,000 - 140,000 CAD per year") is None and pay_text.read("Salary range 30,000 - 300,000 USD") is None
assert pay_text.read("We manage assets. US: $240000 - $333000 (USD) raised so far") is None, "nothing says this is pay"
assert pay_text.read("Pay: $180 - $190 per hour") == (180.0, 190.0, "HOUR")
assert pay_text.read("The salary range in Canada is CA$120,000 - CA$140,000 per year.") is None
assert pay_text.read("Salary: CAD $90,000 - $110,000 per year.") is None and pay_text.read("salary (cad): $90,000 - $110,000 per year.") is None
assert pay_text.read("Canada: base salary $144,000 - $180,000 CAD. United States: base salary $130,000 - $160,000 USD.") == (130000.0, 160000.0, "YEAR")
assert build_jobs.yearly(100000, 120000, "EUR", "YEAR") is None

# Raw location text never reaches a card.
RAW = ["(USA) 221 River St NJ HOBOKEN Home Office", "US-NJ-Princeton-100-Headquarters", "US - TX - Richardson", "Atlantic city, NJ",
       "USA VA Chantilly", "Washington, DC", "Remote - US"]
shown = {raw: collect(record(location=raw))[0].place for raw in RAW}
for raw, place in shown.items():
    assert not any(c.isdigit() for c in place) and "(" not in place and "|" not in place, (raw, place)
    assert "Home" not in place and "Headquarters" not in place and "River" not in place, (raw, place)
assert shown["Washington, DC"] == "Washington, DC", shown
assert shown["Remote - US"] == "Remote, US", shown

# An office address is not remote work, whatever the system's flag says.
(office,) = collect(record(location="221 River St, Hoboken, NJ", flag=True))
assert not office.remote, office

# Files: rare words share a bucket, very common words are cut by state, and two of them share a file.
ads = collect(*[record("Sales Manager", company=f"Co{i}", location="Austin, TX") for i in range(4)],
              *[record("Manager", company=f"Co{i}", location="Newark, NJ") for i in range(3)],
              *[record("Sales Analyst", company=f"Co{i}", location="Boston, MA") for i in range(3)],
              record("Horology Specialist"))
files = build_jobs.index(ads, TODAY, split=5, own=2)
meta = files["meta.json"]
assert meta["split"] == ["manager", "sales"], meta["split"]
assert len(files["w/manager/and_sales.json"]["r"]) == 4
assert len(files["w/manager/tx.json"]["r"]) == 4 and len(files["w/manager/nj.json"]["r"]) == 3
assert files["w/manager/summary.json"]["n"] == 7
assert files["w/_/ho.json"]["r"][0][0] == "Horology Specialist"
assert meta["jobs"] == len(ads) == 11
assert files["w/manager/wy.json"]["r"] == [], "a state with none still has its file"
assert not [p for p in build_jobs.expected(files) if p not in files]
without = {name: data for name, data in files.items() if name != "w/manager/at_0.json"}
assert [p for p in build_jobs.expected(without) if p not in without] == ["w/manager/at_0.json"], "an employer's file is checked too"
assert len(files["w/manager/at_0.json"]["r"]) == 2, "every ad of a listed employer"
for company in {ad.company for ad in ads}:
    held = files[build_jobs.firm_file(company)]
    assert sum(held["c"][row[1]] == company for row in held["r"]) == sum(ad.company == company for ad in ads), "every ad of an employer is in its file"
    word = next(w for w in build_jobs.plain(company).split() if len(w) > 1 and w not in build_jobs.FILLER)
    assert company in [name for name, _ in files[f"c/{word[:2]}.json"]] or all(not ad.level for ad in ads if ad.company == company)
assert files["companies.csv"].count("\n") == files["firms.json"]["n"] + 1 and set(files["firms.json"]["majors"]) == {"included", "undated", "missing"}

# The summary counts jobs as the page shows them: one per employer and title, without internships.
many = collect(*[record("Sales Manager", company="Co", location=place) for place in ("Austin, TX", "Newark, NJ", "Boston, MA")],
               record("Sales Manager Intern", company="Co"), record("Sales Manager", company="Other"))
summary = build_jobs.index(many, TODAY, split=2, own=2)["w/manager/summary.json"]
assert summary["n"] == 2 and sorted(summary["companies"]) == [("Co", 1), ("Other", 1)], summary["companies"]
assert summary["states"] == {"tx": 1, "nj": 2, "ma": 1}, summary["states"]

# A hiring system's country tag is not part of the title, and shop-floor trainee posts are not office jobs.
assert build_jobs.tidy("(USA) Senior Manager, Record to Report") == "Senior Manager, Record to Report"
assert [build_jobs.office(t) for t in ("Manager In Training - Sanford, ME", "Assistant Service Manager - Winslow, ME", "Assistant Product Manager")] == [False, False, True]

# A new graduate's job is a job, not an internship.
assert [build_jobs.listings.level(t) for t in ("New Grad- Software Engineer, Platform", "Software Engineering Intern", "Apprentice Estimator")] == [1, 0, 1]
assert all(12 <= len(row) <= 17 for name, data in files.items() if name.startswith(("w/", "r/")) for row in data["r"])
json.dumps(files)

# Skills: one lean file per skill, newest first, with links and places kept apart in thousands.
# A web page's own words are not part of an employer's name; a real name that resembles them is left alone.
for given, shown in (("Careers at Acme", "Acme"), ("Acme Global Job Board", "Acme Global"), ("A&B Global Careers Page", "A&B Global"), ("Acme global recruitment page. This", "Acme"),
                     ("Acme (www.acme.example)", "Acme"), ("Acme https://boards.example.com/acme/settings", "Acme"), ("www.acme.example", "acme.example"),
                     ("Acme Health (AH External Career Site)", "Acme Health"), ("Acme Candidate Portal (External Career Site Professional)", "Acme"),
                     ("Welcome to the Acme Internal Career Center!", "Acme"), ("Acme - Corporate Careers", "Acme"), ("Join the Team at Acme", "Acme"), ("Welcome to Acme Career Center", "Acme Career Center"), ("Acme - All Jobs", "Acme"),
                     ("Acme Careers Page", "Acme"), ("Acme  Job   Openings", "Acme"), ("Acme Internal Job Board", "Acme")):
    assert build_jobs.employer(given) == shown, (given, build_jobs.employer(given))
for kept in ("Acme", "We Are Acme", "Join Acme", "Acme Bank, N.A", "Acme St. Louis", "Job Board", "Careers", "AC.Careers",
             "Acme Hiring", "Acme Recruitment", "Great Lakes Career Center", "Acme Jobs", "The Acme Company.",
             "A&B Global Careers", "Acme Careers", "Internal Job Board", "Corporate Careers Page", "Welcome to the Thicket", "Working at Heights Training"):
    assert build_jobs.employer(kept) == kept, (kept, build_jobs.employer(kept))
assert collect(record(company="Careers at Acme"))[0].company == "Acme"

import roles  # noqa: E402
import skills  # noqa: E402

skilled = collect(record("Data Analyst", text="We need SQL and Tableau.", posted="2026-12-20"),
                  record("Senior Data Analyst", company="Beta", text="SQL daily.", posted="2026-12-27", location="Austin, TX"),
                  record("Recruiter", company="Gamma", text="Greet visitors."),
                  record("Recruiter", company="Salesforce", text="Join Salesforce.", location="Boston, MA"))
files = build_jobs.index(skilled, TODAY)
sql, listed = files["s/sql.json"], {s["id"]: s for s in files["meta.json"]["skills"]}
assert listed["sql"]["n"] == 2 and listed["tableau"]["n"] == 1 and listed["salesforce"]["n"] == 0, "an employer's own product is not a skill it asked for"
assert "s/salesforce.json" not in files
assert [row[0] for row in sql["r"]] == ["Senior Data Analyst", "Data Analyst"], sql["r"]
title, employer, states, remote, age, level, low, high, source, unit, shows, role, *_ = sql["r"][0]
assert (sql["c"][employer], states, age, role) == ("Beta", "tx", 1, "data-analyst"), sql["r"][0]
assert {skills.IDS[n] for n in sql["r"][1][10]} == {"sql", "tableau"}, sql["r"][1]
links = files["s/sql/0.json"]
newest = next(a for a in skilled if a.company == "Beta")
assert links["b"] == sql["b"] == TODAY.isoformat() and links["r"][0] == [newest.url, "Austin, TX"], links
assert not [p for p in build_jobs.expected(files) if p not in files]
assert "s/sql/0.json" in build_jobs.expected(files), "a missing file of links is a broken build"

# A job is counted under one role: the most specific wording, a general one only when nothing else fits.
for title in ("Data Analyst", "Senior Product Analyst", "Business Systems Analyst"):
    assert roles.primary(title) in roles.matches(title), title
assert roles.primary("Data Analyst") == "data-analyst" and roles.primary("Horology Guru") == ""

# A broken download never replaces good files.
try:
    build_jobs.check(ads, files, None)
except Exception:
    pass
else:
    raise AssertionError("11 ads passed as a full set")

# Old ads are never published as today's.
build_jobs.check(ads, files, None, floor=1)
try:
    build_jobs.check([a._replace(age=a.age + 10) for a in ads], files, None, floor=1)
except ValueError as error:
    assert "stopped updating" in str(error), error
else:
    raise AssertionError("a dataset with nothing new for ten days passed")

# Front-line jobs whose titles sound like office ones go; the same shop's head office, and the same title at an office, stay.
import stores  # noqa: E402
OUT = [("Customer Service Representative", "Domino's"), ("General Manager(01962) - 130 Gateway Dr", "Domino's"), ("Delivery Expert", "Domino's"), ("Customer Service Representative 3897 - 8957 International Dr", "Domino's"), ("Junior Operating Partner(06334) - 1153 Bergen Pkwy", "Domino's"), ("Customer Service Representative", "Circle K"),
       ("Parts Specialist", "O'Reilly Auto Parts"), ("Inventory Specialist", "Walgreens"), ("Catering Lead", "Panera Bread"), ("Operations Manager", "CVS Health"), ("Sales Advisor - Green Hills", "Warby Parker"),
       ("Certified Occupational Therapy Assistant (COTA)", "Ensign Services"), ("Personal Trainer", "Onelife Fitness"), ("Resident Assistant", "Aldersly"), ("Team Lead - Hunting (Full Time)", "Bass Pro Shops")]
KEEP = [("Customer Service Representative", "Progressive"), ("General Manager", "Turner Construction"), ("Senior Manager - Offensive Security Operations", "CVS Health"), ("Customer Service Representative", "CVS Health"),
        ("Instructional Designer", "Home Depot"), ("Manager, Finance", "Walmart"), ("Manager, Process Improvement", "Walmart"), ("Senior Software Engineer", "Domino's"), ("Director, Store Operations", "Target"),
        ("OTA Platform Engineer", "Rivian"), ("Operations Manager", "Amazon"), ("Operating Partner", "General Atlantic"), ("Summer 2027 Intern: Field Supply Chain - Area Manager", "Walmart"), ("Target Account Manager", "Salesforce"), ("Sales Representative", "Gap Inc. Consulting"), ("Product Manager, Parts", "AutoZone")]
for title, company in OUT:
    assert stores.floor(title, company), f"kept: {title} at {company}"
for title, company in KEEP:
    assert not stores.floor(title, company), f"lost: {title} at {company}"
(base,) = collect(record("Product Manager"))
many = [ad._replace(company=company, title="General Manager", place=f"Town {i}, NJ") for company in ("Marco's Pizza - MPUT", "Turner Construction") for i, ad in enumerate([base] * 9)]
assert {ad.company for ad in stores.branches(many, roles.norm)} == {"Turner Construction"}, "one general manager per pizza shop is not an office job"

# One employer under two names becomes one, and its old name still leads to it; two that only sound alike stay two.
def posts(company, titles, **more):
    return [base._replace(company=company, title=t, url=f"https://example.com/{company}/{t}", **more) for t in titles]
jobs = [f"Analyst {c}" for c in "ABCDEFGHIJ"]
both, renamed = build_jobs.joined(posts("Micron", jobs) + posts("Micron Technology", jobs[:9] + ["Buyer"]) + posts("Delta", jobs) + posts("Delta Dental", jobs[:1] + [f"Actuary {c}" for c in "ABCDEFGHI"])
                                  + posts("U.S. Bank", jobs) + posts("U.S. Bank (Elavon Careers)", jobs[:3]))
size = collections.Counter(ad.company for ad in both)
assert size == {"Micron Technology": 11, "Delta": 10, "Delta Dental": 10, "U.S. Bank": 10}, size
assert renamed == {"Micron": "Micron Technology", "U.S. Bank (Elavon Careers)": "U.S. Bank"}, renamed

# Titles keep a year or a standard in brackets whole, and lose a requisition number; names lose a slogan.
for given, want in (("Finance Intern (Summer 2027)", "Finance Intern (Summer 2027)"), ("Quality Manager (IATF 16949)", "Quality Manager (IATF 16949)"), ("Data Analyst (12345)", "Data Analyst"),
                    ("Data Analyst - 104512", "Data Analyst"), ("Account Manager (PC #: 35552)", "Account Manager")):
    assert build_jobs.tidy(given) == want, (given, build_jobs.tidy(given))
assert build_jobs.employer("For nearly 160 years, PNC") == "PNC" and build_jobs.employer("Charlie Health Clinical") == "Charlie Health"

# An ad whose date was moved keeps the date it shows, carries its earlier one, and is counted by that.
import redated  # noqa: E402
today, old = dt.date(2026, 12, 28), dt.date(2026, 10, 1)
moved = [dict(url="https://example.com/a", title="Data Analyst"), dict(url="https://example.com/b", title="Data Engineer")]
rows = [("greenhouse", x["title"], "Acme", "Newark, NJ", None, False, x["url"], "2026-12-26", 0, 0, "", "", None) for x in moved]
listed = {ad.title: ad for ad in build_jobs.collect(rows, places.Cities(), today, {redated.key(moved[0]["url"], "Data Analyst"): redated.number(old)})}
assert (listed["Data Analyst"].shown, listed["Data Analyst"].first, listed["Data Analyst"].age) == (2, 88, 30), listed["Data Analyst"]
assert (listed["Data Engineer"].first, listed["Data Engineer"].age) == (0, 2)
packed = build_jobs.pack(list(listed.values()), [0, 1])["r"]
assert sorted((r[5], r[14] if len(r) > 14 else 0) for r in packed) == [(2, 0), (2, 88)], packed
# what each role's ads ask for, out of 1,000 ads that name two skills or more; a role with too few such ads says nothing
few = [ad._replace(skills=(0, 1) if n % 2 else (0, 2)) for n, ad in enumerate([base] * 40)] + [base._replace(skills=(3,))] * 9
fit = build_jobs.fit_table(few, {"data-analyst": list(range(40)), "payroll": list(range(40, 49))})
assert fit == {"all": {0: 1000, 1: 500, 2: 500}, "roles": {"data-analyst": {0: 1000, 1: 500, 2: 500}}}, fit
import pdf_reader  # noqa: E402
try:
    pdf_reader.unpack(b"another file")
except ValueError as error:
    assert "not the file it should be" in str(error)
else:
    raise AssertionError("a PDF reader that was changed on the way was accepted")

print("ok")
