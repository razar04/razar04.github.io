"""Checks scripts/pay_data.py without calling BLS. Run by pay.test.js."""
import datetime as dt
import json
import sys
import tempfile
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent / "scripts"))
import pay_data as p  # noqa: E402

VALUES = {"jobs": "5000", "p25": "50000", "median": "70000", "p75": "90000"}


def reply(overrides=None, year="2025"):
    """A BLS-shaped reply for every series the script asks for."""
    series = []
    for code in [*p.OCCUPATIONS, p.ALL]:
        for measure, value in VALUES.items():
            sid = p.series_id(code, measure)
            data = (overrides or {}).get(sid, [{"year": year, "value": value, "footnotes": [{}]}])
            series.append({"seriesID": sid, "data": data})
    return {"status": "REQUEST_SUCCEEDED", "Results": {"series": series}}


def refused(found):
    try:
        p.build(found, dt.date(2026, 1, 1))
    except ValueError:
        return True
    return False


good = p.build(p.read_reply(reply()), dt.date(2026, 1, 1))
assert len(good["occupations"]) == len(p.OCCUPATIONS) and good["all"]["median"] == 70000
assert good["year"] == "2025" and good["retrieved"] == "2026-01-01"
assert set(p.FIELDS) and all(code in p.OCCUPATIONS for codes in p.FIELDS.values() for code in codes)

first = next(iter(p.OCCUPATIONS))
top = p.series_id(first, "p75")
ceiling = [{"year": "2025", "value": "-", "footnotes": [{"text": "Wage is equal to or greater than $115.00 per hour or $239,200 per year"}]}]
capped = p.build(p.read_reply(reply({top: ceiling})), dt.date(2026, 1, 1))["occupations"][first]
assert capped["p75"] == 239200 and capped["capped"] == ["p75"]

assert refused(p.read_reply(reply({top: []}))), "a missing figure must stop the write"
assert refused(p.read_reply(reply({top: [{"year": "2025", "value": "-", "footnotes": [{}]}]}))), "a dash without a ceiling"
assert refused(p.read_reply(reply({top: [{"year": "2025", "value": "10", "footnotes": [{}]}]}))), "figures out of order"
assert refused(p.read_reply(reply({top: [{"year": "2024", "value": "90000", "footnotes": [{}]}]}))), "mixed years"
try:
    p.read_reply({"status": "REQUEST_NOT_PROCESSED", "message": ["daily limit"]})
except ValueError:
    pass
else:
    raise AssertionError("a refused request must raise")
with tempfile.TemporaryDirectory() as folder:
    out = Path(folder) / "pay.json"
    p.save(good, out)
    try:
        p.save({**good, "year": "2024"}, out)
    except ValueError:
        pass
    else:
        raise AssertionError("an older year must not replace a newer one")
    assert json.loads(out.read_text(encoding="utf-8"))["year"] == "2025"
    p.save({**good, "year": "2026"}, out)
    assert json.loads(out.read_text(encoding="utf-8"))["year"] == "2026" and [x.name for x in Path(folder).iterdir()] == ["pay.json"]
print("pay checks passed")
