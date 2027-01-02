"""Which large employers the job search holds today, and which it does not. scripts/majors.txt is the list that is looked for."""
import collections
import re
from pathlib import Path

LIST = Path(__file__).with_name("majors.txt")
# words that say what kind of firm it is and not which: "The Hershey Company" and "Hershey" are one
KIND = re.compile(r"\b(the|company|companies|co|corporation|corp|incorporated|inc|group|holdings|holding|plc|llc|lp|llp|ltd|limited|us|usa|careers|career|"
                  r"jobs|technologies|technology|international|enterprises|brands|sa|nv|ag)\b")


def core(name):
    """A name cut to the part that tells firms apart. A name made of nothing else is kept whole."""
    plain = re.sub(r"['\u2019]", "", re.sub(r"\(.*?\)", " ", name).lower()).replace("&", " and ")
    plain = " ".join(re.sub(r"[^a-z0-9]+", " ", plain).split())
    return re.sub(r"(?:^and | and$)", "", " ".join(KIND.sub(" ", plain).split())) or plain        # "Levi Strauss & Co"


def lines(path=LIST):
    """(name, [other names as written, with "as ", "is " or "not " in front of some]) for each company in the list"""
    for line in path.read_text(encoding="utf-8").splitlines():
        if line.strip() and not line.startswith("#"):
            name, _, others = line.partition(" = ")
            yield name.strip(), [o.strip() for o in others.split(";") if o.strip()]


def majors(path=LIST):
    """[(name, [every spelling to look for], {employers that only look like it})]"""
    return [(name, [name, *(re.sub(r"^(?:as|is) ", "", o) for o in others if not o.startswith("not "))], {o[4:] for o in others if o.startswith("not ")})
            for name, others in lines(path)]


def spellings():
    """{a name cut to its core: (the company, {employers that only look like it})}. A company's own name comes before another's second one."""
    found = {}
    for own in (True, False):
        for name, spelled, unlike in majors():
            for s in spelled[:1] if own else spelled[1:]:
                found.setdefault(core(s), (name, unlike))
    return found


def own_names():
    """Brands and units that keep their own name: Olive Garden is Darden's, and nobody looks for it under Darden."""
    return {core(o[3:]) for _, others in lines() for o in others if o.startswith("as ")}


def renamed():
    """{a name no one would look for: the company it is}: "Genpt" is Genuine Parts"""
    return {o[3:]: name for name, others in lines() for o in others if o.startswith("is ")}


def report(jobs, undated=(), wanted=None):
    """jobs: {employer: how many}. undated: employers whose ads are in the source and give no posting date, so the last
    30 days cannot be told. Each large employer is included, with the spelling that has most jobs, or undated, or missing."""
    held = collections.defaultdict(list)
    for employer, n in jobs.items():
        held[core(employer)].append((n, employer))
    dateless, out = {core(name) for name in undated}, {"included": [], "undated": [], "missing": []}
    for name, spellings, unlike in majors() if wanted is None else wanted:
        found = [pair for spelling in spellings for pair in held.get(core(spelling), ()) if pair[1] not in unlike]
        if found:
            out["included"].append([name, max(found)[1]])
        else:
            out["undated" if any(core(s) in dateless for s in spellings) else "missing"].append(name)
    return out


def lost(before, now):
    """Large employers the last run held and this one does not."""
    return sorted({name for name, _ in (before or {}).get("included", [])} - {name for name, _ in now["included"]})
