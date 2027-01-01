"""Checks scripts/coverage.py: which large employers the data holds. Run: python3 tests/coverage_check.py"""
import sys
from pathlib import Path
sys.path.insert(0, str(Path(__file__).resolve().parent.parent / "scripts"))
import coverage

assert coverage.core("The Hershey Company") == coverage.core("Hershey") == "hershey"
assert coverage.core("Levi Strauss & Co") == coverage.core("Levi Strauss")
assert coverage.core("Company") == "company", "a name made only of such words is kept"
wanted = [("Ramp", ["Ramp"], set()), ("Citadel", ["Citadel"], {"The Citadel"}), ("Google", ["Google"], set()), ("EY", ["EY", "Ernst & Young"], set()), ("KPMG", ["KPMG"], set())]
got = coverage.report({"Ramp": 5, "Ramp Health": 9, "The Citadel": 2, "Ernst & Young LLP": 3}, ["Google, Inc."], wanted)
assert got == {"included": [["Ramp", "Ramp"], ["EY", "Ernst & Young LLP"]], "undated": ["Google"], "missing": ["Citadel", "KPMG"]}, got
assert coverage.lost({"included": [["Ramp", "Ramp"], ["Visa", "Visa"]]}, got) == ["Visa"]
assert coverage.lost(None, got) == [], "the first run has nothing to compare with"
names = [name for name, _, _ in coverage.majors()]
assert len(names) > 600 and len(names) == len(set(names)), "a company is listed twice"
print("ok")
