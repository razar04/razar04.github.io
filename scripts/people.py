"""Whether an ad says the job manages people. Only plain statements count: most ads never say, and a title does not tell
(most product managers have nobody reporting to them)."""
import re

UNSTATED, MANAGES, ALONE = 0, 1, 2

STAFF = (r"(?:employees|staff|associates|analysts|engineers|managers|supervisors|developers|direct reports|team members|people|personnel|professionals|"
         r"representatives|technicians|specialists|coordinators|accountants|recruiters|designers|scientists)")
FEW = r"(?:[\w&/’'-]+,? (?:and )?){0,%d}?"
LEAD = r"(?:manag|lead|supervis|oversee|direct|coach|mentor|guid|build|grow|develop)(?:e|s|es|ing)?"
# a team that is not the job's own staff
NOT_STAFF = r"(?!(?:[\w/-]+,? (?:and )?){0,4}?(?:cross|project|deal|client|customer|virtual|matrix|account|multi|inter|pursuit|agile|scrum|vendor|agency|partner|external|contract|volunteer)[\w-]* (?:[\w-]+ ){0,2}team\b)"

NO = re.compile(
    r"\bnot (?:anticipated|expected) to have (?:any )?direct reports|\bindividual[- ]contributor (?:role|position|job|opportunity|capacity)\b"
    r"|\b(?:is|as) an? (?:\w+[ -]){0,3}individual contributor\b|\(individual contributor\)"
    r"|\b(?:no|without|zero) (?:current )?(?:direct reports|direct supervisory|supervisory (?:responsibilit|dut)|people[- ]management|personnel management)"
    r"|\b(?:does|will|do) not (?:directly )?(?:supervise|manage (?:people|others|staff|employees|direct reports)|have (?:any )?(?:direct reports|(?:direct )?supervisory))"
    r"|\bnon[- ]supervisory (?:role|position)"
    r"|\b(?:supervisory responsibilit(?:y|ies)|supervisory duties|direct reports|people management)\W{0,6}(?:none|no|n/a|0(?! ?[-–+]| to))\b")
YES = re.compile(
    r"\b(?:your|their|has|have|manag(?:e|es|ing)|coach|develop|lead|leading|supervise|includ(?:es|ing)|of|to|\d+|two|three|four|five|several|multiple) (?:\d+ ?(?:[-–+]|to) ?\d* )?direct reports?\b"
    rf"|\b{LEAD} (?:and \w+ |, \w+,? and \w+ )?(?:an?|the|our|your) {NOT_STAFF}{FEW % 5}team of (?!cross|contract)"
    rf"|\b(?:manag|lead|supervis|oversee)(?:e|s|es|ing)?(?:,? and \w+|,(?: \w+,){{0,3}} and \w+)? an? {NOT_STAFF}{FEW % 4}team\b(?! (?:environment|setting|member|meeting|effort|sport|player|project|in an?\b|in [\w-]+ assess|to (?:deliver|complete|ensure|maintain)))"
    rf"|\b(?:lead|manage|supervise|oversee|hire|recruit|build)(?:s|ing)?,(?: \w+,){{0,4}} (?:and |& )\w+ (?:an? |the |our |your )?{NOT_STAFF}{FEW % 4}(?:team\b(?! (?:environment|setting|meeting))|team members|{STAFF}\b)"
    rf"|\b(?:hir(?:e|es|ing)|recruit(?:s|ing)?),? (?:and |onboard(?:ing)?,? |train(?:ing)?,? |develop(?:ing)?,? |coach(?:ing)?,? |manag(?:e|ing),? |mentor(?:ing)?,? |retain(?:ing)?,? |lead(?:ing)?,? |motivat(?:e|ing),? |supervis(?:e|ing),? |evaluat(?:e|ing),? ){{1,6}}(?:an? |the |our |your )?{FEW % 3}(?:team|staff|employees|direct reports|engineers|analysts|managers)\b"
    rf"|\b(?:directly )?supervis(?:e|es|ing) {FEW % 4}{STAFF}\b"
    r"|\b(?:conduct|complete|deliver|perform|prepare|write)(?:s|ing)? (?:(?:annual|regular|employee|staff|periodic|timely|formal|team) (?:and )?){0,3}(?:performance (?:reviews|evaluations|appraisals)|employee evaluations)"
    r"|\bsupervisory responsibilit(?:y|ies)\W{1,6}(?:yes\b|this (?:job|position|role) (?:has(?! no)|supervises|directly|manages)|(?:directly )?(?:manages|supervises|oversees))"
    r"|\bpeople[- ]management responsibilit(?:y|ies)|\bthis (?:is a|role is a) (?:\w+ )?people[- ](?:leader|leadership|manager|management)")

# what is asked of the applicant's past, or said of the employer, or only possible, is not a statement about this job
ASIDE = re.compile(r"\b(?:experience|years?|yrs|background|ability|able|proven|track record|preferred|may|might|could|assists?|assisting|support(?:s|ing)?|partner(?:s|ing)? with|help(?:s|ing)?|future|eventually|over time|step toward|shot at|chance to|ready to|"
                   r"participat\w+|reports? to|who|skills?|capab\w+|not)\b[^.;•*\n]{0,70}$")
EMPLOYER = re.compile(r"\b(?:we|we['’]re|our|company|organi[sz]ation|commonwealth|clients?|customers?|committed|values?|seeks?|enables?|proposition|employer)\b[^.;•*\n]{0,70}$")
EITHER = re.compile(r"\bor (?:as )?an? (?:\w+ ){0,3}(?:individual contributor|with no direct)|\bwith or without|\bas well as an? (?:\w+ )?individual|\bboth\b|\bmanagers? (?:and|or) individual|\bleadership and individual|\bor (?:an? )?(?:\w+ )?(?:people|team) (?:leader|manager)|\band individual contributor (?:roles|positions)")
APPLICABLE = re.compile(r"^[^.;•*\n]{0,40}(?:if|as|when|where) (?:applicable|assigned|needed|required)")
NEEDED = ("direct report", "individual contributor", "individual-contributor", "supervis", "people management", "people-management", "personnel management")
SLOGAN = re.compile(r"\bjoin\b|\bmake an?\b")
EQUAL = re.compile(r"without regard|equal (?:employment )?opportunity employer|personnel actions")
WE = re.compile(r"\b(?:we are|we['’]re|we have|we)(?: \w+){0,2} $")          # "we are building a team of ...": the employer, not the job
HIRING = re.compile(r"^(?:hir|recruit|build)")


def read(text):
    """MANAGES, ALONE (the ad says nobody reports to the job) or UNSTATED, from an ad's plain text."""
    return find(text)[0]


def find(text):
    """The answer, and the words it rests on."""
    text = text.lower()                  # quicker than patterns that ignore case: 380,000 ads are read a day
    for m in NO.finditer(text) if any(word in text for word in NEEDED) else ():
        if not EITHER.search(text[max(0, m.start() - 60):m.end() + 40]) and not re.search(r"\b(?:experience|years|proven)\b[^.;\n]{0,50}$", text[max(0, m.start() - 60):m.start()]):
            return ALONE, m
    for m in YES.finditer(text):
        before = text[max(0, m.start() - 110):m.start()]
        if not ASIDE.search(before) and not APPLICABLE.search(text[m.end():m.end() + 60]) and not (HIRING.match(m.group()) and EMPLOYER.search(before)) and not WE.search(before):
            if not SLOGAN.search(m.group()) and not EQUAL.search(text[max(0, m.start() - 150):m.end() + 120]):
                return MANAGES, m
    return UNSTATED, None
