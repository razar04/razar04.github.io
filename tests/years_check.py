"""The years of experience an ad asks for, and the level they give a title that names none."""
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent / "scripts"))
import listings
import years

ASKED = {
    "Minimum of 1-year experience required": 1, "Five plus (5+) years of experience in design": 5, "7-10 years of Enterprise Business analysis": 7,
    "(1) year of retail sales experience": 1, "a degree and **one year** of qualifying experience": 1, "3 to 5 years' experience": 3,
    "Requirements: three (3) or more years of progressive experience": 3, "candidates with more than 5 years of experience": 5,
    "7+ years of total experience, including 3+ years with SQL": 7,                                                    # the longest is the whole
    "a bachelor's degree and 5 years of experience, or a master's degree and 3 years of experience": 5,
    "2+ years relevant work experience, OR degree waived with 8+ years experience": 2,
    "Level II: typically, three years of relevant experience. Level III: typically, five years of relevant experience": 3,
    "2+ years of experience required. Preferred qualifications: 6+ years of experience": 2,                            # what is needed, not what is liked
    "No prior experience required": 0, "6 months of experience": 0,
    # years of something else
    "Requirements: must be at least 18 years or older, with retail experience": None, "Experience with: Pediatrics (1-12 years) Adults (18-64 years)": None,
    "Must be at least 18 years of age": None, "a 2-year program in experience design": None, "a four-year degree": None,
    "With over 20 years of experience, Acme leads the field": None, "For more than 50 years our firm has built experience in tax": None,
    "Over nine years, the charity has served families in Montana": None, "20 days of leave after three years of service": None, "Founded 10 years ago": None, "": None,
}
for text, want in ASKED.items():
    assert years.read(text) == want, (text, years.read(text), want)

INTERN, EARLY, MID, SENIOR, MANAGER, LEAD, DIRECTOR, UNSAID = range(8)
assert len(listings.LEVELS) == 8
CASES = [
    # no level in the title: the years decide, and with neither nothing is guessed
    ("Product Manager", None, UNSAID), ("Product Manager", 1, EARLY), ("Product Manager", 2, EARLY), ("Product Manager", 3, MID), ("Product Manager", 5, MID), ("Product Manager", 8, SENIOR),
    # a level in the title stands, whatever the years
    ("Senior Product Manager", 3, SENIOR), ("Junior Analyst", 4, EARLY), ("Principal Engineer", 2, LEAD), ("Marketing Manager", 2, MANAGER), ("Director of Sales", 5, DIRECTOR), ("Finance Intern", 1, INTERN),
    # numbers and short forms
    ("Engineer II", None, MID), ("Engineer III", None, SENIOR), ("Engineer 3", None, SENIOR), ("Systems Engineer - Level 2", None, MID), ("System Engineer 1", 7, SENIOR), ("Accountant I", None, EARLY),
    ("Software Engineer Stf - E4", 5, LEAD), ("Software Engineer Sr Stf - E5", None, LEAD), ("Systems Engineer - E2", None, MID), ("Software Engineer Asc - E1", None, EARLY),
    ("Program Management Mgr - L5", 5, MANAGER), ("Product Mgr III", 5, SENIOR), ("Analyst, 3 openings", None, UNSAID), ("Test Engineer, IV&V", None, UNSAID),
    # an associate is a first rank in many trades and a middle one in law
    ("Associate Product Manager", None, EARLY), ("Associate Attorney", 4, MID),
]
for title, asks, want in CASES:
    assert listings.level(title, "Acme", asks) == want, (title, asks, listings.LEVELS[listings.level(title, "Acme", asks)], listings.LEVELS[want])
print("ok")
