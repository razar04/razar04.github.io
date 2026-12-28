"""Checks scripts/pay_data.py without calling BLS. Run by pay.test.js."""
import datetime as dt
import io
import json
import sys
import tempfile
import zipfile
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
# the state file: a spreadsheet inside a zip, built here in miniature
def cell(column, number, text):
    return f'<c r="{column}{number}" t="inlineStr"><is><t>{text}</t></is></c>'


COLUMNS = ["PRIM_STATE", "AREA_TYPE", "NAICS", "OCC_CODE", "TOT_EMP", "A_PCT25", "A_MEDIAN", "A_PCT75"]
LETTERS = "ABCDEFGH"


def state_zip(folder, lines, name="state_M2025_dl.xlsx"):
    xml = "".join(f'<row r="{i}">' + "".join(cell(c, i, v) for c, v in zip(LETTERS, line)) + "</row>"
                  for i, line in enumerate([COLUMNS, *lines], 1))
    book = io.BytesIO()
    with zipfile.ZipFile(book, "w") as z:
        z.writestr("xl/worksheets/sheet1.xml",
                   f'<worksheet xmlns="{p.SHEET[1:-1]}"><sheetData>{xml}</sheetData></worksheet>')
    path = Path(folder) / "state.zip"
    with zipfile.ZipFile(path, "w") as z:
        z.writestr("oesm25st/" + name, book.getvalue())
    return path


def line(code, *values, state="TX", area="2"):
    return [state, area, "000000", code, *(values or ("500", "50000", "70000", "90000"))]


with tempfile.TemporaryDirectory() as folder:
    lines = [line(code) for code in [*p.OCCUPATIONS, p.ALL]]
    lines[0] = line(first, "**", "60000", "#", "#")
    lines[1] = line(list(p.OCCUPATIONS)[1], "500", "*", "*", "*")
    lines.append(line(first, "9", "1", "2", "3", state="PR", area="3"))
    year, rows = p.sheet_rows(state_zip(folder, lines))
    tx = p.build_states(rows, year, ["tx"], "2026-01-01")["tx"]
    assert year == "2025" and tx["all"]["median"] == 70000
    assert tx["occupations"][first] == {"p25": 60000, "median": 239200, "p75": 239200, "capped": ["median", "p75"]}
    assert list(p.OCCUPATIONS)[1] not in tx["occupations"], "a withheld wage is left out, not filled in"
    for broken, why in ((lines, "a state with no rows"), ([line(p.ALL)], "too few job titles")):
        try:
            p.build_states(p.sheet_rows(state_zip(folder, broken))[1], "2025", ["tx", "wy"], "2026-01-01")
        except ValueError:
            pass
        else:
            raise AssertionError(why)
    # a blank or garbled figure is damage, not something BLS withheld
    for bad in (("500", "50000", "", "90000"), ("500", "50000", "7O000", "90000"), ("", "50000", "70000", "90000")):
        try:
            p.build_states(p.sheet_rows(state_zip(folder, [*lines[:-2], line(p.ALL), line(first, *bad)]))[1], "2025", ["tx"], "x")
        except ValueError:
            pass
        else:
            raise AssertionError(f"accepted {bad}")
    # titles that are there now must not quietly disappear
    old = Path(folder) / "have"
    old.mkdir()
    p.save(tx, old / "tx.json")
    fewer = {**tx, "occupations": dict(list(tx["occupations"].items())[1:])}
    for year_, allowed in (("2025", False), ("2026", True)):
        try:
            p.check_losses({"tx": {**fewer, "year": year_}}, old)
            assert allowed, "a title vanished within the same year"
        except ValueError:
            assert not allowed
    try:
        p.sheet_rows(state_zip(folder, lines, name="something.xlsx"))
    except ValueError:
        pass
    else:
        raise AssertionError("another spreadsheet must be refused")
print("pay checks passed")
