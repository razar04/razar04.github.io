"""Turns the location text of an ad, as hiring systems write it, into "City, ST" or a state's name.
Nothing raw reaches the page: what cannot be read as a place is left out."""
import collections, json, re

import geo
import listings

CODES = {name.lower(): code for code, name in listings.STATES.items()}
# "New Hampshire" is not the town of Hampshire, nor "West Virginia" a Virginia one
TWO_WORD_STATE = re.compile(r"\b(?<!west )(new hampshire|new jersey|new mexico|new york|north carolina|north dakota|south carolina|south dakota|west virginia|rhode island)\b")
STREET = re.compile(r"\b(st|street|ave|avenue|rd|road|blvd|boulevard|drive|dr|way|lane|ln|pkwy|parkway|suite|ste|floor|hwy|highway|court|ct|circle)\b")
NOT_CITY = {"home", "office", "center", "headquarters", "remote", "hybrid", "united", "states", "usa", "us", "county", "area", "campus",
            "site", "store", "hq", "main", "various", "multiple", "locations", "region", "field", "virtual", "work", "from", "of", "the", "location"}


def marked(label):
    """"US - TX - Richardson", "USA VA Chantilly" and "Princeton - NJ - US" with the state set off by a comma,
    which is what listings.places looks for."""
    def state(m):
        return f"US, {m[1]}" if m[1].lower() in listings.STATES else m[0]

    out = re.sub(r"\bUSA?\b[\s\-\u2013>,/|]{1,4}([A-Z]{2})\b", state, label or "")
    return re.sub(r"\b([A-Z]{2})\s*[\-\u2013]\s*USA?\b", state, out)


def code_of(region):
    region = (region or "").strip().lower().removeprefix("us-")
    return region if region in listings.STATES else CODES.get(region)


def title_case(name):
    """"atlantic city" and "HOBOKEN" as a person would write them; names already mixed are left alone."""
    if name != name.lower() and name != name.upper():
        return name
    out = " ".join(w[:1].upper() + w[1:] for w in name.lower().split())
    return re.sub(r"\b(Mc)([a-z])", lambda m: m[1] + m[2].upper(), out)


def parts(locations_json):
    """The (city, state code) pairs a hiring system gave as separate fields."""
    try:
        items = json.loads(locations_json) if locations_json else []
    except ValueError:
        return []
    out = []
    for item in items if isinstance(items, list) else []:
        if not isinstance(item, dict):
            continue
        state, city = code_of(item.get("region")), " ".join(str(item.get("city") or "").split())
        if state and city and re.fullmatch(r"[A-Za-z .'\-]{2,40}", city) and not set(city.lower().split()) & NOT_CITY:
            out.append((city, state))
    return out


class Cities:
    """City names per state, learned from the ads whose hiring system gives city and state apart."""

    def __init__(self):
        self.seen = collections.defaultdict(collections.Counter)

    def add(self, pairs):
        for city, state in pairs:
            self.seen[state, city.lower()][city] += 1

    def name(self, state, city, at_least=1):
        found = self.seen.get((state, city.lower()))
        if not found or sum(found.values()) < at_least:
            return None
        return title_case(max(found, key=lambda n: (found[n], n != n.upper() and n != n.lower())))

    def find(self, text, state):
        """The longest city of this state named in free text, not counting street names."""
        low = text.lower().replace("-", " ")
        # a state written out names no town, except New York the city
        low = TWO_WORD_STATE.sub(lambda m: m[0] if (m[1], state) == ("new york", "ny") else "|", low)
        words = re.sub(r"[^a-z.'\s]+", " ", low).split()
        for size in (3, 2, 1):
            for at in range(len(words) - size + 1):
                piece = " ".join(words[at:at + size])
                after = words[at + size] if at + size < len(words) else ""
                if set(words[at:at + size]) & NOT_CITY or len(piece) < 3 or STREET.fullmatch(after.rstrip(".")):
                    continue
                if piece in CODES:      # "New York" the state, unless it is all there is
                    if (piece, state) not in (("new york", "ny"), ("washington", "dc")):
                        continue
                found = self.name(state, piece, at_least=3)
                if found:
                    return found
        return None


def written(text, state):
    """The town in "Halfmoon, NY" when too few ads have named it for it to be learned."""
    for m in re.finditer(r"(?:^|[|;/])\s*([A-Za-z][A-Za-z .'\-]{1,28}),\s*" + state.upper() + r"\b", text):
        city = " ".join(m[1].split())
        words = city.lower().split()
        if len(words) <= 3 and not set(words) & NOT_CITY and city.lower() not in CODES and not STREET.search(city.lower()):
            return title_case(city)
    return None


def towns(raw, pairs, states, cities):
    """Every (city, state code) an ad names, as the page writes them."""
    named = []
    for city, state in pairs:
        if state in states:
            named.append(("Washington" if state == "dc" else cities.name(state, city) or title_case(city), state))
    if not named:
        for state in states:
            city = "Washington" if state == "dc" and "washington" in (raw or "").lower() else cities.find(raw or "", state) or written(raw or "", state)
            if city:
                named.append((city, state))
    out = {}                            # "NYC" and "New York City" are one town
    for city, state in named:
        at = (state, geo.key(city, state))
        out.setdefault(at, (geo.NAMED.get(at, city), state))
    return list(out.values())


def show(raw, pairs, states, remote, cities, named=None):
    """One line for the card: "Hoboken, NJ", "Princeton, NJ +2 more", "New Jersey" or "Remote, US"."""
    states = list(states)
    named = towns(raw, pairs, states, cities) if named is None else named
    covered = {state for _, state in named}
    spots = [f"{city}, {state.upper()}" for city, state in named] + [listings.STATES[s] for s in states if s not in covered]
    if not spots:
        return "Remote, US" if remote else "United States"
    more = f" +{len(spots) - 1} more" if len(spots) > 1 else ""
    return ("Remote · " if remote else "") + spots[0] + more
