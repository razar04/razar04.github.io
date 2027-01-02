"""Run by reading.test.js. Ads read on several processors come out as on one, in the same order."""
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent / "scripts"))

if __name__ == "__main__":          # the other processors load this file too
    import reading

    TEXTS = ["Pay: $90,000 - $120,000 a year. You have 5+ years of experience with SQL and Python. You will manage a team of 4.", "", None,
             "We need Excel. A bachelor's degree is required. No direct reports.", "The salary is $50 per hour. " + "x " * 4000 + "Acme is a bank."]
    records = [(f"Analyst {n}", f"Firm {n % 7}", TEXTS[n % len(TEXTS)], n) for n in range(900)]
    ask = lambda r: None if r[3] % 11 == 0 else r[:3]
    alone, many = list(reading.ahead(records, ask, 1)), list(reading.ahead(iter(records), ask, 2))
    assert alone == many and [r[0][3] for r in many] == [n for n in range(900) if n % 11]
    first = alone[4][2][0] if alone[4][0][3] % 5 == 0 else next(said for record, _, (said, _) in alone if record[3] % 5 == 0)
    assert first.pay and first.years == 5 and not first.filing and first.facts.get("n") is None, first
    nothing = next(said for record, _, (said, _) in alone if record[3] % 5 == 2)
    assert nothing.facts == {"n": 1} and nothing.pay is None and nothing.about == ""
    assert not list(reading.ahead([], ask, 2))
    print("ok")
