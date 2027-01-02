# razar04.github.io

My portfolio, and Bearings, a US job search page at [/market/](https://razar04.github.io/market/).

- `index.html`, `site.css`, `surface.js`: the home page. The terrain is drawn from `market/data/market.json`.
- `market/`: Bearings. Plain HTML and JavaScript, no build step. `search.js` decides which ads a search means and what they add up to, `charts.js` draws, and `app.js` is the page. `roles.json` says which titles belong to which job role. `resume.js` reads a resume inside the browser and compares jobs with it; nothing is uploaded.
- `scripts/build_jobs.py`: turns the open [ats-scrapers](https://github.com/stapply-ai/ats-scrapers) dataset into the small search files in `market/data/jobs/` (not in git: about 550 MB). Needs `pip install duckdb`; downloads about 4.5 GB. `places.py`, `pay_text.py` and `words.py` read places, stated pay and title words; `skills.py` holds the skill list and the rules for finding each skill in an ad. `undated.py` lets in the jobs of the large employers in `majors.txt` (the Fortune 1000 and others) whose systems give no posting date, and remembers the day each was first seen. `outage.py` names the companies in `icims.txt` that are missing because their hiring sites went down with iCIMS on December 17, 2026, so the page can say why; each drops off when its ads are back, and all of it ends on January 31, 2027. `industries.py` works out each employer's industry from `industries.txt` and a small word model made by `industry_train.py`.
- `scripts/update_data.py`, `scripts/outlook.py`: pull the market figures, check them, and write `market/data/market.json` and `market/data/outlook.json`. If a check fails, nothing is written.
- `.github/workflows/refresh-data.yml`: rebuilds the jobs daily and the market figures on Mondays and Thursdays, tests, and publishes.
- `market/data/challenger.json`: announced layoffs, updated by hand from the monthly Challenger, Gray & Christmas report.
- `market/data/reports.json`: applications per hire (twice a year) and other published figures, updated by hand.

Run it yourself: `python3 scripts/update_data.py`, `python3 scripts/build_jobs.py --cache ~/jobs-cache`, then `python3 -m http.server`.

Test it: `node --test` from this folder (Node and Python). The tests check how titles, places, pay, levels and remote are read, that the page and the build split words the same way, that counts match what can be opened, the runway arithmetic, and, where the job files are built, that searches give whole, ordered results.

Data: Indeed Hiring Lab (CC BY 4.0), Bureau of Labor Statistics (directly and through FRED), the Ludwig Institute for Shared Economic Prosperity, Challenger, Gray & Christmas, Greenhouse, ats-scrapers, and public company job boards. Town positions: GeoNames (CC BY 4.0). PDF reading: Mozilla pdf.js (Apache 2.0). Built with Claude.
