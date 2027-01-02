"""Companies that have no jobs here because their hiring sites went down with iCIMS, the hiring system they run on.

iCIMS took everything it hosts offline on December 17, 2026 after a security incident, and its customers are to get their
sites back in waves from January 2027 (https://icimsstatuspage.statuspage.io). The dataset cannot read a site that is down,
so these companies vanished from it. scripts/icims.txt lists them. Each leaves the list this module gives by itself, as
soon as the dataset has an ad of its again, and the whole list ends on UNTIL: a company still gone then is gone for
another reason."""
import datetime as dt
from pathlib import Path

import coverage

LIST = Path(__file__).with_name("icims.txt")
SYSTEMS = ("icims", "jibe")          # jibe is iCIMS's own career sites
SINCE = "2026-12-17"
UNTIL = dt.date(2027, 1, 31)


def names(path=LIST):
    return [line.strip() for line in path.read_text(encoding="utf-8").splitlines() if line.strip() and not line.startswith("#")]


def down(today, missing, shown, back, plain, listed=None, known=None):
    """What the page is told, as {"since", "large": [[name, the spelling its ads use]], "other": [name]}, or None when it is over.
    missing: the large employers not in the data. shown: every employer with a job here. back: employers with an ad from
    iCIMS in the dataset today, however old. plain: what makes two spellings one name."""
    if today > UNTIL:
        return None
    known, large, other = known or coverage.spellings(), {}, {}
    here, missing = {plain(name) for name in (*shown, *back)}, set(missing)
    returned = {known[coverage.core(name)][0] for name in back if coverage.core(name) in known}
    for name in names() if listed is None else listed:
        company, unlike = known.get(coverage.core(name), (None, ()))
        if company in missing and name not in unlike:
            if company not in returned and (company not in large or plain(name) == plain(company) != plain(large[company])):
                large[company] = name
        elif plain(name) not in here:
            other.setdefault(plain(name), name)
    return {"since": SINCE, "large": sorted([name, as_] for name, as_ in large.items()), "other": list(other.values())} if large or other else None
