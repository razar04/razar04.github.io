"""Where towns are, so that a search can take in everything within some miles of one. Positions come from GeoNames
(https://www.geonames.org, CC BY 4.0), read each time the jobs are built; if it cannot be reached, the last build's are kept."""
import io, json, re, time, urllib.request, zipfile

import listings

URL = "https://download.geonames.org/export/dump/cities500.zip"
SMALL = 1000            # a town with no ad of its own is listed when at least this many people live there
ALIKE = {("ny", "new york city"): "new york", ("ny", "nyc"): "new york", ("ny", "manhattan"): "new york", ("ny", "new york new york"): "new york", ("ny", "the bronx"): "bronx",
         ("dc", "washington dc"): "washington", ("dc", "washington d c"): "washington"}
NAMED = {("ny", "new york"): "New York", ("dc", "washington"): "Washington"}          # as the page writes them

# towns ads name often that GeoNames lacks or writes otherwise, placed by hand to within a mile or two
BY_HAND = {("md", "annapolis junction"): (39.12, -76.78), ("md", "linthicum heights"): (39.21, -76.66), ("va", "quantico"): (38.52, -77.29), ("va", "mc lean"): (38.93, -77.18), ("va", "dulles"): (38.96, -77.45),
           ("va", "crystal city"): (38.86, -77.05), ("pa", "newtown square"): (39.99, -75.4), ("pa", "west point"): (40.21, -75.3), ("pa", "chadds ford"): (39.87, -75.59), ("oh", "west chester"): (39.33, -84.41),
           ("nj", "hamilton"): (40.21, -74.67), ("nj", "moorestown"): (39.97, -74.94), ("nj", "wall"): (40.17, -74.1), ("nj", "monroe"): (40.32, -74.43), ("nj", "lawrence"): (40.3, -74.74), ("nj", "holmdel"): (40.35, -74.18),
           ("nj", "branchburg"): (40.56, -74.7), ("nj", "parsippany troy hills"): (40.86, -74.43), ("nj", "east windsor"): (40.26, -74.53), ("nj", "south brunswick"): (40.38, -74.53), ("nj", "jackson"): (40.1, -74.36),
           ("nj", "egg harbor"): (39.38, -74.61), ("ny", "hopewell junction"): (41.58, -73.81), ("ny", "flushing"): (40.77, -73.83), ("nc", "rtp"): (35.9, -78.86), ("nc", "research triangle park"): (35.9, -78.86),
           ("tx", "kingwood"): (30.05, -95.19), ("tx", "starbase"): (25.99, -97.19), ("mi", "chesterfield"): (42.67, -82.82), ("ct", "rocky hill"): (41.66, -72.64), ("va", "henrico"): (37.55, -77.46)}


def key(name, state):
    """One form for the ways a town is written: "St. Louis" and "Saint Louis", "Brick" and "Brick Township"."""
    low = " ".join(re.sub(r"[^a-z]+", " ", re.sub(r"['’]", "", name.lower())).split())
    low = re.sub(r"^(?:city|town|township|village|borough) of ", "", low)
    low = re.sub(r"(?<=\w) (?:township|twp|boro|borough|charter township)$", "", low)
    low = re.sub(r"\bsaint\b", "st", re.sub(r"\bfort\b", "ft", re.sub(r"\bmount\b", "mt", low)))
    return ALIKE.get((state, low), low)


def parse(lines):
    """{(state, key): (name, latitude, longitude, people)} from the GeoNames table, the largest place of a name first."""
    found = {}
    for line in lines:
        row = line.split("\t")
        if len(row) < 15 or row[8] != "US" or row[10].lower() not in listings.STATES:
            continue
        state, people = row[10].lower(), int(row[14] or 0)
        at = (state, key(row[1], state))
        if at not in found or people > found[at][3]:
            found[at] = (row[1], round(float(row[4]), 2), round(float(row[5]), 2), people)
    return found


def positions(last=None, source=None, tries=3):
    """The towns, from GeoNames (or a copy of its file), or else from the last build's cities.json."""
    for turn in range(tries):
        try:
            if source:
                data = source.read_bytes()
            else:
                with urllib.request.urlopen(urllib.request.Request(URL, headers={"User-Agent": "job-market-dashboard/1.0"}), timeout=90) as reply:
                    data = reply.read()
            with zipfile.ZipFile(io.BytesIO(data)) as box:
                found = parse(box.read(box.namelist()[0]).decode("utf-8").splitlines())
            if len(found) < 10_000:
                raise ValueError(f"only {len(found)} towns")
            return {**{at: (at[1].title(), *here, 0) for at, here in BY_HAND.items()}, **found}
        except (OSError, ValueError, zipfile.BadZipFile) as error:
            print(f"towns: {error}", flush=True)
            if source:
                break
            time.sleep(5 * turn)
    if last and last.exists():
        print("::warning title=Town positions are from the last build::GeoNames could not be read today")
        return {(state, key(name, state)): (name, lat, lon, SMALL) for name, state, lat, lon, _ in json.loads(last.read_text(encoding="utf-8"))["c"] if lat is not None}
    print("::warning title=No town positions::Searches by city take that town alone")
    return {}
