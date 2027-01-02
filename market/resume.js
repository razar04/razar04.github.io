/* Reads a resume on the device it is opened on: the file's text, then the titles, skills, years and place in it, and how well
   a job fits them. Nothing here sends anything anywhere. Loaded only by the resume page and by lists ordered by fit. */
window.createResume = options => {
'use strict';
const { S, roles, meta, fit, suggest = [] } = options;
const SKILLS = meta.skills || [], STATES = meta.names || {};

/* ---------- skills ---------- */
/* Names that are also ordinary words or letters count only as one item of a list ("SQL, R, Excel") or in the phrases below. */
const ITEM_ONLY = new Set(['r', 'go', 'excel', 'spark', 'swift', 'rust', 'ruby', 'lean', 'tax', 'amplitude', 'sap', 'adp', 'git', 'braze', 'logistics', 'statistics', 'spring', 'react', 'angular', 'vue',
  'ansible', 'scala', 'word', 'coupa', 'workday', 'bloomberg', 'audit', 'procurement', 'cpa']);
/* other ways a resume says it. Case matters unless the pattern is marked i. */
const ALSO = {
  excel: [/\b(?:Microsoft|MS|Advanced) Excel\b/, /\bExcel (?:models?|modeling|dashboards?|macros|pivot|VBA|reports?|spreadsheets?)/, /\b(?:pivot tables?|vlookups?|xlookups?)\b/i, /\b(?:in|with|using|via) Excel\b/],
  'power-bi': [/\bpower ?bi\b/i], 'business-intelligence': [/\bbusiness intelligence\b/i, /\bBI (?:tools?|dashboards?|reports?|reporting|analyst|developer|engineer|team|solutions?)\b/],
  'data-visualization': [/\bdata visuali[sz]ations?\b/i, /\b(?:built|build|building|created|creating|designed|designing|developed|developing|maintained) (?:[\w-]+,? ){0,4}dashboards?\b/i],
  etl: [/\b(?:ETL|ELT)\b/, /\bdata pipelines?\b/i], 'data-modeling': [/\bdata model(?:s|ing|ling)?\b/i, /\bdimensional model/i], 'data-warehousing': [/\bdata warehous/i],
  statistics: [/\bstatistical (?:analysis|analyses|model\w*|methods?|techniques)\b/i, /\b(?:regression|hypothesis testing)\b/i], 'machine-learning': [/\bmachine[- ]learning\b/i, /\bscikit|\bTensorFlow\b|\bPyTorch\b/i],
  'gen-ai': [/\bgenerative ai\b/i, /\bgen[- ]?ai\b/i, /\bLLMs?\b/, /\blarge language models?\b/i, /\bprompt engineering\b/i, /\bRAG\b/], 'ab-testing': [/\ba\/b[- ]?test/i, /\bsplit[- ]test/i],
  forecasting: [/\bforecast(?:s|ing|ed)?\b/i], 'google-analytics': [/\bgoogle analytics\b/i, /\bGA4\b/], tax: [/\btax (?:returns?|preparation|compliance|accounting|planning|provision|reporting|filings?)\b/i],
  'rest-apis': [/\bREST(?:ful)?\b(?: APIs?)?/], 'cicd': [/\bCI ?\/ ?CD\b/i], git: [/\bGit\b(?!ter)/, /\bGitHub\b|\bGitLab\b/], shell: [/\bPowerShell\b/i, /\bbash\b/i, /\bshell script/i], react: [/\bReact(?:\.?js| Native)\b/i],
  nodejs: [/\bNode\.?js\b/i], dotnet: [/\.NET\b/], go: [/\bGolang\b/i], aws: [/\bAWS\b/, /\bamazon web services\b/i], gcp: [/\bGCP\b/, /\bgoogle cloud\b/i], azure: [/\b(?:Microsoft )?Azure\b/],
  agile: [/\bagile\b/i, /\bscrum\b/i, /\bkanban\b/i], roadmapping: [/\broadmaps?\b/i], 'user-research': [/\buser (?:research|interviews?)\b/i, /\busability test/i], 'wireframing': [/\bwireframes?|\bprototyp/i],
  'fpa': [/\bFP ?& ?A\b/, /\bfinancial planning\b/i], 'financial-modeling': [/\bfinancial model/i], budgeting: [/\bbudget(?:s|ing|ary)?\b/i], 'month-end-close': [/\bmonth[- ]end\b/i, /\bclose process\b/i],
  'sox': [/\bSOX\b/, /\bsarbanes/i], audit: [/\b(?:internal|external|financial) audit/i, /\baudit(?:s|ed|ing)\b/i], 'supply-chain': [/\bsupply chain\b/i], procurement: [/\bprocurement\b/i], inventory: [/\binventory\b/i],
  logistics: [/\blogistics (?:management|coordination|operations)\b/i], lean: [/\blean (?:six sigma|manufacturing|principles|methodolog)/i], 'six-sigma': [/\bsix sigma\b/i], erp: [/\bERP\b/],
  'process-improvement': [/\bprocess (?:improvements?|optimi[sz]ation|re-?engineering|automation)\b/i, /\bstreamlin(?:ed|ing) (?:[\w-]+ ){0,3}(?:process|workflow|operation)/i, /\bcontinuous improvement\b/i],
  'vendor-management': [/\bvendor (?:management|relationships?|negotiat)/i, /\bmanag(?:ed|ing) (?:[\w-]+ ){0,3}vendors\b/i], 'contract-management': [/\bcontract (?:management|negotiat|administration)/i],
  qa: [/\bquality (?:assurance|control)\b/i, /\bQA\b/], 'change-management': [/\bchange management\b/i], 'project-management': [/\bproject manage(?:ment|r)\b/i, /\b(?:managed|led|leading|managing) (?:[\w-]+ ){0,4}projects?\b/i],
  pmp: [/\bPMP\b/], 'paid-search': [/\b(?:SEM|PPC)\b/, /\bgoogle ads\b/i, /\bpaid search\b/i], 'paid-social': [/\bpaid social\b/i, /\b(?:facebook|meta) ads\b/i], 'email-marketing': [/\bemail (?:marketing|campaigns?)\b/i],
  'content-marketing': [/\bcontent (?:marketing|strategy|creation|calendar)\b/i], 'social-media-marketing': [/\bsocial media\b/i], copywriting: [/\bcopywrit/i], adobe: [/\b(?:Photoshop|InDesign|Illustrator|Adobe Creative)\b/],
  crm: [/\bCRM\b/], 'pipeline-management': [/\b(?:sales )?pipeline (?:management|analytics|reporting|reviews?|generation|hygiene)\b/i], hris: [/\bHRIS\b/], payroll: [/\bpayroll\b/i],
  'benefits-admin': [/\bbenefits (?:administration|enrollment|programs?)\b/i], 'employee-relations': [/\bemployee relations\b/i], recruiting: [/\bfull[- ]cycle recruit/i, /\brecruit(?:ed|ing|ment)\b/i], 'employment-law': [/\bemployment law\b/i, /\bFMLA\b/],
  powerpoint: [/\bPowerPoint\b/i], 'power-automate': [/\bPower (?:Automate|Apps|Platform)\b/i], 'google-workspace': [/\bGoogle (?:Workspace|Sheets|Docs|Suite)\b/i, /\bG Suite\b/], sap: [/\bSAP (?:ERP|HANA|S\/4|ECC|FICO|BW|MM|SD)\b/],
  siem: [/\bSIEM\b/, /\bincident response\b/i], iam: [/\bIAM\b/, /\bidentity (?:and|&) access\b/i], 'test-automation': [/\btest automation\b/i, /\bSelenium\b|\bCypress\b/, /\bautomated test/i], meddic: [/\bMEDD(?:P)?ICC?\b/],
  'demand-planning': [/\bdemand plan/i], 'revenue-recognition': [/\brevenue recognition\b/i, /\bASC 606\b/], adaptive: [/\b(?:Workday )?Adaptive (?:Planning|Insights)\b/],
  workday: [/\bWorkday (?:HCM|HRIS|Financials|Recruiting)\b/], r: [/\bRStudio\b|\bR (?:programming|Shiny)\b/], oracle: [/\bOracle\b/], 'accounts-payable': [/\baccounts payable\b/i, /\bAP\/AR\b/], 'accounts-receivable': [/\baccounts receivable\b/i, /\bAP\/AR\b/],
};
const escaped = text => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const EDGE = '(?:^|[,;|/•·▪●:()\\n\\t&]|\\band\\b|\\s-)\\s*', END = '(?=\\s*(?:$|[,;|/•·▪●()\\n\\t&]|\\.(?:\\s|$)|and\\b))';
const item = name => new RegExp(`${EDGE}(?:Advanced |Microsoft |MS |Apache )?${escaped(name)}${END}`, 'm');
/* short forms that mean something else too often in a resume ("benefits", "AI", "node") */
const TOO_LOOSE = new Set(['ai', 'benefits', 'node', 'spreadsheets', 'illustrator', 'spring', 'ml', 'bi', 'js', 'ts', 'sem', 'qa', 'rest api', 'experimentation', 'customer relationship', 'enterprise resource', 'bash', 'devops pipelines']);
const READERS = SKILLS.map(s => {
  const base = s.name.replace(/\s*\(.*\)$/, ''), strict = ITEM_ONLY.has(s.id) || ITEM_ONLY.has(base.toLowerCase()) || base.length < 3, own = ALSO[s.id] || [];
  const names = [base, ...s.also].filter(name => !TOO_LOOSE.has(name.toLowerCase()));
  return [...own, ...names.map(name => (strict ? item(name === base ? base : name) : new RegExp(`(?<![\\w&.+#-])${escaped(name).replace(/ /g, '[ -]')}(?![\\w&+#])`, 'i')))];
});
const skillsIn = text => READERS.flatMap((tests, n) => (tests.some(test => test.test(text)) ? [n] : []));

/* ---------- the parts of a resume ---------- */
const BULLET = /^\s*(?:[•▪●◦‣∙·*–—-]|o\s)\s*/;
const SECTIONS = [
  ['school', /^(?:education|academic|degrees?\b|university education)/i],
  ['skills', /^(?:(?:technical|core|key|professional|relevant|computer|additional|hard|soft)?\s*(?:skills?|competenc\w+|proficienc\w+|technolog\w+|tools|expertise|strengths)\b)/i],
  ['other', /^(?:certificat|licens|projects?\b|personal projects|awards?|honors|publications?|volunteer|community|interests|hobbies|languages?\b|references|affiliations|activities|training|courses|coursework)/i],
  ['about', /^(?:(?:professional|executive|career)?\s*(?:summary|profile|objective|overview|highlights)\b|about\b)/i],
  ['work', /^(?:internships?\b|(?:(?:professional|work|relevant|career|employment|selected|other|additional|industry|prior|previous|military|business|recent|leadership)\s+(?:(?:&|and)\s+)?)*(?:experience|history|employment|positions?)\b)/i],
];
function headingOf(line) {
  const text = line.replace(/[^\p{L}& ]+/gu, ' ').trim();
  if (!text || text.length > 44 || text.split(' ').length > 6 || /[.,]$/.test(line.trim()) || BULLET.test(line)) return '';
  const spaced = /^(?:\p{L} ){4,}\p{L}$/u.test(text) ? text.replace(/ /g, '') : text;        // "E D U C A T I O N"
  const hit = SECTIONS.find(([, form]) => form.test(spaced));
  /* a heading stands out: in capitals, or with a capital on each word and little else on the line */
  return hit && /^\p{Lu}/u.test(spaced) ? hit[0] : '';
}
const MONTHS = 'jan feb mar apr may jun jul aug sep oct nov dec'.split(' ');
const MONTH = '(?:jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|june?|july?|aug(?:ust)?|sept?(?:ember)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)\\.?';
const DATE = `(?:${MONTH},?\\s*(?:'|’)?\\d{2,4}|\\d{1,2}\\s?/\\s?\\d{2,4}|(?:spring|summer|fall|autumn|winter)\\s+\\d{4}|(?:19|20)\\d{2})`;
const RANGE = new RegExp(`\\(?\\b(${DATE})\\s*(?:-|–|—|−|\\bto\\b|\\buntil\\b|\\bthrough\\b)+\\s*(${DATE}|present|current(?:ly)?|now|today|ongoing)\\)?`, 'i');
/* a date as a count of months; end: the last month a bare year can mean */
function monthOf(text, today, end = false) {
  const t = text.toLowerCase().trim(), now = today.getFullYear() * 12 + today.getMonth();
  if (/present|current|now|today|ongoing/.test(t)) return now;
  const digits = t.match(/\d+/g) || [], last = digits[digits.length - 1], year = last.length === 4 ? Number(last) : Number(last) + (Number(last) > 50 ? 1900 : 2000);
  const named = MONTHS.findIndex(m => t.startsWith(m)), season = { spring: 2, summer: 5, fall: 8, autumn: 8, winter: 11 }[t.split(/\s/)[0]];
  const month = named >= 0 ? named : season !== undefined ? season : digits.length > 1 ? Math.min(11, Math.max(0, Number(digits[0]) - 1)) : end ? 11 : 0;
  return Math.min(year * 12 + month, now);
}

/* ---------- job titles ---------- */
const TITLE_WORD = /\b(?:manager|analyst|engineer|associate|specialist|coordinator|director|assistant|representative|rep|developer|designer|consultant|administrator|accountant|officer|supervisor|lead|leader|architect|scientist|technician|nurse|clerk|planner|buyer|recruiter|bookkeeper|controller|president|vp|head|advisor|adviser|agent|editor|writer|producer|strategist|paralegal|attorney|counsel|auditor|underwriter|trader|teacher|researcher|intern|partner|executive|banker|broker|estimator|inspector|generalist|programmer|tester|owner|founder|scrum master|chief of staff|liaison|sdr|bdr|trainer|instructor|principal|dispatcher|processor|examiner|adjuster|investigator|therapist|pharmacist|receptionist|cashier|teller|fellow|cfo|ceo|coo|cto|cmo|dba|merchandiser|copywriter|journalist|marketer|operator|superintendent|foreman|emt|paramedic)s?\b/i;
const FIRM = /\b(?:inc|llc|ltd|corp|corporation|company|university|college|school|institute|hospital|bank|group|partners|associates,|technologies|solutions|services|consulting|agency|department of)\b\.?$/i;
const NOT_TITLE = /^(?:responsib|reported|reporting|managed|led|worked|built|created|developed|designed|gpa|bachelor|master|b\.?[as]\.?\b|m\.?[as]\.?\b|minor|major|phone|email|promoted|key |selected|page )|@|https?:|www\.|\d{3}[-.)\s]\d{3}/i;
const tidy = text => text.replace(BULLET, '').replace(/\((?:[^)]*(?:contract|remote|hybrid|part[- ]time|full[- ]time|temporary|internship|promoted|acquired|formerly|on-?site)[^)]*)\)/gi, ' ').replace(/^[\s,|–—-]+|[\s,|–—:;-]+$/g, '').replace(/\s+/g, ' ').trim();
const exactRole = text => { const [hit] = roles.find(text).filter(x => x.exact); return hit ? hit.role : null; };
function isTitle(text) {
  const n = text.split(/\s+/).length;
  if (!text || text.length > 70 || n > 9 || NOT_TITLE.test(text) || /[.!?]$/.test(text) || !/^[\p{Lu}\d]/u.test(text)) return 0;
  const role = exactRole(text), word = TITLE_WORD.test(text);
  if (!role && !word) return 0;
  return (role ? 2 : 0) + (word ? 2 : 0) - (FIRM.test(text) ? 2 : 0) - (n > 6 ? 1 : 0);
}
const WORK_OF = /^(?:product|sales|marketing|finance|financial|operations|engineering|hr|human|people|talent|it|information|data|analytics|strategy|business|customer|client|legal|compliance|risk|supply|procurement|logistics|communications|public|corporate|digital|growth|revenue|gtm|brand|design|technology|software|security|infrastructure|research|development|accounting|tax|audit|treasury|planning|fp|quality|global|north|americas|emea|strategic|commercial|enterprise|partnerships|program|project|content|creative|learning|training|investor|real|clinical|medical|health|regulatory|technical)\b/i;
const onlyTitle = text => { const [first, ...rest] = text.split(/,\s+/); return rest.length && isTitle(first) >= isTitle(text) && !(rest.length === 1 && WORK_OF.test(rest[0])) ? first : text; };
/* the title in a line, where a line can also hold the employer, the place and the dates */
function titleIn(line) {
  const parts = line.replace(RANGE, ' | ').split(/\s*(?:\||\t|•|·|–|—|\s-\s|\s{3,}|\bat\b(?= \p{Lu}))\s*/u).flatMap(p => [p, ...p.split(/,\s+(?!\s*(?:Jr|Sr|II|III)\b)/)]).map(tidy);
  let best = null;
  for (const text of parts) { const points = isTitle(text); if (points > 0 && (!best || points > best.points)) best = { text, points }; }
  return best && { ...best, text: onlyTitle(best.text) };
}

