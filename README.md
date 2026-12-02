# Premier League Prediction Engine

Historical Premier League results and bookmaker odds are messy to turn into a fair, repeatable forecast demo. This project downloads those CSVs, cleans them, fits simple match-outcome models, evaluates them on a fixed test set against the market, and shows the results in Streamlit.

This is a **forecast / engineering demo**, not a gambling product.

![Dashboard screenshot](docs/dashboard.png)

## Architecture

```mermaid
flowchart LR
    subgraph config [config.py]
        Settings["Paths, season codes, URLs"]
    end

    subgraph ingest [Ingest]
        Download["download.py"]
        Clean["clean.py"]
        Features["features.py"]
    end

    subgraph model [Models]
        DixonColes["models/dixon_coles.py"]
        Markets["models/markets.py"]
        Poisson["models/poisson.py"]
        Elo["models/elo.py"]
        Baseline["models/baseline.py"]
    end

    subgraph eval [Evaluation]
        Walkforward["eval/walkforward.py"]
        SeasonGate["evaluate.py season gate"]
    end

    subgraph out [Outputs]
        Results["results/ tables"]
        App["app/streamlit_app.py"]
    end

    Pipeline["pipeline.py"] --> Download
    Settings --> Download
    Settings --> Clean
    Settings --> SeasonGate
    Download --> Clean
    Clean --> Features
    Features --> DixonColes
    DixonColes --> Markets
    Features --> Poisson
    Features --> Elo
    Features --> Baseline
    Markets --> Walkforward
    DixonColes --> Walkforward
    Poisson --> Walkforward
    Elo --> Walkforward
    Baseline --> Walkforward
    Walkforward --> Results
    SeasonGate --> Results
    Features --> App
    DixonColes --> App
```

Dixon–Coles is the product goals engine: one time-decayed scoreline grid feeds 1X2, BTTS, and over/under 2.5. Independent Poisson and Elo are 1X2 comparators. The scikit-learn row is a logistic regression on the de-vigged closing prices, not a goals model.

More detail: [docs/CASE_STUDY.md](docs/CASE_STUDY.md), [docs/SCOPE.md](docs/SCOPE.md), [docs/EVAL_PROTOCOL.md](docs/EVAL_PROTOCOL.md)

## Project layout

```text
app/           Streamlit dashboard (lab)
web/           Public Astro site (weekend / past / how-it-works)
src/           Library code (download, clean, features, models, evaluate, jobs, pipeline, api)
src/api/       Thin read-only Predictions API (Epic 4)
src/models/    Dixon–Coles, markets, Poisson, Elo, baseline, predict helper
src/eval/      Walk-forward folds, calibration
src/jobs/      Fit, publish, settle, precompute
tests/         pytest suite
data/raw/      Downloaded CSVs (gitignored)
data/processed/  Cleaned matches + predictions.sqlite (gitignored)
data/reference/  Committed team-name map
results/       Eval tables (committed); walk-forward is research SoT
docs/          Scope, case study, eval protocol, specs, notes
SYLLABUS.md    Teaching syllabus + future-scope epics
```

## Setup (macOS / Linux / Windows)

1. Clone the repo and create a virtual environment:

```bash
git clone https://github.com/LeonardJennnings/premier-league-prediction-engine.git
cd premier-league-prediction-engine
python3 -m venv .venv
```

2. Activate it:

```bash
# macOS / Linux
source .venv/bin/activate

# Windows PowerShell
.venv\Scripts\Activate.ps1
```

3. Install dependencies:

```bash
python -m pip install -r requirements.txt
```

4. (Optional) copy the env template — never commit `.env`:

```bash
cp .env.example .env
```

`LOG_LEVEL` defaults to `INFO`. `FOOTBALL_DATA_ORG_TOKEN` is required for `publish`, `settle`, and `precompute`. Leave it empty if you only run the historical pipeline. `API_CORS_ORIGINS` defaults to Astro (`http://localhost:4321`) plus `http://localhost:3000` for the Predictions API.

## Pipeline

From the project root, with the venv active:

```bash
python -m src.pipeline
```

This downloads (or skips) raw CSVs, builds `data/processed/matches.csv`, fits the models, and prints a sample comparison.

## Fixtures, fit, and settlement

`publish` and `settle` read Premier League fixtures from football-data.org. Put `FOOTBALL_DATA_ORG_TOKEN` in `.env` before those commands. `fit` uses the local historical match table and does not call that API.

