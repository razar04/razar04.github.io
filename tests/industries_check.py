"""Checks scripts/industries.py: the list, the word model, AI companies, agencies, and the order the page shares."""
import re
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT / "scripts"))
import industries as ind

# the page reads the same bits
shared = re.search(r"const INDUSTRIES = (\[\[.*?\]\])\s*\.map", (ROOT / "market" / "search.js").read_text(encoding="utf-8"), re.S)[1]
assert tuple(re.findall(r"\['(\w+)', ", shared)) == (*ind.INDUSTRIES, "unsaid"), "the industries are in another order in market/search.js"

known = ind.listed()
assert all(code in ind.INDUSTRIES for codes in known.values() for code in codes), "an unknown industry in the list"
assert ind.core("The Hershey Company") == ind.core("Hershey") and ind.core("Compass") != ind.core("Compass Group")

read = ind.Reader()
assert read.of("JPMorgan Chase") == ["fin"] and read.of("NVIDIA") == ["ai", "tech"] and read.of("Fidelity") == ["fin"]


def of(company, title="Accountant", *texts):
    for text in texts or ("",):
        read.add(company, title, text)
    return read.of(company)


assert of("First State Bank of Elm Grove", "Loan Officer", "We are a community bank. Members of the lending team open deposit accounts and loans for our customers.") == ["fin"]
assert of("Elm Grove Unified School District", "Payroll Clerk", "The school district serves 4,000 students from kindergarten to grade 12.") == ["edu"]
assert "health" in of("Elm Grove Regional Hospital", "Patient Access Representative", "Registers patients at the hospital and verifies insurance with clinical staff and physicians.")
assert of("City of Elm Grove", "City Clerk", "The City of Elm Grove seeks a clerk for the City Council.") == ["gov"]
assert "ai" in of("Loomly AI") and "ai" in of("Plinth", "Engineer", "Plinth is an applied AI company. We train models.")
assert "ai" not in of("Brisk", "Engineer", "We partner with every leading AI company and use AI tools daily.")
assert of("Elm Recruiting Partners") == ["staff"] and of("Harlow Lane", "Controller", "Our client is a manufacturer of pumps.") == ["staff"]
assert of("Zq", "Coordinator", "Apply now.") == [], "nothing to go by gives no industry"
assert ind.number(["ai", "fin"]) == 1 | 1 << ind.INDUSTRIES.index("fin") and ind.number([]) == 0
print("ok")
