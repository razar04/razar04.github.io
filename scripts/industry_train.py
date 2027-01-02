"""Makes industry_words.json, the word model industries.py reads employers with. Run by hand, now and then; the daily build does not
need it. It learns from the employers in industries.txt and from names that give the industry away ("Ohio Valley Bank").

    pip install scikit-learn
    python3 scripts/industry_train.py --source columns-text.parquet
"""
import argparse
import collections
import json
import re

import duckdb
import numpy as np
from sklearn.feature_extraction.text import CountVectorizer
from sklearn.linear_model import LogisticRegression
from sklearn.model_selection import KFold

import build_jobs
import industries
import pay_text

NAMES = [(code, re.compile(form, re.I)) for code, form in {
    "health": r"\bhospitals?\b|\bhealth ?care\b|\bhealth (?:system|network|center|services|partners|group|alliance)\b|\bmedical (?:center|group|associates|clinic)\b|\bclinics?\b|\bdental\b|\bpediatrics?\b|\bhospice\b|\bhome ?(?:health|care)\b|\bnursing\b|\borthop\w+|\bphysicians\b|\bsenior living\b|\brehab\w*|\bphysical therapy\b|\bdermatology\b|\bbehavioral health\b|\bassisted living\b|\bcancer (?:center|care)\b|\bregional health\b|\bhealth$",
    "edu": r"\buniversity\b|\bcolleges?\b|\bschools?\b|\bacademy\b|\bI\.?S\.?D\.?$|\binstitute of technology\b|\bchild ?care\b|\bpreschool\b|\bmontessori\b",
    "gov": r"^(?:the )?(?:state|city|county|town|village|commonwealth|borough|municipality|government) of\b|\bcounty(?:,|$| government)|\bdepartment of\b|\bjudicial\b|\bsheriff|\bpublic library\b|\btownship\b",
    "ins": r"\binsurance\b|\bassurance\b",
    "fin": r"\bbank\b|\bbanc\w*|\bcredit union\b|\bFCU\b|\bmortgage\b|\bsecurities\b|\binvestments?\b|\bwealth\b|\basset management\b|\bcapital (?:partners|management|group|markets)\b|\blending\b|\bfinancial (?:services|group|partners)\b",
    "npo": r"\bfoundation\b|\bcharit\w+|\bministries\b|\bgoodwill\b|\bYMCA\b|\bYWCA\b|\bhabitat for humanity\b|\bboys (?:&|and) girls\b|\bunited way\b|\bcommunity action\b|\bhumane society\b",
    "travel": r"\bhotels?\b|\bresorts?\b|\bhospitality\b|\bcasinos?\b|\brestaurants?\b|\bcruise|\bcountry club\b|\bgolf\b|\bgrill\b|\bpizza\b|\bcaf[eé]\b",
    "build": r"\bconstruct\w+|\bcontract(?:ors|ing)\b|\bengineers\b|\bbuilders?\b|\barchitects?\b|\barchitecture\b|\broofing\b|\bcivil\b|\bpaving\b",
    "real": r"\brealty\b|\breal estate\b|\bproperties\b|\bapartments\b|\bproperty management\b|\bresidential\b|\bhomes\b|\bliving communities\b",
    "auto": r"\bautomotive\b|\bauto (?:group|mall|parts)\b|\bchevrolet\b|\bbuick\b|\btoyota\b|\bhonda\b|\bnissan\b|\bsubaru\b|\bhyundai\b|\bkia\b|\bchrysler\b|\bdealership|\btruck cent(?:er|re)",
    "prof": r"\blaw (?:firm|group|office)|\bLLP\b|\battorneys\b|\bCPAs?\b|\baccounting\b|\baccountants\b|\badvisory\b|\btrial lawyers\b",
    "energy": r"\benergy\b|\bsolar\b|\bpetroleum\b|\boil\b|\butilit(?:y|ies)\b|\belectric cooperative\b|\brenewables?\b|\bwater (?:authority|district)\b|\bnuclear\b",
    "bio": r"\bpharma\w*|\btherapeutics\b|\bbio(?:sciences?|tech\w*|logics|pharma\w*|medical)\b|\bmedical devices?\b|\bdiagnostics\b|\bgenomics\b|\blife sciences\b",
    "def": r"\baerospace\b|\bdefen[sc]e\b|\baviation systems\b|\bspace systems\b",
    "trans": r"\blogistics\b|\bfreight\b|\btrucking\b|\bairlines?\b|\btransport(?:ation)?\b|\bshipping\b|\baviation\b|\bairport\b",
    "tech": r"\bsoftware\b|\bcyber\w*|\bsemiconductors?\b|\bcloud\b|\bIT solutions\b|\bdata (?:systems|centers?)\b",
    "media": r"\bmedia\b|\bbroadcast\w*|\bentertainment\b|\badvertising\b|\bmarketing\b|\bstudios?\b|\bpublishing\b|\bproductions\b|\btheat(?:er|re)s?\b|\bmuseum\b",
    "retail": r"\bfoods?\b|\bbrewing\b|\bbaker(?:y|ies)\b|\bstores\b|\bfurniture\b|\bjewel(?:ers|ry)\b|\bgrocer\w*|\bcosmetics\b|\bapparel\b|\bfashion\b|\bbeverages?\b|\bsupermarkets?\b|\bmarkets\b",
    "tel": r"\btelecom\w*|\bwireless\b|\bbroadband\b|\btelephone\b|\bfiber\b",
    "serv": r"\bcleaning\b|\bjanitorial\b|\bpest\b|\blandscap\w+|\bplumbing\b|\bHVAC\b|\bheating\b|\bdisposal\b|\bwaste\b|\brestoration\b|\bsecurity services\b|\bfacility services\b",
    "mfg": r"\bmanufactur\w+|\bsteel\b|\bplastics?\b|\bmachin(?:e|ing|ery)\b|\bpackaging\b|\bchemicals?\b|\bmetals?\b|\bcoatings?\b|\bcontrols\b|\bindustrial\b|\bpolymers?\b",
}.items()]
RIGHT, STRICT = .85, 1.5        # the share that must be right, and the cut-off where too few listed employers tell


