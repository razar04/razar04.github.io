"""Jobs on a shop floor, in a restaurant or behind a counter whose titles look like office ones ("Customer Service
Representative" at a petrol station, "General Manager" of one pizza shop). Used by build_jobs.py, on top of its own word lists.

Only what is plainly front-line is left out. A title that could be either stays in, so a corporate job at a large shop
chain ("Senior Manager, Security Operations", "Instructional Designer") is never lost to this list."""
import collections, re

# front-line work whoever the employer is
ALWAYS = re.compile(
    r"\b(?:delivery? expert|dietitian|dietician|para[- ]?educator|instructional assistant|(?:teacher'?s?|classroom) assistant|lifeguard|dog trainer|personal trainer|animal care"
    r"|(?:dairy|floral|front end|courtesy|cheese\w*|jewelry|seafood|grille|e-?commerce|drug|gm|center store|frozen)\b.{0,12}\bclerk)\b", re.I)
# the same, unless the title also names office work ("OTA Platform Engineer", "Sustainable Fuel Lead Analyst")
FRONT = re.compile(
    r"\b(?:delivery (?:expert|specialist|assistant|helper|person|professional)s?|parts (?:specialist|sales manager|counter\w*|pro)s?|wireless sales pro|sleep expert"
    r"|(?:beauty|fragrance|makeup|cosmetics?) (?:advisor|consultant|counter|sales|specialist|manager)s?|counter manager|fuel (?:center|clerk|lead)"
    r"|groom(?:er|ing)|fitness (?:trainer|instructor)|group exercise|stylist|alterations?|optician|optical (?:assistant|manager|supervisor)"
    r"|authorized retailer|mobile expert|car wash|(?:truck|vehicle) service (?:advisor|specialist)|tire (?:specialist|sales)|photo specialist"
    r"|(?:occupational|physical|speech)[ -](?:language )?therapy assistant|cota|pta|ota|personal care (?:assistant|specialist)|(?:resident|patient|home|direct|senior) care (?:assistant|specialist|expert)"
    r"|resident assistant|activit(?:y|ies) assistant|dietary|maintenance assistant|product demonstrator|sales floor|cafe|caf\u00e9|pizza|sandwich|salon)\b", re.I)

# Shops, restaurants, gyms and the like, where "General Manager", "Team Lead" or "Customer Service Representative" is a
# person in one branch. Names that are also ordinary words are matched whole.
CHAINS = re.compile(
    r"^(?:domino s|flynn |circle k|autozone|o reilly auto|advance auto|napa auto|victra|premium retail|russell cellular|mobilelink|panera|walgreens|lowe s|the home depot|home depot"
    r"|walmart|sam s club|the kroger|kroger|hy vee(?! midwest)|raley s|floor & decor|five below|tjx|t j maxx|marshalls|petco|petsmart|macy s|nordstrom|saks|bloomingdale|neiman marcus|h&m|lush|warby parker"
    r"|mattress firm|sleep outfitters|sleep number|david s bridal|sherwin williams|cricket wireless|planet fitness|crunch fitness|e s fitness|eos fitness|five guys|freddy s|jsc management"
    r"|mendocino farms|sally beauty|michaels stores|michaels companies|american eagle|rack room|bass pro|cabela|mister car wash|go car wash|farmers home furniture|hollywood feed|ulta|sephora|starbucks|chipotle|mcdonald s"
    r"|burger king|wendy s|taco bell|pizza hut|papa john|little caesars|kfc|popeyes|arby|dunkin|jersey mike|jimmy john|buffalo wild|texas roadhouse|olive garden|chili s|applebee|ihop|denny s|cracker barrel"
    r"|chick fil a|raising cane|wingstop|shake shack|wawa|sheetz|u haul|public storage|extra space storage|cubesmart|7 eleven|quiktrip|racetrac|speedway llc|casey s|dollar general|dollar tree|family dollar|big lots|burlington stores|ross stores|ross dress"
    r"|kohl s|jcpenney|dillard|old navy|best buy|gamestop|academy sports|dick s sporting|tractor supply|harbor freight|ace hardware|menards|bj s wholesale|aldi|publix(?! employees)|h e b|safeway|albertsons"
    r"|whole foods|trader joe|sprouts|wegmans|food lion|stop & shop|giant eagle|giant food|travelcenters|love s travel|pilot flying|pilot company|valvoline|jiffy lube|firestone complete|knitwell|bath & body"
    r"|victoria s secret|foot locker|zumiez|hot topic|hobby lobby|joann|world market|crate & barrel|williams sonoma|west elm|pottery barn|ikea|vip auto|vip tires|discount tire|mavis|les schwab"
    r"|sonic drive|culver s|whataburger|in n out|krispy|insomnia cookies|crumbl|smoothie king|tropical smoothie|first watch|waffle house|golden corral|red lobster|outback|bloomin|darden|brinker international)"
    r"|^(?:target|gap|costco|costco wholesale|subway|sonic|rei|staples|tillys|lululemon|aritzia|zara|uniqlo|primark|meijer|winco foods|giant|ross|burlington|pilot|love s|michaels)$")
