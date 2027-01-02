"""Which industries an employer is in. A file of ads gives each employer a number whose bits are positions in INDUSTRIES.

Three steps. Well-known employers, the Fortune 1000 among them, are listed in industries.txt. The rest are read by a small word model
(industry_words.json, made by industry_train.py) from the employer's name, its titles and up to three of its ads; a label
is given only above the score at which about 85 in 100 were right on employers the model had not seen. An employer that
nothing fits gets 0, which the page calls "Industry not known". "AI" means a company whose own business is AI: it is
given to employers on the list, with AI in the name, or whose ads call it an AI company, never for only using AI."""
import json
import re
from pathlib import Path

INDUSTRIES = ("ai", "tech", "tel", "fin", "ins", "health", "bio", "def", "gov", "edu", "npo", "energy", "mfg", "auto", "build", "real",
              "retail", "travel", "media", "prof", "trans", "serv", "staff")          # market/search.js has the same order
LIST, WORDS = Path(__file__).with_name("industries.txt"), Path(__file__).with_name("industry_words.json")
ADS, TITLES, MOST = 3, 12, 2        # read at most so many ads and titles, and give at most so many industries
CLOSE = 3                           # a second industry has to be about as sure as the first

WORD = re.compile(r"[a-z][a-z&'’+-]*[a-z]")
AI_NAME = re.compile(r"\bAI\b|\.ai\b|\bA\.I\.|[a-z]AI\b")
AI_SELF = re.compile(r"\b(?:is|are|we['’]re|building) (?:an?|the|our|this)?\s?(?:(?!becoming|like|with|not)[\w-]+,? ){0,5}?(?:AI|artificial intelligence|foundation model|generative AI|GenAI)"
                     r"(?:[- ](?:native|first|powered|driven|infrastructure|research|robotics|software|safety|product|cloud|data|agents?|automation|security|chip|hardware|and [\w-]+))*[- ](?:company|startup|start-up|lab|unicorn)\b", re.I)
AGENCY_NAME = re.compile(r"\b(?:staffing|recruiting|recruitment|recruiters?|talent (?:solutions|search|partners)|executive search|search (?:group|partners|associates)|personnel services)\b", re.I)
AGENCY_SELF = re.compile(r"\b[Oo]ur client(?: is\b|,| has\b| seeks\b)|\b(?:is|are|[Ww]e['’]re) (?:an?|the) (?:(?!\bnot\b)[^.]){0,50}\b(?:staffing|recruit(?:ing|ment)|executive search)(?: and [\w-]+)? (?:agency|firm|company)\b")


# With no ad to read, only titles and the name speak for an employer, and the word model then takes many a plain list of titles for a
# public body's: it had refineries and a tractor maker under Government. So that one is given only to a name that says so.
PUBLIC = re.compile(r"\b(?:city|county|state|town|township|village|borough|parish|public|department|dept|government|municipal|authority|commission|district|courts?|police|sheriff|agency|council|tribe|tribal|nation)\b", re.I)


# only words that never tell two firms apart; "Compass" and "Compass Group" are two (coverage.core would make them one)
FORM = re.compile(r"\b(?:the|inc|incorporated|llc|l l c|llp|lp|ltd|limited|corp|corporation|co|company|plc|pc|careers|jobs)\b")


def core(name):
    """A name without its legal form and without notes in brackets."""
    plain = re.sub(r"['\u2019]", "", re.sub(r"\(.*?\)", " ", name).lower()).replace("&", " and ")
    plain = " ".join(re.sub(r"[^\w]+", " ", plain).split())
    return re.sub(r"(?:^and | and$)", "", " ".join(FORM.sub(" ", plain).split())) or plain


def part(text):
    """Where an ad says who the employer is: its start and its end."""
    return text if len(text) < 3200 else text[:1900] + " . " + text[-1300:]


def features(company, titles, texts):
    """What the model looks at: words and pairs of words of the ads, words of titles (t:) and of the name (n:)."""
    own, out = set(WORD.findall(company.lower())), set()
    for text in texts:
        found = [w for w in WORD.findall(text.lower()) if w not in own]
        out.update(w for w in found if len(w) > 2)
        out.update(f"{a} {b}" for a, b in zip(found, found[1:]))
    out.update("t:" + w for title in titles for w in WORD.findall(title.lower()) if len(w) > 2)
    out.update("n:" + w for w in own)
    return out


def listed(path=LIST):
    """{the core of a name: [industries]} from the list made by hand."""
    out = {}
    for line in path.read_text(encoding="utf-8").splitlines():
        if line.strip() and not line.startswith("#"):
            codes, names = line.split(":", 1)
            for name in filter(None, map(str.strip, names.split(";"))):
                was = out.setdefault(core(name), [])
                was += [c for c in codes.split() if c not in was]
    return out


class Reader:
    """Gathers what is needed while the ads are read, then answers for an employer."""

    def __init__(self, known=None, model=None):
        self.known = listed() if known is None else known
        model = json.loads(WORDS.read_text(encoding="utf-8")) if model is None else model
        self.codes, self.base, self.least, self.weights = model["codes"], model["base"], model["least"], model["words"]
        self.cores, self.seen = {}, {}          # seen: {the core of a name: [ads read, titles read, features in the model, says it is an AI company, says it is an agency]}

    def core(self, company):
        if company not in self.cores:
            self.cores[company] = core(company)
        return self.cores[company]

    def add(self, company, title, text):
        if self.core(company) in self.known:
            return
        was = self.seen.setdefault(self.core(company), [0, 0, set(), 0, 0])
        texts, titles = [], []
        if text and was[0] < ADS:
            texts, was[0] = [part(text)], was[0] + 1
            was[3] += bool(AI_SELF.search(texts[0]))
            was[4] += bool(AGENCY_SELF.search(texts[0]))
        if was[1] < TITLES:
            titles, was[1] = [title], was[1] + 1
        if texts or titles:
            was[2] |= features(company, titles, texts) & self.weights.keys()

    def score(self, company):
        """{industry: score} by the word model."""
        total = list(self.base)
        for word in sorted(self.seen.get(self.core(company), (0, 0, ()))[2]):          # in one order, so that a close call falls the same way every day
            for place, weight in self.weights[word]:
                total[place] += weight
        return dict(zip(self.codes, total))

    def of(self, company):
        """The employer's industries, surest first."""
        known = self.known.get(self.core(company))
        if known:
            return list(known)
        ads, _, _, ai, agency = self.seen.get(self.core(company), (0, 0, (), 0, 0))
        if AGENCY_NAME.search(company) or ads and agency * 2 >= ads:
            return ["staff"]
        score = self.score(company)
        sure = {c: score[c] - self.least[c] for c in score if score[c] >= self.least[c] and (c != "gov" or ads or PUBLIC.search(company))}
        fits = [c for c in sorted(sure, key=sure.get, reverse=True) if sure[c] >= max(sure.values()) - CLOSE][:MOST]
        return (["ai"] if AI_NAME.search(company) or ads and ai * 2 >= ads and ai else []) + fits


def number(codes):
    """The industries as one number."""
    return sum(1 << INDUSTRIES.index(c) for c in set(codes))