```bash
# requires FOOTBALL_DATA_ORG_TOKEN in .env
python -m src.jobs.fit
python -m src.jobs.publish
python -m src.jobs.settle
# or
python -m src.jobs.precompute
```

`fit` writes a versioned Dixon–Coles artefact under `models/` and registers it in the prediction database. The artefact still stores a temperature for the lab. A published row does not use it. `publish` loads that artefact (the latest one, when no version is chosen), refetches fixtures kicking off in the next 7 days, maps team names, and appends one line to `data/ledger/predictions.jsonl`. The public version name ends in `-grid`, which marks that home, draw, and away are the plain sum of the stored score table. Each publish skips the fixture-cache read, so a same-day postponement or a newly listed match is visible on the next run. A successful response still overwrites `data/raw/fixtures/` for inspection. football-data.org treats `dateTo` as exclusive, so the request end date is the day after the window. A match that has already kicked off is refused, and that call writes nothing. A match that already has a `model` line is skipped, even when the artefact is newer. `precompute` runs `fit` and then `publish`. It does not settle.

Probability columns are immutable after insert, including a database rule that rejects an update. `settle` refetches the kickoff span of scheduled, postponed, and already settled rows, and it skips the fixture-cache read as well. It writes full-time goals, the H/D/A result, `settled_at`, and `status` on the local store. `POSTPONED` and `SUSPENDED` set status `postponed`; `CANCELLED` sets `cancelled`. A new `utcDate` updates `kickoff_utc`. Settle does not change probabilities or book columns, and it does not insert a row for a match that was never published. The public ledger keeps the first line. A newer fit does not replace it.

football-data.org names must appear in `data/reference/team_name_map.json`. An unmapped name aborts the publish batch and writes nothing. A mapped club with no fitted history is published at league-average attack and defence, and the row says so. After mapping, publish tries to fill the working store's `book_*` columns from the free [football-data.co.uk fixtures list](https://www.football-data.co.uk/fixtures.csv): Bet365 1X2, plus over/under 2.5 when both prices are present, de-vigged the same way as historical closing odds. A filled row sets `book_source` to `football-data.co.uk fixtures.csv (B365)` and appends an opening line to `data/ledger/book_lines.jsonl`. If the download fails, the file has no Premier League rows, or the home team, away team, and date do not match, those columns stay null.

`python -m src.jobs.daily` runs that settle, refit, publish, book capture, and site export as one command. `--dry-run` prints the counts and writes nothing. The scheduled run is `.github/workflows/daily-ledger.yml`.

Snapshot freshness, the manual Actions refresh, and the shared `FOOTBALL_DATA_ORG_TOKEN` name are in [docs/OPS_CADENCE.md](docs/OPS_CADENCE.md). CI does not read that token.

## Predictions API

Read-only FastAPI surface over the SQLite prediction store (no fit/predict on the request path).

```bash
uvicorn src.api.app:app --reload
```

Open http://127.0.0.1:8000/docs for OpenAPI. Endpoints: `GET /health`, `GET /v1/predictions/upcoming`, `GET /v1/predictions/weeks`, `GET /v1/predictions/weeks/{iso_week}`, `GET /v1/models/latest`, `GET /v1/models/{model_version}`. Optional `?model_version=` pin. With no pin, each match is the first published row across model versions. A pin still returns that version only. Requires a populated `data/processed/predictions.sqlite` from `fit` / `publish` / `settle`.

CORS allow-list is `API_CORS_ORIGINS` (comma-separated; default includes Astro on `:4321` and `:3000`).

## Public site (Epic 5)

Static Astro app under [`web/`](web/) — weekend slate, past scorecard, how-it-works. See [`web/README.md`](web/README.md).

```bash
cd web && npm install && npm run dev
```

Set `PUBLIC_PREDICTIONS_API_BASE` (default `http://127.0.0.1:8000`) in `web/.env`.

## Evaluation

```bash
# Season gate (fixed 2526 holdout)
python -m src.evaluate --mode season

# Gameweek walk-forward (primary research protocol; slower)
python -m src.evaluate --mode walkforward

# Nested ξ tune (older folds → freeze → recent holdout)
python -m src.evaluate --mode xi_tune
```