/* What a resume says. text: its words, a line each. */
function parse(text, today = new Date()) {
  const lines = String(text).replace(/\r/g, '').replace(/[\u00a0\u2002-\u200a]/g, ' ').replace(/[\u200b\u00ad]/g, '').split('\n').map(l => l.replace(/\s+$/, '')).filter(l => l.trim());
  let at = 'top';
  const marked = lines.map(line => { const next = headingOf(line); if (next) at = next; return { line, at, heading: !!next }; });
  const hasWork = marked.some(x => x.heading && x.at === 'work'), jobs = [];
  marked.forEach(({ line, at: part, heading }, i) => {
    const dates = RANGE.exec(line);
    if (!dates || heading || part === 'school' || part === 'skills' || (hasWork ? part !== 'work' : part === 'other')) return;
    const from = monthOf(dates[1], today), to = Math.max(from, monthOf(dates[2], today, true));
    if (to - from > 50 * 12) return;
    /* the title is on the line with the dates, or within two lines of it and nearer to these dates than to others */
    let title = titleIn(line);
    for (const step of [-1, 1, -2, 2]) {
      if (title && title.points >= 2) break;
      const near = marked[i + step], between = marked[i + Math.sign(step)];
      if (!near || near.heading || BULLET.test(near.line) || RANGE.test(near.line) || (Math.abs(step) === 2 && (RANGE.test(between.line) || BULLET.test(between.line) || between.heading))) continue;
      const other = titleIn(near.line);
      if (other && (!title || other.points > title.points)) title = other;
    }
    jobs.push({ title: title ? title.text : '', from, to, part });
  });
  /* the line under the name often says what someone is, or wants to be */
  const head = marked.filter(x => x.at === 'top' || x.at === 'about').slice(0, 6).map(x => titleIn(x.line)).find(t => t && exactRole(t.text));
  let held = jobs.filter(j => j.title).sort((a, b) => b.to - a.to || b.from - a.from).map(j => j.title);
  if (!held.length) held = marked.filter(x => !x.heading && x.at !== 'school' && x.at !== 'skills' && !BULLET.test(x.line) && x.line.length < 90).map(x => titleIn(x.line)).filter(t => t && t.points >= 2).map(t => t.text);
  const INTERN = /\bintern(?:ship)?\b/i;
  if (held.some(t => !INTERN.test(t))) held = held.filter(t => !INTERN.test(t)); else held = held.map(t => t.replace(INTERN, '').replace(/\s+/g, ' ').trim());
  const work = jobs.filter(j => !/\bintern(?:ship)?\b/i.test(j.title));
  /* months worked, counting two jobs at once as one */
  let months = 0, end = -1;
  for (const j of work.sort((a, b) => a.from - b.from)) { const from = Math.max(j.from, end + 1); if (j.to >= from) { months += j.to - from + 1; end = j.to; } }
  const said = /\b(\d{1,2})\+?\s*(?:years|yrs)\b(?:\s+of)?[^.\n]{0,40}\bexperience\b/i.exec(text);
  return { held: [...new Map([...(head ? [head.text] : []), ...held].map(t => [roles.norm(t), t])).values()], years: work.length ? Math.floor(months / 12) : said ? Number(said[1]) : null, skills: skillsIn(lines.join('\n')), place: placeIn(lines.slice(0, 12)), words: lines.join(' ').split(/\s+/).length };
}
const STATE_OF = Object.fromEntries(Object.entries(STATES).map(([code, name]) => [name.toLowerCase(), code]));
function placeIn(lines) {
  for (const line of lines) {
    const hit = /([A-Z][\p{L}.'’ -]{1,30}?),\s*([A-Z]{2}|[A-Z][a-z]+(?: [A-Z][a-z]+)?)\b/u.exec(line.replace(/^.*[|•·\t]\s*(?=[A-Z][\p{L} ]+, [A-Z])/u, ''));
    if (!hit) continue;
    const state = hit[2].length === 2 ? hit[2].toLowerCase() : STATE_OF[hit[2].toLowerCase()];
    if (state && STATES[state]) return { name: hit[1].replace(/^(?:Greater|Located in|Based in)\s+/, '').trim(), state };
  }
  return null;
}

/* ---------- what to look for ---------- */
const RANK = /^(?:senior|sr|junior|jr|associate(?= \w+ )|lead|principal|staff|entry level|global|regional|national|assistant(?= (?:manager|director|vice|controller)))\s+|\s+(?:i{1,3}|iv|v|[1-5]|intern)$/i;
const common = new Map(suggest.map(([title, n]) => [roles.norm(title).trim(), { title, n }]));
/* A title someone has held, as one to search: the role it belongs to, or the common form of the title. null when neither is found here. */
function searchable(title) {
  const plain = title.replace(/\s*\(.*?\)\s*/g, ' ').trim(), role = exactRole(plain);
  if (role && meta.roles[role.id]) return { title: role.name, role: role.id, jobs: meta.roles[role.id] };
  let best = null;
  for (let t = plain, last = ''; t && t !== last;) {           // "Systems Engineer II" is few ads, "Systems Engineer" many
    const known = common.get(roles.norm(t).trim());
    if (known && (!best || known.n > best.jobs)) best = { title: known.title, role: '', jobs: known.n };
    last = t; t = t.replace(RANK, '').trim();
  }
  if (best) return best;
  const first = plain.split(/,| - |\/| – /)[0].trim();
  if (first !== plain && first.length > 5) return searchable(first);
  return null;
}
/* How alike someone's skills and a role's are, 0 to 1. A skill counts by how often the role's ads name it and by how rare it is
   elsewhere: "Excel" says little about a role, "Month-end close" a lot. Skills the role does not use count against it, so a few shared
   ones ("CRM") do not make an analyst a fit for sales. */
const rare = n => Math.log2(1 + 1000 / ((fit && fit.all[n]) || 5));
function roleFit(id, have) {
  const table = (fit && fit.roles[id]) || {};
  let both = 0, role = 0, mine = 0;
  for (const [number, share] of Object.entries(table)) { const worth = share / 1000 * rare(number); role += worth * worth; if (have.has(Number(number))) both += worth * rare(number); }
  for (const n of have) mine += rare(n) ** 2;
  return role && mine ? both / Math.sqrt(role * mine) : 0;
}
const CLOSE = .38;
/* titles not held that the skills point to, best first */
function alsoFits(skills, heldRoles, most = 6) {
  const have = new Set(skills);
  if (have.size < 4) return [];
  return Object.keys((fit && fit.roles) || {}).filter(id => roles.by[id] && meta.roles[id] && !heldRoles.includes(id)).map(id => ({ title: roles.by[id].name, role: id, jobs: meta.roles[id], fit: roleFit(id, have) }))
    .filter(x => x.fit >= CLOSE).sort((a, b) => b.fit - a.fit).slice(0, most);
}

/* ---------- how well a job fits ---------- */
/* someone who lists Tableau can do data visualization, and React is JavaScript: the broad skill counts as theirs too */
const broader = Object.entries(S.COVERED_BY || {}).map(([id, by]) => [S.skillNumber(id), by.map(S.skillNumber)]);
const withBroader = list => { const all = new Set(list); for (const [broad, by] of broader) if (broad !== undefined && by.some(n => all.has(n))) all.add(broad); return all; };
/* me: {skills: [numbers], years, held: title => 0 to 1, how recent a past title it is like}. A job is set beside it by three things: the
   skills its ad names (half), the years or level it asks for, and whether its title is like one held, the latest most. */
function jobFit(me, ad) {
  const mine = withBroader(me.skills), asked = ad.skills || [], have = asked.filter(n => mine.has(n)), miss = asked.filter(n => !mine.has(n));
  const worth = n => Math.log2(2 + 400 / ((fit && fit.all[n]) || 20));           // a rarer skill says more
  const total = asked.reduce((sum, n) => sum + worth(n), 0);
  const known = asked.length > 0, skills = known ? (have.reduce((sum, n) => sum + worth(n), 0) + 2.6) / (total + 6.5) : .42;       // one skill of one says less than seven of eight
  let years = .7, short = 0;
  if (me.years != null) {
    if (ad.years) { short = Math.max(0, ad.years - me.years); years = short === 0 ? (me.years - ad.years >= 7 ? .6 : 1) : short === 1 ? .7 : short === 2 ? .35 : .05; }
    else { const [low, high] = [[0, 0], [0, 4], [2, 9], [4, 40], [5, 40], [6, 40], [9, 40], [0, 40]][ad.level] || [0, 40]; years = me.years < low ? Math.max(.1, .8 - .25 * (low - me.years)) : me.years > high ? .5 : ad.level === 7 ? .8 : 1; }
  }
  const part = total ? have.reduce((sum, n) => sum + worth(n), 0) / total : 0, held = Math.max(.5, me.held ? me.held(ad.title) : 0), score = .5 * skills + .28 * years + .22 * held;
  const grade = have.length >= 3 && part >= .66 && score >= .72 && !short ? 'Strong fit' : have.length >= 2 && part >= .45 && score >= .58 && short < 2 ? 'Good fit' : '';
  return { score, grade, have, miss, short };
}
/* best fit first, in bands, and newest first within one, so that a fresh job is not under an old one that is a hair closer */
const band = score => Math.floor(score * 12);
const byFit = (cards, me) => cards.map((card, i) => ({ card, i, at: band(jobFit(me, card).score) })).sort((a, b) => b.at - a.at || a.card.age - b.card.age || a.i - b.i).map(x => x.card);

return { parse, skillsIn, searchable, alsoFits, roleFit, jobFit, byFit, headingOf, titleIn, exactRole };
};

/* ---------- the words of a file ---------- */
window.resumeText = (() => {
'use strict';
const view = buffer => new DataView(buffer);
/* a Word file is a zip of XML: the parts wanted are found in its directory, at the end, and unpacked by the browser itself */
async function unzip(buffer, wanted) {
  const data = view(buffer), bytes = new Uint8Array(buffer), out = {};
  let end = buffer.byteLength - 22;
  while (end >= 0 && data.getUint32(end, true) !== 0x06054b50) end--;
  if (end < 0) throw new Error('not a zip');
  let at = data.getUint32(end + 16, true);
  for (let n = data.getUint16(end + 10, true); n > 0 && data.getUint32(at, true) === 0x02014b50; n--) {
    const how = data.getUint16(at + 10, true), size = data.getUint32(at + 20, true), nameSize = data.getUint16(at + 28, true), start = data.getUint32(at + 42, true);
    const name = new TextDecoder().decode(bytes.subarray(at + 46, at + 46 + nameSize));
    if (wanted.test(name)) {
      const from = start + 30 + data.getUint16(start + 26, true) + data.getUint16(start + 28, true), packed = bytes.subarray(from, from + size);
      out[name] = how === 0 ? new TextDecoder().decode(packed) : await new Response(new Blob([packed]).stream().pipeThrough(new DecompressionStream('deflate-raw'))).text();
    }
    at += 46 + nameSize + data.getUint16(at + 30, true) + data.getUint16(at + 32, true);
  }
  return out;
}
/* the paragraphs of a Word part, one a line, tabs and line breaks kept */
function paragraphs(xml) {
  const doc = new DOMParser().parseFromString(xml, 'application/xml'), lines = [];
  for (const p of doc.getElementsByTagName('w:p')) {
    let text = '';
    const walk = node => { for (const child of node.childNodes) {
      if (child.nodeName === 'w:t') text += child.textContent;
      else if (child.nodeName === 'w:tab') text += '\t';
      else if (child.nodeName === 'w:br' || child.nodeName === 'w:cr') text += '\n';
      else if (!['w:p', 'w:del', 'w:instrText', 'mc:Fallback'].includes(child.nodeName)) walk(child);
    } };
    walk(p);
    const listed = p.getElementsByTagName('w:numPr').length > 0 && p.getElementsByTagName('w:numPr')[0].closest?.('w\\:p') !== null;
    lines.push((listed ? '• ' : '') + text);
  }
  return lines.join('\n');
}
async function word(buffer) {
  const parts = await unzip(buffer, /^word\/(?:document|header\d*)\.xml$/);
  if (!parts['word/document.xml']) throw new Error('no text');
  return [...Object.keys(parts).filter(name => name.includes('header')).sort().map(name => paragraphs(parts[name])), paragraphs(parts['word/document.xml'])].join('\n');
}
/* a PDF has pieces of text and where each sits: put back into lines, a wide gap as a tab */
function joinPieces(items) {
  let out = '', last = null;
  for (const piece of items) {
    if (!piece.transform) continue;
    const [, , , , x, y] = piece.transform, size = Math.abs(piece.transform[3]) || piece.height || 10;
    if (last && piece.str) {
      const same = Math.abs(y - last.y) < size * .5, gap = x - last.end;
      if (!same || gap < -size * 2) { if (!out.endsWith('\n')) out += '\n'; }
      else if (gap > size * 1.6) out += '\t';
      else if (gap > size * .16 && !/\s$/.test(out) && !/^\s/.test(piece.str)) out += ' ';
    }
    out += piece.str;
    if (piece.str.trim()) last = { y, end: x + piece.width };
    if (piece.hasEOL && !out.endsWith('\n')) { out += '\n'; }
  }
  return out;
}
async function pdf(buffer, base) {
  const lib = await import(`${base}pdf/pdf.js`);
  lib.GlobalWorkerOptions.workerSrc = `${base}pdf/worker.js`;
  const job = lib.getDocument({ data: new Uint8Array(buffer), isEvalSupported: false, disableFontFace: true, useSystemFonts: false });
  try {
    const doc = await job.promise, pages = [];
    for (let n = 1; n <= Math.min(doc.numPages, 12); n++) pages.push(joinPieces((await (await doc.getPage(n)).getTextContent()).items));
    return pages.join('\n');
  } finally { job.destroy(); }
}
/* the words of a resume file. Throws an Error whose message is for the reader. base: the folder the PDF reader is in, or '' for none */
async function fromFile(file, base) {
  if (file.size > 15e6) throw new Error('That file is very large. Save it as a smaller PDF, or paste the text.');
  const buffer = await file.arrayBuffer(), start = new TextDecoder('latin1').decode(buffer.slice(0, 8)), name = file.name.toLowerCase();
  let text = '';
  if (start.startsWith('%PDF')) {
    if (!base) throw new Error('PDFs cannot be read right now. Paste the text of your resume instead.');
    text = await pdf(buffer, base).catch(error => { throw new Error(/password/i.test(error.name + error.message) ? 'That PDF is locked with a password. Save a copy without one, or paste the text.' : 'That PDF could not be read. Paste the text of your resume instead.'); });
    if (text.replace(/\s/g, '').length < 80) throw new Error('That PDF is a picture of a resume, with no text in it. Paste the text instead.');
  } else if (start.startsWith('PK') && !/\.(?:pages|odt|zip)$/.test(name)) text = await word(buffer).catch(() => { throw new Error('That Word file could not be read. Paste the text of your resume instead.'); });
  else if (/\.(?:txt|md|text)$/.test(name) || file.type === 'text/plain') text = new TextDecoder().decode(buffer);
  else throw new Error('Use a PDF, a Word file (.docx) or a text file, or paste the text.');
  return text;
}
return { fromFile, joinPieces, paragraphs };
})();
