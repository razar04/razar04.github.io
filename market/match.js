/* Suggests up to three fields from a job title and, optionally, a few words about the work.
   Whole words and phrases only. A suggestion is "strong" only when the words clearly name the job and the
   rest of the title is understood too; "Curriculum Developer" is not a software job because it says developer.
   Work outside the 20 office fields gets no suggestion. */
window.matcher = (() => {
'use strict';

/* named: phrases that clearly name work in the field. related: words that only point towards it. */
const FIELDS = {
  data: {
    named: 'data analyst, data analytic, data scientist, data science, business intelligence, bi analyst, bi developer, analytic engineer, analytic manager, analytic lead, data engineer, data engineering, statistician, insight analyst, reporting analyst, decision scientist, web analyst, quantitative analyst, data visualization, head of analytic, head of data, director of analytic, director of data',
    related: 'analytic, data, insight, reporting, dashboard, sql, tableau, power bi, forecasting model, experimentation, a/b test, metric, statistical',
  },
  software: {
    named: 'software engineer, software developer, software development, developer, programmer, full stack, web developer, mobile developer, front end developer, front end engineer, frontend developer, frontend engineer, back end developer, back end engineer, backend developer, backend engineer, ios engineer, android engineer, machine learning engineer, ml engineer, ai engineer, software architect, engineering manager software, software test engineer, game developer, platform engineer',
    related: 'front end, frontend, back end, backend, software, coding, code, api, python, java, javascript, react, microservice',
  },
  itsys: {
    named: 'system analyst, business system analyst, business system, it business analyst, security analyst, security engineer, information security, cybersecurity, cyber security, solution architect, enterprise architect, erp consultant, sap consultant, salesforce administrator, salesforce developer, crm administrator, database administrator, it consultant',
    related: 'erp, sap, salesforce, crm, workday system, system implementation, system integration, requirement gathering, solution',
  },
  itops: {
    named: 'it support, help desk, helpdesk, desktop support, technical support engineer, it technician, system administrator, network engineer, network administrator, devops, site reliability engineer, cloud engineer, infrastructure engineer, it operation, it manager, it director, service desk, user support specialist, network support specialist',
    related: 'infrastructure, network, server, cloud, aws, azure, kubernetes, ticket, incident response, uptime, deployment',
  },
  pm: {
    named: 'project manager, program manager, project management, program management, technical program manager, scrum master, agile coach, pmo, project coordinator, program coordinator, delivery manager, implementation manager, project lead',
    related: 'project, program, roadmap, milestone, cross functional, coordination, strategic initiative, initiative, stakeholder, timeline, agile, sprint, pm',
  },
  mgmt: {
    named: 'general manager, shift manager, store manager, restaurant manager, branch manager, site manager, plant manager, assistant manager, shift supervisor, shift lead, managing director, chief operating officer, coo',
    related: 'manager, management, director, supervisor, people leader, p and l, team lead, operating plan',
  },
  finance: {
    named: 'risk manager, risk analyst, relationship banker, banker, bank teller, teller, credit analyst, credit risk, loan officer, investment analyst, investment banking, investment manager, portfolio manager, treasury analyst, equity research, wealth manager, financial advisor, financial adviser, financial planner, trader, finance manager, fpa analyst, fpa manager, mortgage, loan processor, finance director, chief financial officer',
    related: 'finance, financial, bank, banking, investment, treasury, credit, risk, portfolio, capital market, lending, fpa, budget, forecast, cfo, compliance, investor relation',
  },
  accounting: {
    named: 'accountant, accounting, financial analyst, controller, bookkeeper, bookkeeping, auditor, audit manager, tax manager, tax associate, tax analyst, payroll, accounts payable, accounts receivable, revenue accountant, cpa',
    related: 'audit, tax, ledger, month end, reconciliation, invoice, gaap, financial statement, billing',
  },
  insurance: {
    named: 'insurance agent, insurance sales agent, insurance broker, underwriter, underwriting, claims adjuster, claims examiner, claims analyst, claims specialist, actuary, actuarial, insurance producer, insurance',
    related: 'claim, policyholder, premium, coverage',
  },
  hr: {
    named: 'recruiter, recruiting, recruitment, talent acquisition, human resource, hr manager, hr business partner, hr generalist, hr coordinator, hr specialist, people operation, people partner, compensation analyst, benefit analyst, total reward, learning and development, training specialist, talent management, employee relation, hris, sourcer, head of people, chief people officer',
    related: 'hr, talent, hiring, onboarding, internship program, internship, employee engagement, performance review, benefit, compensation, culture, training',
  },
  admin: {
    named: 'administrative assistant, executive assistant, administrative coordinator, administrative manager, office manager, office administrator, office coordinator, receptionist, secretary, data entry, office assistant, personal assistant, virtual assistant, front office',
    related: 'administrative, assistant, calendar, scheduling, travel arrangement, expense report, executive support, office supply, meeting logistic, clerical, filing, chief of staff',
  },
  marketing: {
    named: 'marketing, marketer, marketing manager, digital marketer, brand manager, growth marketer, seo, sem specialist, social media manager, demand generation, product marketing, email marketing, content marketing, campaign manager, media buyer, social media',
    related: 'brand, campaign, growth, social media, seo, lifecycle, advertising, lead generation, event marketing, go to market',
  },
  media: {
    named: 'writer, editor, journalist, reporter, photographer, videographer, video editor, video producer, content producer, copywriter, communication manager, communication specialist, communication director, public relation, pr manager, technical writer, content strategist, producer',
    related: 'communication, content, editorial, press, media, video, storytelling, newsletter, internal communication',
  },
  sales: {
    named: 'sales, salesperson, account executive, sales representative, sales associate, sales manager, business development, sales development representative, business development representative, account manager, partnership manager, sales director, sales consultant, business developer, retail associate',
    related: 'quota, pipeline, prospecting, closing deal, revenue target, upsell, renewal, partnership, client acquisition, cold call',
  },
  service: {
    named: 'customer service, customer support, customer success, call center, contact center, front desk agent, client service, customer care, support specialist, support representative, guest service, customer experience',
    related: 'customer, client, support ticket, phone inquiry, complaint, retention, help customer',
  },
  logistics: {
    named: 'supply chain, procurement, logistic, logistician, production and planning clerk, planning clerk, dispatcher, buyer, purchasing, inventory, warehouse manager, warehouse supervisor, distribution manager, fulfillment, demand planner, supply planner, production planner, sourcing manager, freight, transportation manager, import export, category manager',
    related: 'warehouse, shipping, vendor management, supplier, carrier, order, stock level, planner, sourcing, distribution',
  },
  mecheng: {
    named: 'mechanical engineer, mechanical engineering, mechanical design engineer, thermal engineer, propulsion engineer, hvac engineer, mechanical',
    related: 'cad, solidwork, thermal, propulsion, mechanism, machine design, tolerance',
  },
  eleceng: {
    named: 'electrical engineer, electrical engineering, controls engineer, electronic engineer, electronics engineer, rf engineer, pcb designer, fpga engineer, power engineer, electrical design engineer, electrical',
    related: 'circuit, pcb, fpga, rf, embedded hardware, plc, power system, wiring, schematic',
  },
  indeng: {
    named: 'industrial engineer, process engineer, manufacturing engineer, quality engineer, continuous improvement, lean manufacturing, production engineer, six sigma',
    related: 'manufacturing, production line, lean, process improvement, quality control, quality assurance, factory, throughput',
  },
  civeng: {
    named: 'civil engineer, structural engineer, civil engineering, environmental health and safety, ehs specialist, ehs manager, safety manager, safety specialist, environmental engineer, transportation engineer, geotechnical engineer, construction engineer',
    related: 'ehs, osha, structural, site inspection, permitting, construction, workplace safety',
  },
};

/* phrases that honestly belong to more than one field, best first. None of them is ever "strong". */
const SHARED = [
  ['business analyst', ['itsys', 'data', 'pm']],
  ['system engineer', ['indeng', 'itops', 'itsys'], 'This title is used for both IT and industrial work.'],
  ['application engineer', ['software', 'indeng', 'sales'], 'This title is used for software, industrial and sales work.'],
  ['curriculum developer, training developer, instructional designer', ['hr', 'media'], 'Curriculum design has no field of its own.'],
  ['retail front end, front end clerk, front end cashier, front end supervisor, front end associate, front end manager', ['sales', 'service', 'mgmt']],
  ['content developer', ['media', 'hr']],
  ['document controller', ['admin']],
  ['inventory controller, stock controller, production controller, material controller', ['logistics', 'accounting']],
  ['marketing analyst', ['data', 'marketing']],
  ['operation analyst, business operation analyst', ['data', 'pm', 'logistics']],
  ['business operation, strategy and operation, strategic operation', ['pm', 'mgmt', 'admin']],
  ['chief of staff', ['pm', 'admin', 'mgmt']],
  ['operation manager, operation lead, operation director, head of operation, operation', ['mgmt', 'logistics', 'pm']],
  ['product manager, product owner, product management, product lead, head of product', ['pm', 'marketing', 'software'], 'Product management has no field of its own.'],
  ['product analyst', ['data', 'pm']],
  ['revenue operation, sales operation, sales ops analyst', ['sales', 'data']],
  ['marketing operation', ['marketing', 'data']],
  ['event planner, event coordinator, event manager, corporate event, event planning, event', ['marketing', 'admin', 'pm']],
  ['sales engineer, solution engineer, solution consultant', ['sales', 'itsys', 'software']],
  ['qa engineer, qa analyst, quality assurance engineer, qa, test engineer', ['software', 'indeng']],
  ['hardware engineer', ['eleceng', 'mecheng']],
  ['ux designer, ui designer, product designer, ux researcher', ['software', 'media', 'marketing'], 'Design has no field of its own.'],
  ['graphic designer, designer, design', ['media', 'marketing'], 'Design has no field of its own.'],
  ['consultant, strategy consultant, management consultant, strategy', ['pm', 'mgmt', 'itsys'], 'Consulting has no field of its own.'],
  ['analyst', ['data', 'finance', 'accounting']],
  ['coordinator', ['admin', 'pm']],
  ['research analyst, market research', ['data', 'marketing']],
  ['engineer, engineering', ['software', 'indeng', 'mecheng'], 'Say what kind of engineering for a better answer.'],
];

/* work the 20 office fields leave out. It wins unless the title also clearly names one of the fields. */
const OUTSIDE = 'nurse, nursing, physician, doctor, surgeon, dentist, dental, pharmacist, therapist, veterinarian, medical, clinical, teacher, teaching, professor, tutor, lecturer, school, lawyer, attorney, counsel, paralegal, legal, driver, courier, pilot, flight attendant, chef, cook, barista, bartender, waiter, waitress, electrician, plumber, carpenter, welder, mechanic, machinist, hvac technician, laborer, janitor, custodian, housekeeper, cleaner, security guard, police, firefighter, paramedic, social worker, counselor, librarian, nanny, childcare, caregiver, hairstylist, barber, cosmetologist, farmer, cashier, actor, musician, dancer, artist, athlete, chemist, biologist, lab technician, research scientist';

/* words for a level or a kind of role; alone they say little about the field, so words about the work outrank them */
const GENERIC = new Set(['manager', 'management', 'director', 'supervisor', 'coordinator', 'analyst', 'engineer', 'engineering', 'consultant']);

/* these contain a word that names a field, but are a different kind of work altogether */
const ELSEWHERE = 'real estate developer, property developer, land developer, physical security, air traffic controller, court reporter';

/* words around a job name that don't change what the job is */
const FILLER = 'lead, head, chief, staff, associate, specialist, officer, intern, trainee, entry, level, corporate, technical, global, regional, national, of, the, and, a, an, to, for, at, in, on, remote, hybrid, team, group, new, grad, graduate, experienced, full, part, time, contract, temporary, inside, outside, field, enterprise, commercial, territory, mid, market, us, usa, representative, professional, executive, agent, administrator, assistant, consultant, partner, digital, general, business, client, office, vp, svp, evp, avp, vice, president';

const CAUTION = { mgmt: 'Those are shift and general managers, so this may not reflect office operations work.' };

/* ---------- words ---------- */
const DROP = new Set(['senior', 'sr', 'snr', 'junior', 'jr', 'principal', 'i', 'ii', 'iii', 'iv']);
const SHORT = {
  mgr: 'manager', mngr: 'manager', mgmt: 'management', eng: 'engineer', engr: 'engineer', dev: 'developer', ops: 'operations', asst: 'assistant', assoc: 'associate',
  admin: 'administrative', dir: 'director', rep: 'representative', reps: 'representative', coord: 'coordinator', acct: 'accounting', biz: 'business', bizops: 'business operations', revops: 'revenue operations',
  swe: 'software engineer', sde: 'software engineer', sre: 'site reliability engineer', sdr: 'sales development representative', bdr: 'business development representative',
  ae: 'account executive', csm: 'customer success manager', tpm: 'technical program manager', ea: 'executive assistant', sysadmin: 'system administrator', dba: 'database administrator', hrbp: 'hr business partner',
};
/* plurals only, so "operations" meets "operation" and "business" or "analysis" stay as they are */
const stem = w => (w.length > 4 && w.endsWith('ies') ? `${w.slice(0, -3)}y` : w.length > 3 && w.endsWith('s') && !/(ss|is|us|ics)$/.test(w) ? w.slice(0, -1) : w);
function tokens(text) {
  const clean = String(text || '').toLowerCase()
    .replace(/fp\s*&\s*a/g, 'fpa').replace(/p\s*&\s*l\b/g, 'p and l').replace(/a\/b/g, 'ab').replace(/&/g, ' and ')
    .replace(/\b(systems?|network|database|it|salesforce|crm) admin\b/g, '$1 administrator')
    .replace(/[^a-z0-9]+/g, ' ').trim();
  return clean ? clean.split(' ').flatMap(w => (DROP.has(w) ? [] : (SHORT[w] || w).split(' '))).map(w => ({ key: stem(w), show: w })) : [];
}
const words = text => tokens(text).map(w => w.key);

/* ---------- the phrase table ---------- */
const list = text => text.split(',').map(x => words(x).join(' ')).filter(Boolean);
const table = new Map();
let longest = 1;
function put(phrase, entry) {
  if (!table.has(phrase)) table.set(phrase, []);
  const found = table.get(phrase);
  if (!found.some(e => e.slug === entry.slug)) found.push(entry);
  longest = Math.max(longest, phrase.split(' ').length);
}
for (const [slug, f] of Object.entries(FIELDS)) {
  for (const p of list(f.named)) put(p, { slug, named: true, rank: 0 });
  for (const p of list(f.related)) put(p, { slug, named: false, rank: 0 });
}
for (const [phrases, slugs, note] of SHARED) for (const p of list(phrases)) slugs.forEach((slug, rank) => put(p, { slug, named: false, rank, note }));
const outside = new Set(list(OUTSIDE)), elsewhere = new Set(list(ELSEWHERE)), filler = new Set(list(FILLER));
const vocabulary = new Set([...table.keys()].flatMap(p => p.split(' ')));

/* longest phrases first, and a word is only counted once */
function phrases(tokens, known) {
  const taken = new Set(), out = [];
  for (let n = Math.min(longest, tokens.length); n > 0; n--) {
    for (let i = 0; i + n <= tokens.length; i++) {
      const span = Array.from({ length: n }, (_, k) => i + k);
      if (span.some(k => taken.has(k))) continue;
      const phrase = tokens.slice(i, i + n).join(' ');
      if (!known.has(phrase)) continue;
      span.forEach(k => taken.add(k));
      out.push({ phrase, at: i });
    }
  }
  return out;
}

/* the person's own words that led here: the best one from the title, the best two from the description */
function reason({ said, mentioned }) {
  const quote = (list, n) => [...new Set([...list].sort((a, b) => b.points - a.points).map(x => `\u201c${x.own}\u201d`))].slice(0, n).join(' and ');
  const parts = [said.length ? `your title says ${quote(said, 2)}` : '', mentioned.length ? `you mentioned ${quote(mentioned, 2)}` : ''].filter(Boolean).join('; ');
  return parts.charAt(0).toUpperCase() + parts.slice(1);
}

/* returns { fit: 'good' | 'loose' | 'none' | 'empty', results: [{ slug, strong, why, note }] } */
function match(title, duties) {
  /* "Developer, Real Estate" means the same as "Real Estate Developer" */
  const parts = /^\s*([^,]+),\s*([^,]+?)\s*$/.exec(String(title || ''));
  if (parts && words(parts[1]).length === 1) {
    const turned = words(`${parts[2]} ${parts[1]}`).join(' ');
    if (elsewhere.has(turned) || table.has(turned)) title = `${parts[2]} ${parts[1]}`;
  }
  const typed = tokens(title), about = tokens(duties);
  const t = typed.map(w => w.key), d = about.map(w => w.key);
  if (!t.length && !d.length) return { fit: 'empty', results: [] };
  /* while someone is still typing, finish the last word if it can only be going one of a few ways */
  const last = t[t.length - 1];
  let typing = false;
  if (last && last.length >= 4 && !d.length && !vocabulary.has(last) && !outside.has(last)) {
    const full = [...vocabulary].filter(w => w.startsWith(last));
    if (full.length && full.length <= 4) { const word = full.sort((a, b) => a.length - b.length)[0]; t[t.length - 1] = word; typed[typed.length - 1].show = word; typing = true; }
  }
  if (phrases(t, elsewhere).length) return { fit: 'none', results: [] };

  const scores = new Map();
  const add = (hits, inTitle, source) => hits.forEach(({ phrase, at }) => table.get(phrase).forEach(e => {
    const s = scores.get(e.slug) || { slug: e.slug, score: 0, named: 0, described: 0, at: -1, said: [], mentioned: [], note: null };
    const points = (e.named ? (inTitle ? 6 : 3) : (inTitle ? 2 : 1) * (GENERIC.has(phrase) ? 0.75 : 1)) - e.rank * 0.3;
    s.score += points;
    if (e.named && inTitle && !typing) s.named++;
    if (e.named && !inTitle) s.described++;
    if (inTitle) s.at = Math.max(s.at, at);
    const own = source.slice(at, at + phrase.split(' ').length).map(w => w.show).join(' ');
    (source === typed ? s.said : s.mentioned).push({ own, points });
    if (e.note) s.note = e.note;
    scores.set(e.slug, s);
  }));
  const found = phrases(t, table);
  /* "Executive Assistant to the VP of Sales": what follows "to" or "for" says who the job supports, not what it is */
  const covered = new Set(found.flatMap(h => h.phrase.split(' ').map((_, k) => h.at + k)));
  const cut = t.findIndex((w, i) => (w === 'to' || w === 'for') && !covered.has(i));
  const inTitle = found.filter(h => cut < 0 || h.at < cut);
  add(inTitle, true, typed);
  add(found.filter(h => !inTitle.includes(h)), false, typed);
  add(phrases(d, table), false, about);

  const named = inTitle.some(h => table.get(h.phrase).some(e => e.named));
  if (!named && phrases(t, outside).length) return { fit: 'none', results: [] };

  /* highest score first; on a tie, the word nearer the end of the title is usually the job itself */
  const ranked = [...scores.values()].sort((a, b) => b.score - a.score || b.at - a.at).slice(0, 3);
  /* A clear match needs every word to belong: to a phrase for that field, a role word, or filler.
     A one-word job name ("developer") has to account for the whole title; a fuller one ("software engineer")
     only for the part before any comma, bracket or dash, since what follows is usually a team. */
  function unexplained(slug) {
    const fits = inTitle.filter(h => GENERIC.has(h.phrase) || table.get(h.phrase).some(e => e.slug === slug));
    const known = new Set(fits.flatMap(h => h.phrase.split(' ').map((_, k) => h.at + k)));
    const names = fits.filter(h => table.get(h.phrase).some(e => e.slug === slug && e.named));
    const oneWord = names.length && names.every(h => !h.phrase.includes(' '));
    const end = oneWord ? t.length : tokens(String(title || '').split(/[,(|:]| [-\u2013\u2014] /)[0]).length;
    return t.slice(0, cut < 0 ? end : Math.min(end, cut)).some((w, i) => !known.has(i) && !filler.has(w));
  }
  const results = ranked.map((s, i) => ({
    slug: s.slug, why: reason(s), note: s.note || CAUTION[s.slug] || null,
    strong: i === 0 && !unexplained(s.slug) && (s.named > 0 || s.described >= 2) && (ranked.length === 1 || s.score > ranked[1].score),
  }));
  return { fit: !results.length ? 'none' : results[0].strong ? 'good' : 'loose', results };
}

return { match, words };
})();