# titles that, at one of those, are somebody in a branch or a warehouse
BRANCH = re.compile(
    r"\b(?:general manager|store|clerk|cashier|crew|shift|key ?(?:holder|carrier)|department|dept|counter|front end|backroom|back room|stock ?room|apprentice|butcher|barista|trainer|team trainer"
    r"|(?:sales|selling|style|service|asst|member|member services?|membership|client|guest|customer|customer service|customer experience|specialty|team|shop|club|gym|retail|branch|field|area|floor|market|district team|floral|fuel|bakery"
    r"|deli|dairy|meat|produce|seafood|grocery|liquor|apparel|shoe|merchandise|engagement|inventory|receiving|shipping|warehouse|fulfillment|catering|optical|beauty|operations|presentation|maintenance|parts|commercial|facility"
    r"|asset protection|loss prevention|in store|home shopping|starbucks|playcare|clinic|hospital|customer support|function|sanitation|qsr|overnight|closing|evening|framing|vision center|drive up (?:and|&) go|display|support|visual|firearms|fishing|hunting|marine|boat|pricing|recpricing|inbound|outbound)"
    r" (?:advisor|adviser|associate|assoc|consultant|lead|leader|supervisor|specialist|manager|rep|representative|expert|coordinator|agent|officer|assistant|asst|team lead|team leader|operations leader|ambassador|advocate|outfitter|mgr|pro|openings?)s?"
    r"|commission sales|specialty sales|inside sales|front desk|csr|gun (?:vault|library)|seamstress|asset protection - \w+|vetco|service center|physical inventory|hourly|now hiring|gift registry|core trainer|big ticket|frnt end|lead assoc)\b"
    r"|^(?:manager|supervisor|advisor|sales|trainer|coordinator|lead|specialist)(?= *$| *[(#-]? *\d| *\(?(?:full|part)\b|.*, ?[A-Z]{2}\b)", re.I)
OFFICE_WORK = re.compile(
    r"\b(?:analyst|analytics|engineer|engineering|developer|scientist|architect|director|vp|vice president|president|counsel|attorney|paralegal|legal|accountant|accounting|accounts (?:payable|receivable)|controller"
    r"|finance|financial|fp&a|treasury|marketing|marketer|media|brand|buyer|buying|planner|planning|allocation|allocator|designer|user experience|ux|ui|graphic|copywriter|writer|editor|creative|video"
    r"|product (?:manager|management|owner|design\w*|development|support)|program|project|portfolio|pmo|partner|partnerships?|enterprise|global|national|international|franchise|licens(?:e|ing)"
    r"|hr|human resources|recruit\w*|talent|employee relations|labor relations|people|leadership development|data|software|systems?|cyber\w*|security operations|offensive security|information|it|technology|technical program|workday|sap|epic"
    r"|corporate|corp|headquarters|support center|procurement|sourcing|supply chain|logistics|transportation admin|strateg\w*|communications|public relations|compliance|regulatory|tax|audit\w*|payroll|benefits?|claims?|appeals?|underwriter|actuar\w*"
    r"|real estate|construction|property management|regional|district|territory|divisional|category|insights|risk|privacy|fraud|investigat\w*|executive assistant|exec assistant|administrative|office"
    r"|social media|content|e-?commerce manager|business|account (?:manager|executive)|learning|training manager|instructional|safety manager|ehs|intern|internship|merchandising|merchandiser|outside sales|field sales|sales operations|sales enablement|remote|qa|computer|realty"
    r"|(?:senior|sr\.?|group|executive) (?:manager|mgr))\b", re.I)
# an insurer as well as a pharmacy chain, so only its stores' own titles
PHARMACY = re.compile(r"^(?:operations (?:manager|supervisor)(?:\W*(?:ca|rx))?$|beauty sales|inventory specialist|asset protection coord)", re.I)
PLAIN = re.compile(r"[^a-z0-9&]+")
MANY = 8          # places

# the person who runs one shop, gym, restaurant or station, by the words of the employer's name or the title
EATERY = re.compile(r"\b(?:pizza|grill|burgers?|chicken|tacos?|mexican|restaurants?|qsr|kfc|bojangles|popeyes|cheesesteaks?|diner|donuts?|bakery|bagels?|coffee|cafe|pollo|wings?|bbq|steakhouse|sandwich\w*|subs|ice cream|yogurt"
                    r"|petroleum|convenience|auto spa|car wash|theatres?|cinemas?|bowling|trampoline|fitness|gyms?|optical|vision|retail services|dental care|massage|waxing|tanning|salons?|nails)\b", re.I)
RUNS_ONE = re.compile(r"^(?:general manager|store leader|team (?:lead|leader|manager)|manager|supervisor|shop manager|club manager|shift (?:lead|manager))\s*(?:$|[\d(#\-\u2013\u2014,|])", re.I)


RUNS_A_SHOP = re.compile(r"\boperating partner\b", re.I)
# a branch's number and street, whose words say nothing about the work: "(03897) - 8957 International Dr"
STREET = re.compile(r"(?<=[a-z])\W*\(?#?(?!20[23]\d\b)\d{3,}\b.*$", re.I)


def office_work(title):
    return bool(OFFICE_WORK.search(STREET.sub("", title)))


def chain(company):
    return bool(CHAINS.search(PLAIN.sub(" ", company.lower()).strip()))


def floor(title, company):
    """Is this a shop-floor, restaurant or other front-line job?"""
    if ALWAYS.search(title):
        return True
    if company.startswith("CVS") and PHARMACY.search(title):
        return True
    shop = chain(company)
    if shop and RUNS_A_SHOP.search(title):
        return True
    return bool(FRONT.search(title) or shop and BRANCH.search(title)) and not office_work(title)


def branches(ads, norm):
    """The ads without two more kinds that only the whole list shows: at a shop chain, one title posted for many places;
    and, elsewhere, whoever runs one restaurant, gym or petrol station, where the employer has many."""
    spots = collections.defaultdict(set)
    kind = lambda ad: (ad.company, norm(ad.title)) if chain(ad.company) else (ad.company, "") if RUNS_ONE.match(ad.title) and (EATERY.search(ad.company) or EATERY.search(ad.title)) else None
    for ad in ads:
        if kind(ad) and not office_work(ad.title):
            spots[kind(ad)].add(ad.place)
    return [ad for ad in ads if office_work(ad.title) or len(spots.get(kind(ad), ())) < MANY]
