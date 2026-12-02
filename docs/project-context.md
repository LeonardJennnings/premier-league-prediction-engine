# Prediction Engine — Project Context

Last updated: 16 Nov 2026 (Europe/Amsterdam)

## What this is

A public Premier League prediction project: a free, model-first weekend slate with an honest published track record, built as a small production-shaped ML system (eval, precompute, API, UI).

Methodological inspiration: probability estimation versus the market, with humility about variance (the same family of thinking often associated with quantitative sports modelling work such as Bill Benter’s).

**Primary audience for these docs:** engineers and hiring managers reviewing the repository. The public site has shipped. It is Astro, under `web/`. The weekend slate is the committed ledger. Published home, draw, and away on a `-grid` row are the plain sum of the score table, not a calibrated 1X2. Beating the closing book is a bar, and it has not been met. Build detail lives in [`prd.md`](prd.md).

## Goals by horizon

| Horizon | Priority |
|---|---|
| Short term (~4–6 weeks) | Ship a credible public surface with honest evaluation |
| Medium term | Stronger match-level quality and a durable public site |
| Longer term | Maintain the free product; UK/Ireland affiliates only when product quality and compliance are ready |

If priorities collide in the current window: shipping a trustworthy eval + public slate comes first. Monetization packaging comes after something real is live.

## Users

- Casual Premier League fans who want calm “what’s likely this weekend?” framing
- Recreational bettors who want probabilities and market context, not tipster pressure
- Repository reviewers assessing problem framing, evaluation honesty, and shipping judgment

## Product shape

**Free core.** Bookmaker affiliates are a later product note for UK/Ireland when geography and programs allow. They are not part of the current build. Live odds and a deeper book comparison can wait. This version uses free and historical odds.

**Core outputs (current window):**

- Match winner probabilities (1X2)
- Goals markets (BTTS, over/under 2.5), preferably derived from the same scoreline grid
- Model vs book implied probabilities, with careful claims

**Later:** ACCAs / bet builders only after a singles track record exists; always with expected hit-rate framing and disclaimers — never as sure things.

**Public trust:** publish predictions before kickoff, settle after, never delete misses. Entertainment / not financial advice.

## Architecture direction

- Python engine is the source of truth
- Predictions are precomputed on a schedule
- A thin API serves stored rows
- Astro is the public UI (Streamlit remains a lab surface)
- The model does not run in the browser

**Current-window done definition:** engine + API + thin UI with weekend page, past scorecard, and how-it-works; markets include 1X2 plus BTTS and O/U 2.5. Ship bar detail in [`prd.md`](prd.md).

## Scope for v1

- League: Premier League only
- Brand: “Premier League Prediction Engine” until a consumer brand is needed
- Geography: build product and traffic first; UK/Ireland affiliates later if warranted
- Odds: historical/free for backtests first; live odds later
- Quality order: a measured calibration, then 1X2 quality, then BTTS and O/U coverage, then a lower log loss than the book. Published rows are not a calibrated 1X2. Beating the closing book is a bar, and it has not been met. Accumulators stay later, after a singles record exists.

## Documentation map

1. This file — durable product and architecture decisions
2. [`prd.md`](prd.md) — current build window, epics, ship bar
3. [`EVAL_PROTOCOL.md`](EVAL_PROTOCOL.md) — how models are scored
4. [`specs/`](specs/) — technical designs for in-flight work

## Current build decisions (16 Nov 2026)

Detail and epics: [`prd.md`](prd.md).

- Lab-honest weekend probabilities. The model and the book are shown side by side. Published home, draw, and away are not a calibrated 1X2. No picks and no accumulators.
- Evaluation: walk-forward and calibration plots. Beating the closing book is a bar, and it has not been met. It is not a ship blocker.
- Fixtures: football-data.org free API; predictions saved once — past weekends never silently rewrite history
- Markets: 1X2 and BTTS + O/U 2.5 (prefer scoreline-grid derivation)
- Site: weekend page + past scorecard + how-it-works; affiliates off
- Architecture: Python precompute → store → thin API → Astro; Streamlit lab only

## Decisions for the weekly ledger (25 Nov 2026)

These settle the open choices in the next-phase plan.

- The daily job is a GitHub Actions workflow, and the same command can be run on a cloud machine. The site stays a static build that reads the committed ledger. No host is chosen here.
- The predicted score on the page is the single most likely score and its probability, shown with the most likely result and expected goals. Those two picks are allowed to disagree.
- The headline forecast is the pure model. The book sits beside it.
- New lines are written for fixtures kicking off within 7 days.
- Published home, draw, and away from the `-grid` version are the plain sum of the stored score table. The older home/draw/away-only calibration is not applied to those rows.

## Explicitly later

- Consumer brand and heavy go-to-market
- Soft launch / social timing tied to fixtures
- Broader launch aimed at a following season
- Live odds API, premium tier, ACCA productization
- Affiliate wiring once traffic, trust, and compliance are in place
