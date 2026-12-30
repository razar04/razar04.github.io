"""Which job roles a title belongs to. The roles are in market/roles.json; market/roles.js applies the same rules
in the page, and tests/roles.cases.json checks that the two agree."""
import json, re
from pathlib import Path

DATA = json.loads((Path(__file__).resolve().parent.parent / "market" / "roles.json").read_text(encoding="utf-8"))
ROLES, NEVER = DATA["roles"], DATA.get("notAny", [])
# broad groups for titles in no role, first match first (see market/roles.json)
FAMILIES = [(f["id"], re.compile(f["words"])) for f in DATA.get("families", [])]

# one spelling per title: lower case, punctuation out, common short forms written in full
SPELLED = [(re.compile(pattern), new) for pattern, new in (
    (r" and ", " & "), (r" fp & a(?= )", " fp&a"), (r" l & d(?= )", " l&d"), (r" biz ops(?= )", " bizops"), (r" rev ops(?= )", " revops"),
    (r" dev ops(?= )", " devops"), (r" ops(?= )", " operations"), (r" sr(?= )", " senior"), (r" jr(?= )", " junior"),
    (r" fullstack(?= )", " full stack"), (r" helpdesk(?= )", " help desk"), (r" back end(?= )", " backend"),
    (r" front end(?= )", " frontend"), (r" cyber security(?= )", " cybersecurity"),
    (r" m & a(?= )", " m&a"), (r" r & d(?= )", " r&d"), (r" s & op(?= )", " s&op"))]
# names whose punctuation is part of them, spelled out before punctuation is dropped
TECH = [(re.compile(pattern), new) for pattern, new in (
    (r"\bc\+\+", " cplusplus "), (r"\bc#", " csharp "), (r"\bf#", " fsharp "), (r"(?:\bdot ?|\.)net\b", " dotnet "),
    (r"\btitle[\s-]+(iii|ii|iv|ix|vii|vi|i)\b", r" title\1 "))]
# a quick first look, so the many titles that belong to no role cost one search
ANY = re.compile(" (?:" + "|".join(sorted((re.escape(p) for r in ROLES for p in r["titles"]), key=len, reverse=True)) + ")(?= )")


# "Manager, Product" is a product manager; "Program Manager, Product Security" is not (see market/roles.js)
TURNED = re.compile(r"^(manager|analyst|coordinator|director(?! of)) ")
RANK_WORDS = set("senior junior associate assistant group principal lead staff global regional national area district "
                 "deputy interim executive managing general technical vp avp i ii iii intern trainee".split())


# "Director of Product Software Engineering" and "Manager, Product Software Engineering" lead engineering: see market/roles.js
HEADS = re.compile(r"^(?:director|director of|head of|vp|vp of|manager) (product|marketing|operations)$")
OTHER_WORK = {
    "product": set("engineering development analytics analysis science design quality safety security support operations marketing finance accounting costing counsel legal compliance sales communications partnerships aligned fp&a".split()),
    "marketing": set("operations analytics analysis science technology engineering finance accounting fp&a".split()),
    "operations": set("strategy analytics science engineering finance accounting fp&a".split()),
}
SEPARATOR = re.compile(r"[,;:()\[\]|\u2013\u2014]| -|- ")


def marked(title):
    """The title with a comma wherever its punctuation starts a new part."""
    parts = (norm(part).strip() for part in SEPARATOR.split(re.sub(r"(product|marketing|operations)-", r"\1, ", title.lower())))
    return " " + " , ".join(part for part in parts if part) + " "


# a phrase in a role's managersOnly list counts for a job only when the title says someone leads
LEADS = re.compile(r" (manager|director|head|chief|president|vp|svp|evp|avp|lead(?! gen)) ")


def other_work(tail, of):
    if of == "product" and tail[:3] == ["development", "&", "management"]:
        return False
    if tail[:1] != ["&"]:
        return any(w in OTHER_WORK[of] for w in tail[:2])
    return of == "product" and any(w in OTHER_WORK[of] for w in tail[2:5])


def holds(text, phrase, parts):
    turned, head = TURNED.match(phrase), HEADS.match(phrase)
    if f" {phrase} " not in text:
        return False
    if not turned and not head:
        return True
    hay = parts if head else text
    for found in re.finditer(" " + "(?: ,)? ".join(phrase.split()) + "(?= )", hay):
        before = [w for w in hay[:found.start()].split() if w != ","]
        if turned and before and before[-1] not in RANK_WORDS:
            continue
        if not head or not other_work(hay[found.end():].split(" , ")[0].split(), head[1]):
            return True
    return False


def norm(title):
    low = title.lower()
    for pattern, new in TECH:
        low = pattern.sub(new, low)
    plain = " ".join(re.sub(r"[^a-z0-9&]+", " ", low).replace("&", " & ").split())
    text = f" {plain} "
    for pattern, new in SPELLED:
        text = pattern.sub(new, text)
    return text


BY = {r["id"]: (n, r) for n, r in enumerate(ROLES)}


def primary(title, ids=None):
    """The one role a title is counted under: the most specific wording, a general role only when nothing else fits,
    else the broad family its words put it in. "" for a title in neither."""
    ids = matches(title) if ids is None else ids
    text = norm(title)
    if not ids:
        return next((id for id, words in FAMILIES if words.search(text)), "")

    def score(id):
        place, role = BY[id]
        return (not role.get("generic"), max((len(p) for p in role["titles"] if f" {p} " in text), default=0), -place)
    return max(ids, key=score)


def matches(title):
    """The ids of every role the title belongs to, in the order the roles are listed."""
    text = norm(title)
    if not ANY.search(text) or any(f" {x} " in text for x in NEVER):
        return []
    parts = marked(title)
    return [r["id"] for r in ROLES
            if any(holds(text, p, parts) and (p not in r.get("managersOnly", ()) or LEADS.search(text)) for p in r["titles"]) and not any(f" {x} " in text for x in (*r.get("not", ()), *r.get("notJob", ())))]
