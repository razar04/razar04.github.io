"""Which job roles a title belongs to. The roles are in market/roles.json; market/roles.js applies the same rules
in the page, and tests/roles.cases.json checks that the two agree."""
import json, re
from pathlib import Path

DATA = json.loads((Path(__file__).resolve().parent.parent / "market" / "roles.json").read_text(encoding="utf-8"))
ROLES, NEVER = DATA["roles"], DATA.get("notAny", [])

# one spelling per title: lower case, punctuation out, common short forms written in full
SPELLED = [(re.compile(pattern), new) for pattern, new in (
    (r" and ", " & "), (r" fp & a(?= )", " fp&a"), (r" l & d(?= )", " l&d"), (r" biz ops(?= )", " bizops"), (r" rev ops(?= )", " revops"),
    (r" dev ops(?= )", " devops"), (r" ops(?= )", " operations"), (r" sr(?= )", " senior"), (r" jr(?= )", " junior"),
    (r" fullstack(?= )", " full stack"), (r" helpdesk(?= )", " help desk"), (r" back end(?= )", " backend"),
    (r" front end(?= )", " frontend"), (r" cyber security(?= )", " cybersecurity"))]
# a quick first look, so the many titles that belong to no role cost one search
ANY = re.compile(" (?:" + "|".join(sorted((re.escape(p) for r in ROLES for p in r["titles"]), key=len, reverse=True)) + ")(?= )")


# "Manager, Product" is a product manager; "Program Manager, Product Security" is not (see market/roles.js)
TURNED = re.compile(r"^(manager|analyst|coordinator|director(?! of)) ")
RANK_WORDS = set("senior junior associate assistant group principal lead staff global regional national area district "
                 "deputy interim executive managing general technical vp avp i ii iii intern trainee".split())


# "Director of Product Engineering" leads engineering: after "director of product" these words name other work
HEADS = re.compile(r"^(director|director of|head of|vp|vp of) product$")
OTHER_WORK = set("engineering development analytics analysis science design quality safety security support operations marketing finance counsel legal compliance sales communications partnerships aligned".split())


def holds(text, phrase):
    turned, head = TURNED.match(phrase), HEADS.match(phrase)
    if not turned and not head:
        return f" {phrase} " in text
    at = text.find(f" {phrase} ")
    while at >= 0:
        before, after = text[:at].split(), text[at + len(phrase) + 2:].split()
        if (not turned or not before or before[-1] in RANK_WORDS) and (not head or not after or after[0] not in OTHER_WORK):
            return True
        at = text.find(f" {phrase} ", at + 1)
    return False


def norm(title):
    plain = " ".join(re.sub(r"[^a-z0-9&]+", " ", title.lower()).replace("&", " & ").split())
    text = f" {plain} "
    for pattern, new in SPELLED:
        text = pattern.sub(new, text)
    return text


def matches(title):
    """The ids of every role the title belongs to, in the order the roles are listed."""
    text = norm(title)
    if not ANY.search(text) or any(f" {x} " in text for x in NEVER):
        return []
    return [r["id"] for r in ROLES
            if any(holds(text, p) for p in r["titles"]) and not any(f" {x} " in text for x in r.get("not", ()))]
