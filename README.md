# razar04.github.io

My portfolio, and a US job market dashboard at [/market/](https://razar04.github.io/market/).

- `index.html`, `site.css`, `surface.js`: the home page. The terrain is drawn from the dashboard's data.
- `market/`: the dashboard. Plain HTML and JavaScript, no build step.
- `scripts/update_data.py`: pulls the data, checks it, and writes `market/data/market.json`. If a check fails, nothing is written.
- `.github/workflows/refresh-data.yml`: runs that script every Monday and Thursday.
- Fields are limited to corporate work. The list is `CORPORATE` in the script.
- `market/data/challenger.json`: announced layoffs, updated by hand from the monthly Challenger, Gray & Christmas report.

Run it yourself: `python3 scripts/update_data.py`, then `python3 -m http.server`.

Data: Indeed Hiring Lab (CC BY 4.0), FRED, Challenger, Gray & Christmas, and public company job boards. Built with Claude.
