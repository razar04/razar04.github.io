"""Pay read from one figure, the facts behind the Details button, and towns and their distances."""
import io
import sys
import tempfile
import zipfile
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent / "scripts"))
import facts
import geo
import pay_text
import places

PAY = {
    "Salary: $65,000.00 annually": (65000, 65000, "YEAR"), "Starting Pay: $20.00/hour + overtime over 40 hours": (20, 0, "HOUR"),
    "Compensation: Up to $115K, with benefits": (0, 115000, "YEAR"), "Hourly Rate: $24.04": (24.04, 24.04, "HOUR"),
    "The annual salary for this position is **$196,369** (Level D)": (196369, 196369, "YEAR"), "Base compensation $ 80,000+ commissions": (80000, 0, "YEAR"),
    "Pay Range Minimum $133,827 Midpoint $177,320 Maximum $220,792": (133827, 220792, "YEAR"), "Pay Range - Start: $70,320.00 Pay Range - End: $105,480.00": (70320, 105480, "YEAR"),
    "The current range for this role in the U.S. is $91,800.00 $223,700.00. Benefits": (91800, 223700, "YEAR"), "The pay range for this role is **$83,000** to **$127,800** USD annually": (83000, 127800, "YEAR"),
    "Scheduled Weekly Hours 40 Starting Pay Rate Range $16.52 - $19.00": (16.52, 19, "HOUR"), "Salary range: $68,500 - $88,020 Bonus eligible: No": (68500, 88020, "YEAR"),
    # money that is not the pay
    "We pay all employees $1,000 a year to travel": None, "Savings of up to $4,000 per year on insurance premiums": None, "A sign-on bonus of $25,000": None, "Pay: an additional $1.00 per hour for nights": None,
    "Earn $135 per completed visit": None, "Training wage of up to $4,000 over 8 weeks": None, "Top performers earn $150,000 annually": None, "We manage $50,000,000 in assets": None, "Compensation: $0.00": None,
}
for text, want in PAY.items():
    assert pay_text.read(text) == want, (text, pay_text.read(text), want)
assert pay_text.mentions("The center earns a weekly salary of $900") and not pay_text.mentions("A $500 referral bonus") and not pay_text.mentions("Tuition help up to $5,250")

TOLD = {
    "Bachelor's degree in finance required. MBA preferred.": {"d": "b"}, "High school diploma or GED.": {"d": "h"}, "Preferred: bachelor's degree preferred": {"d": "B"}, "We offer tuition assistance toward a bachelor's degree": {"d": "B"},
    "Hybrid: three days a week in the office": {"o": 3}, "In-office work 2-3 days per week": {"o": 3}, "You may work from home two days a week": {},
    "Must be able to travel up to 25% of the time": {"t": 25}, "Travel: 10 - 20%": {"t": 20}, "Stipend for travel. 100% medical coverage": {},
    "We are unable to offer visa sponsorship for this position": {"v": "n"}, "Authorized to work in the US without current or future sponsorship": {"v": "n"}, "Visa sponsorship is available for this role": {"v": "y"}, "Company-sponsored events and no weekend work": {},
    "U.S. citizenship is required": {"u": 1}, "Open to all regardless of U.S. citizenship status": {}, "U.S. citizenship is required for all positions with a government clearance and certain other restricted positions": {},
    "Active TS/SCI clearance required": {"s": "t"}, "Ability to obtain a secret clearance": {"s": "s+"}, "A public trust clearance is required": {"s": "p"}, "Security clearance preferred": {},
    "A friendly team in a growing firm": {}, "": {},
}
for text, want in TOLD.items():
    assert facts.read(text) == want, (text, facts.read(text), want)

assert geo.key("Saint Louis", "mo") == geo.key("St. Louis", "mo") and geo.key("Brick Township", "nj") == geo.key("Brick", "nj") and geo.key("Ft. Worth", "tx") == geo.key("Fort Worth", "tx")
assert geo.key("NYC", "ny") == geo.key("New York City", "ny") == geo.key("New York", "ny") != geo.key("Brooklyn", "ny")
cities = places.Cities()
cities.add([("NYC", "ny"), ("Jersey City", "nj")])
assert places.towns("", [("Nyc", "ny"), ("New York City", "ny"), ("Jersey City", "nj")], ["ny", "nj"], cities) == [("New York", "ny"), ("Jersey City", "nj")]
assert places.show("", [("Nyc", "ny"), ("New York City", "ny")], ["ny"], False, cities) == "New York, NY"

line = lambda name, lat, lon, state, people, country="US": "\t".join(["1", name, name, "", str(lat), str(lon), "P", "PPL", country, "", state, "", "", "", str(people), "", "", "", ""])
table = [line("Newark", 40.7357, -74.1724, "NJ", 281944), line("Newark", 1, 1, "NJ", 12), line("London", 51.5, -0.12, "ENG", 9, "GB")]
assert geo.parse(table) == {("nj", "newark"): ("Newark", 40.74, -74.17, 281944)}
with tempfile.TemporaryDirectory() as folder:                      # no file and nothing kept: cities still match by name
    assert geo.positions(Path(folder) / "none.json", Path(folder) / "missing.zip") == {}
    last = Path(folder) / "cities.json"
    last.write_text('{"c":[["Newark","nj",40.74,-74.17,5],["Nowhere","nj",null,null,1]]}', encoding="utf-8")
    assert geo.positions(last, Path(folder) / "missing.zip") == {("nj", "newark"): ("Newark", 40.74, -74.17, geo.SMALL)}
print("ok")