def by_name(name):
    """The one industry a name gives away, or []."""
    hit = [code for code, form in NAMES if form.search(name)]
    return hit if len(hit) == 1 else []


def employers(source):
    """{employer: (titles, texts)}: a few office ads of each."""
    rows = duckdb.connect().execute("select company, title, description from read_parquet(?) where country_iso = 'US' and not coalesce(is_stale, false) "
                                    "and posted_at is not null and length(description) > 300", [source])
    out = collections.defaultdict(lambda: ([], []))
    while batch := rows.fetchmany(5000):
        for company, title, text in batch:
            if company and title and build_jobs.office(title):
                titles, texts = out[build_jobs.employer(company)]
                if len(titles) < industries.TITLES:
                    titles.append(title)
                if len(texts) < industries.ADS:
                    texts.append(industries.part(pay_text.plain(text)))
    return {c: ads for c, ads in out.items() if c}


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--source", required=True)
    ads, known = employers(parser.parse_args().source), industries.listed()
    agency = {c for c, (_, texts) in ads.items() if industries.AGENCY_NAME.search(c) or sum(bool(industries.AGENCY_SELF.search(t)) for t in texts) * 2 >= max(1, len(texts))}
    sure = {c: known[industries.core(c)] for c in ads if industries.core(c) in known and "staff" not in known[industries.core(c)]}
    likely = {c: by_name(c) for c in ads if c not in agency and industries.core(c) not in known and by_name(c)}
    who, label = list(sure) + list(likely), {**likely, **sure}
    codes = [c for c in industries.INDUSTRIES if c not in ("ai", "staff")]
    seen = CountVectorizer(analyzer=lambda c: industries.features(c, *ads[c]), binary=True, min_df=25)
    X, Y = seen.fit_transform(who), np.array([[c in label[w] for c in codes] for w in who])
    weight, first = np.array([3. if w in sure else 1. for w in who]), len(sure)

    def learn(rows, j):
        return LogisticRegression(C=.08, l1_ratio=1, class_weight="balanced", max_iter=200, solver="liblinear").fit(X[rows], Y[rows, j], sample_weight=weight[rows])

    tried = np.zeros((first, len(codes)))               # each listed employer scored by a model that did not see it
    for train, test in KFold(4, shuffle=True, random_state=1).split(range(first)):
        rows = np.concatenate([train, np.arange(first, len(who))])
        for j in range(len(codes)):
            tried[test, j] = learn(rows, j).decision_function(X[test])
    least = {}
    for j, code in enumerate(codes):
        order = np.argsort(-tried[:, j])
        right = np.cumsum(Y[order, j]) / np.arange(1, first + 1)
        good = [i for i in range(9, first) if right[i] >= RIGHT]
        least[code] = round(float(tried[order[good[-1]], j]), 2) if good else STRICT
    models = [learn(np.arange(len(who)), j) for j in range(len(codes))]
    words = {}
    for i, word in enumerate(seen.get_feature_names_out()):
        found = [[j, round(float(m.coef_[0][i]), 2)] for j, m in enumerate(models) if abs(m.coef_[0][i]) >= .02]
        if found:
            words[word] = found
    industries.WORDS.write_text(json.dumps({"codes": codes, "base": [round(float(m.intercept_[0]), 2) for m in models], "least": least, "words": words},
                                           ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
    print(f"{len(sure)} listed and {len(likely)} named employers; {len(words)} words; cut-offs {least}")


if __name__ == "__main__":
    main()
