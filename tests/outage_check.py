"""Checks scripts/outage.py: which companies are gone because iCIMS is down. Run: python3 tests/outage_check.py"""
import datetime as dt
import sys
from pathlib import Path
sys.path.insert(0, str(Path(__file__).resolve().parent.parent / "scripts"))
import build_jobs
import outage

plain, day = build_jobs.plain, dt.date(2027, 1, 2)
known = {"charles schwab": ("Charles Schwab", set()), "pepsico": ("PepsiCo", set()), "citadel": ("Citadel", {"The Citadel"}), "ramp": ("Ramp", set())}
listed = ["Charles Schwab Corporation", "PepsiCo", "The Citadel", "Ramp", "Kimley-Horn", "KIMLEY HORN", "Dewberry"]
look = lambda missing=("Charles Schwab", "PepsiCo", "Citadel"), shown=("Ramp",), back=(), today=day: outage.down(today, missing, shown, back, plain, listed, known)

got = look()
assert got["since"] == "2026-12-17"
assert got["large"] == [["Charles Schwab", "Charles Schwab Corporation"], ["PepsiCo", "PepsiCo"]], got
assert got["other"] == ["The Citadel", "Kimley-Horn", "Dewberry"], "a look-alike is not the large company, a company with jobs here is not down, and two spellings are one"
assert look(shown=("Ramp", "Kimley-Horn"))["other"] == ["The Citadel", "Dewberry"], "its jobs are back"
back = look(back=("Dewberry", "PepsiCo, Inc.", "Charles Schwab"))
assert back["large"] == [] and back["other"] == ["The Citadel", "Kimley-Horn"], "any ad from iCIMS, however old, says that its site is back"
assert look(missing=("PepsiCo",))["large"] == [["PepsiCo", "PepsiCo"]]
assert look(missing=(), shown=listed) is None, "nobody is left"
assert look(today=outage.UNTIL) and look(today=outage.UNTIL + dt.timedelta(days=1)) is None, "the list ends by itself"

real = outage.names()
assert len(real) > 1500 and len(real) == len(set(real)) and not [n for n in real if "|" in n or "@" in n or n.endswith(".icims.com")]
now = outage.down(day, [n for n, _, _ in outage.coverage.majors()], (), (), plain)
large = dict(now["large"])
assert {"PepsiCo", "Charles Schwab", "State Farm", "Garmin", "AMD", "Indeed", "KB Home", "H&R Block"} <= set(large), sorted(large)
assert large["Bruker"] == "Bruker" and large["Charles Schwab"] == "Charles Schwab Corporation"
print("ok")