Season mode writes `results/eval_results.csv`. Walk-forward writes `results/walkforward_*.csv`, calibration plots, and `results/WALKFORWARD.md`. Walk-forward scores Dixon–Coles (raw and temperature-calibrated 1X2), Elo, independent Poisson, book 1X2 (closing + opening), Dixon–Coles + closing-book blend, binary Dixon–Coles over/under 2.5 and BTTS from the same grid, book over/under 2.5 (close/open) when those columns exist, and **lab-only** specialised O/U comparators (`poisson_total_over_25`, optional calibrated sibling, `totals_logistic_over_25`). Grid-derived O/U remains the product default for publish and UI. Binary market rows are labelled `market=over_under_25` / `market=btts` and must not be ranked against 1X2 log loss. ξ tune writes `results/xi_tune_*.csv` and `results/XI_TUNE.md` (see nested protocol in [`docs/EVAL_PROTOCOL.md`](docs/EVAL_PROTOCOL.md)). See also [`docs/notes/2026-11-16-ou-lab-decision.md`](docs/notes/2026-11-16-ou-lab-decision.md) and `results/EVAL_README.md`.

## Results

The comparison to quote is in [`results/WALKFORWARD.md`](results/WALKFORWARD.md), taken from `results/walkforward_paired.csv`. Dixon-Coles minus the closing 1X2 line is 0.0338 (95% range 0.0128 to 0.0606, 1,430 matches, 143 rounds). A positive difference means Dixon-Coles has the higher log loss. On the later seasons the same gap is 0.0513 (95% range -0.0021 to 0.1225, 490 matches, 49 rounds), and that range includes zero. Those committed `results/walkforward_*` files are the measurement from before strength 32. The weekend page is `dc-20261129` with strength 32, and those files were not regenerated for that fit. Beating the closing book would need the lower log loss, with the range excluding zero. That bar has not been met.

The season table below is a smoke check only. Train on seasons `2223` to `2425` (1,140 matches), test on `2526` (380 matches with closing odds). Lower log loss and Brier is better. Do not quote this table as the research comparison.

| Model | Log loss | Brier | Accuracy |
|-------|----------|-------|----------|
| Naive frequencies | 1.085 | 0.219 | 42.6% |
| Poisson | 1.034 | 0.208 | 47.6% |
| Dixon-Coles | 1.039 | 0.208 | 47.1% |
| Elo | 1.042 | 0.208 | 46.6% |
| Logistic regression on the de-vigged closing prices | 1.016 | 0.204 | 49.5% |
| Bookmaker implied | 1.013 | 0.203 | 49.7% |

**Reading:** the Poisson away rate uses the average number of away goals. An earlier version used the blended home-and-away average, which made the away rate too high. On this smoke check the corrected Poisson line and Dixon-Coles sit next to each other. The logistic regression is not a goals model. Its only features are the de-vigged closing prices, `implied_home`, `implied_draw`, and `implied_away`, so that row sits next to the bookmaker row. Full numbers for this one season live in `results/eval_results.csv`. The walk-forward comparison, with its range and match count, is the paragraph above.

## Dashboard

```bash
streamlit run app/streamlit_app.py
```

Run from the **project root**. Open the local URL Streamlit prints (usually http://localhost:8501).

## Docker

Requires [Docker Desktop](https://www.docker.com/products/docker-desktop/). Build once from the project root:

```bash
docker build -t pl-engine .
```

**Data:** the image does not include `data/raw/` (and should not redistribute those files). Run the local pipeline first so `data/processed/matches.csv` exists, then **mount** your laptop’s `data/` (and optionally `results/`) into the container:

```bash
docker run --rm -p 8501:8501 \
  -v "$PWD/data:/app/data" \
  -v "$PWD/results:/app/results" \
  pl-engine
```

Open http://localhost:8501. `-p 8501:8501` publishes the Streamlit port; `-v` means the container reads/writes your local folders instead of baking stale data into the image. Stop with Ctrl+C.

## Tests

```bash
pytest
```

## Demo

Record a ~2 minute screen walkthrough (README → app → one match → eval table) and host it unlisted on Loom or YouTube. Add the link here when you have it:

**Demo video:** _add Loom/YouTube URL_

## Optional deploy

[Streamlit Community Cloud](https://streamlit.io/cloud) can host `app/streamlit_app.py` from this GitHub repo. Put secrets in the Cloud secrets UI, not in Git. The deployed app still needs processed data available somehow (committed sample, build step, or documented download) — see the case study if you extend this.

## Data

Match results and odds are from [football-data.co.uk](https://www.football-data.co.uk/).
Column meanings: [notes.txt](https://www.football-data.co.uk/notes.txt).
Raw CSVs live in `data/raw/` and are not committed to Git. This project does **not** claim a licence over that source data.

## Licence

Project code is under the [MIT License](LICENSE). football-data.co.uk data remains subject to that site’s terms; do not treat the CSVs as yours to redistribute.
