"""The words a job title is searched by. market/search.js applies the same rules to what someone types;
tests/search.cases.json checks that the two agree."""
import roles

# short forms written in full, after roles.norm has already handled sr, jr, ops and the like
SHORT = {"mgr": "manager", "swe": "software engineer", "bizops": "business operations", "revops": "revenue operations",
         "mktg": "marketing", "engr": "engineer", "dir": "director", "asst": "assistant", "coord": "coordinator",
         "vp": "vice president", "svp": "senior vice president", "evp": "executive vice president", "avp": "assistant vice president"}
# only plurals of job words: "operations", "sales" and "systems" are not plurals of anything someone would type
PLURAL = {w + "s": w for w in ("engineer", "manager", "analyst", "developer", "specialist", "architect", "consultant", "coordinator",
                               "designer", "director", "scientist", "planner", "recruiter", "accountant", "representative", "solution", "service")}
# words that say nothing about the kind of work; seniority is a filter of its own
SKIP = set("a an and at for in of on or the to with i ii iii iv v vi senior junior remote hybrid onsite full time part us usa new &".split())
# a long form is also found by its short one
ALSO = ((" mergers & acquisitions ", "m&a"), (" research & development ", "r&d"), (" lead gen ", "generation"), (" tpm ", "technical"))


def words(title):
    """The distinct searchable words of a title, in order."""
    out, text = [], roles.norm(title)
    for word in text.split():
        for piece in SHORT.get(word, word).split():
            piece = PLURAL.get(piece, piece)
            if len(piece) > 1 and not piece.isdigit() and piece not in SKIP and piece not in out:
                out.append(piece)
    return out + [short for long, short in ALSO if long in text and short not in out]
