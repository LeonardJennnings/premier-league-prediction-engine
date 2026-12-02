/**
 * Static desktop previews. Reads the committed ledger and the site's display
 * helpers, then writes HTML. It does not fit a model and does not change a
 * probability. Re-running filters the weekend by the clock, the same way
 * the weekend page does.
 *
 *   node --experimental-strip-types scripts/build-page-versions.mjs
 */
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { clubColours } from "../src/lib/club-colours.ts";
import {
  formatKickoff,
  hasBookOneXTwo,
  pctLabel,
  resultLabel,
  secondaryMarketsLine,
} from "../src/lib/format.ts";
import {
  asPrediction,
  bothTeamsSummary,
  exactScoreSummary,
  flattenMatches,
  formatNat,
  gradeMatch,
  overUnderSummary,
  resultHitSummary,
  runningBookGap,
  visibleUpcoming,
} from "../src/lib/ledger.ts";
import { buildWaffle, homeOutcomeBuckets, pctWidths, properScores } from "../src/lib/metrics.ts";

const webRoot = join(dirname(fileURLToPath(import.meta.url)), "..");
const previewRoot = join(webRoot, "preview");
const upcoming = JSON.parse(readFileSync(join(webRoot, "src/data/ledger-upcoming.json"), "utf8"));
const settledFile = JSON.parse(readFileSync(join(webRoot, "src/data/ledger-settled.json"), "utf8"));
const card = JSON.parse(readFileSync(join(webRoot, "src/data/ledger-scorecard.json"), "utf8"));

const nowMs = Date.now();
const weekendDays = visibleUpcoming(upcoming, nowMs);
const settledMatches = flattenMatches(settledFile.matchdays);
const predictions = settledMatches.map(asPrediction);
const exact = exactScoreSummary(settledMatches);
const results = resultHitSummary(settledMatches);
const totals = overUnderSummary(settledMatches);
const both = bothTeamsSummary(settledMatches);
const running = runningBookGap(settledMatches);
const scores = properScores(predictions);
const waffle = buildWaffle(predictions);
const buckets = homeOutcomeBuckets(predictions);
const brierText = scores.meanBrier == null ? "not available" : scores.meanBrier.toFixed(3);
const hitText = waffle.total > 0 ? `${waffle.hits} of ${waffle.total}` : "none settled yet";

assertLedger();

const recon = card.book_reconstruction ?? {
  label: "our reconstruction of the book's score table from its prices, not the bookmaker's correct-score odds",
  match_count: 0,
  mean_gap: null,
  model_log_loss: null,
  reconstruction_log_loss: null,
  model_most_likely_hits: 0,
  reconstruction_most_likely_hits: 0,
};

function assertLedger() {
  const gap = formatNat(card.book_comparison.gap_model_minus_closing);
  const range = card.book_comparison.range_95;
  if (gap !== "-0.069") throw new Error(`gap drifted: ${gap}`);
  if (formatNat(card.book_comparison.model_log_loss) !== "1.077") throw new Error("model log loss drifted");
  if (formatNat(card.book_comparison.closing_book_log_loss) !== "1.146") throw new Error("book log loss drifted");
  if (!range || formatNat(range[0]) !== "-0.170" || formatNat(range[1]) !== "0.025") {
    throw new Error("range drifted");
  }
  if (card.counts.settled !== 21 || card.counts.pending !== 4) throw new Error("counts drifted");
  if (exact.hits !== 1 || exact.match_count !== 11) throw new Error("exact score drifted");
  if (results.hits !== 11 || results.match_count !== 21) throw new Error("result hits drifted");
  if (formatNat(card.home_draw_away.model_log_loss) !== "1.057") throw new Error("1X2 log loss drifted");
  if (brierText !== "0.214") throw new Error(`Brier drifted: ${brierText}`);
  if (hitText !== "11 of 21") throw new Error(`hit text drifted: ${hitText}`);
  if (formatNat(card.goal_error.mean_absolute_error) !== "1.873") throw new Error("goal error drifted");
  if (weekendDays.reduce((n, day) => n + day.matches.length, 0) < 1) {
    throw new Error("weekend slate is empty");
  }
}

function esc(value) {
  return String(value ?? "").replace(/[&<>"']/g, (ch) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[ch]);
}

function statusLabel(status) {
  if (status === "settled") return "Settled";
  if (status === "postponed") return "Postponed";
  if (status === "cancelled") return "Void";
  if (status === "pending") return "Pending";
  return status;
}

function widthsOf(home, draw, away) {
  if ([home, draw, away].some((n) => n == null || Number.isNaN(n))) return null;
  return pctWidths({ home, draw, away });
}

function prepare(match) {
  const pred = asPrediction(match);
  const bookOk = hasBookOneXTwo(pred);
  return {
    match,
    grade: gradeMatch(match),
    pred,
    kickoff: formatKickoff(match.kickoff_utc),
    modelWidths: widthsOf(match.p_home, match.p_draw, match.p_away),
    bookWidths: bookOk ? widthsOf(pred.book_p_home, pred.book_p_draw, pred.book_p_away) : null,
    secondary: secondaryMarketsLine(pred),
  };
}

function chip(name, delay) {
  const colours = clubColours(name);
  if (!colours) return "";
  const swatches = colours.map((colour) => `<i style="background:${colour}"></i>`).join("");
  return `<span class="chip" style="--d:${delay}" aria-hidden="true">${swatches}</span>`;
}

function clubs(home, away, homeDelay, awayDelay) {
  return `<span class="club">${chip(home, homeDelay)}${esc(home)}</span> <span class="vs">vs</span> <span class="club">${chip(away, awayDelay)}${esc(away)}</span>`;
}

function reconBlock(match) {
  const reconstructed = match.book_reconstructed_score;
  if (!reconstructed) return "";
  const label = reconstructed.label ? `<p class="note">${esc(reconstructed.label)}</p>` : "";
  return `<p class="recon">Book reconstructed most likely score ${reconstructed.home}-${reconstructed.away} <span class="nums">(${esc(pctLabel(reconstructed.probability))})</span></p>${label}`;
}

function forecast(vm, includeRecon = true) {
  const { grade, match } = vm;
  const parts = [];
  if (grade.scoreText) {
    parts.push(`<p class="score">Most likely score <span class="nums">${esc(grade.scoreText)}</span> <span class="nums">(${esc(grade.scorePct)})</span></p>`);
  } else {
    parts.push(`<p class="score missing">No predicted score stored</p>`);
  }
  if (grade.expectedGoals) parts.push(`<p class="xg">Expected goals ${esc(grade.expectedGoals)}</p>`);
  if (grade.omittedReason) parts.push(`<p class="note">${esc(grade.omittedReason)}</p>`);
  if (includeRecon) parts.push(reconBlock(match));
  parts.push(`<p class="result-line">Most likely result ${esc(grade.resultName)} <span class="nums">(${esc(grade.resultPct)})</span></p>`);
  if (grade.disagree) {
    parts.push(`<p class="disagree">The most likely score and the most likely result are not the same outcome.</p>`);
  }
  return `<div class="forecast">${parts.join("")}</div>`;
}

function segments(widths) {
  return ["home", "draw", "away"]
    .map((key) => {
      const n = widths[key];
      const text = n >= 12 ? String(n) : "";
      return `<span class="seg ${key}" style="width:${n}%">${text}</span>`;
    })
    .join("");
}

function strip(kind, widths) {
  const label = kind === "model" ? "Model" : "Book";
  if (!widths) {
    if (kind === "book") return `<p class="no-book">No book line yet</p>`;
    return `<div class="strip-row"><span class="strip-label">Model</span><div class="bar empty" role="img" aria-label="Model probabilities unavailable"><span class="empty-copy">No model line</span></div><span class="hd-a nums">H — / D — / A —</span></div>`;
  }
  const read = `H ${widths.home} / D ${widths.draw} / A ${widths.away}`;
  const aria = `${label} ${widths.home} home, ${widths.draw} draw, ${widths.away} away`;
  return `<div class="strip-row"><span class="strip-label ${kind}">${label}</span><div class="bar ${kind}-bar" role="img" aria-label="${esc(aria)}">${segments(widths)}</div><span class="hd-a nums">${read}</span></div>`;
}

function blendLine(match) {
  const blend = match.model_plus_market;
  if (!blend) return "";
  return `<p class="blend">Model plus market <span class="nums">H ${esc(pctLabel(blend.p_home))} / D ${esc(pctLabel(blend.p_draw))} / A ${esc(pctLabel(blend.p_away))}</span>. This line uses the price available before kickoff. The line above is the pure model.</p>`;
}

function outcomeLine(vm) {
  const { match, grade } = vm;
  const calls = [];
  if (grade.actualText) {
    calls.push(resultLabel(match.result));
    if (grade.exact === "hit") calls.push("Exact score hit");
    if (grade.exact === "miss") calls.push("Exact score miss");
    if (grade.exact === "not stored") calls.push("Exact score not stored");
    if (grade.resultCall === "hit") calls.push("Result hit");
    if (grade.resultCall === "miss") calls.push("Result miss");
  }
  const actual = grade.actualText ? `Actual ${esc(grade.actualText)}` : "No score yet";
  const callHtml = calls.length ? `<span class="calls">${esc(calls.join(" / "))}</span>` : "";
  return `<p class="outcome"><span class="stamp">${esc(statusLabel(match.status))}</span> <span class="actual">${actual}</span> ${callHtml}</p>`;
}

function markets(vm, past) {
  return `<p class="markets nums">${esc(vm.secondary)}</p>${blendLine(vm.match)}${past ? outcomeLine(vm) : ""}`;
}

function rangeSentence() {
  const range = card.book_comparison.range_95;
  if (!range || range.length !== 2) return "No range until there are two matches.";
  let text = `95% range ${formatNat(range[0])} to ${formatNat(range[1])}`;
  if (range[0] <= 0 && range[1] >= 0) text += ", and the range includes zero";
  return `${text}.`;
}

function gapDetail() {
  const book = card.book_comparison;
  let descriptive = "";
  if (book.match_count < 1140) {
    descriptive = ` This ${book.match_count}-match gap is descriptive.`;
    if (book.match_count < 380) descriptive += " A range on fewer than 380 settled matches is descriptive.";
  }
  return `Model ${formatNat(book.model_log_loss)}, closing book ${formatNat(book.closing_book_log_loss)}. ${rangeSentence()}${descriptive} Those closing lines were captured after kickoff from the season file. Opening prices are not on this scorecard yet. League averages are not on this scorecard yet.`;
}

function reconDetail() {
  if (recon.match_count === 0) {
    return `No settled match has both scoreline log losses yet. A missing price is left out: ${recon.label}`;
  }
  return `Model ${formatNat(recon.model_log_loss)}, reconstructed book ${formatNat(recon.reconstruction_log_loss)}. Most likely score hits: model ${recon.model_most_likely_hits} of ${recon.match_count}, reconstructed book ${recon.reconstruction_most_likely_hits} of ${recon.match_count}. ${recon.label}`;
}

function runningDetail() {
  if (!running.length) return "No settled match has a closing price yet.";
  return running.map((point) => `After matchday ${point.matchday}: ${formatNat(point.gap)} over ${point.match_count} matches.`).join(" ");
}

function exactDetail() {
  const printed = exact.mean_printed_probability == null ? "not available" : pctLabel(exact.mean_printed_probability);
  return `Always 1-1 would have hit ${exact.always_1_1_hits} of the same ${exact.match_count}. Average probability printed: ${printed}. Matchday 11 has no stored predicted score, so it is not in this count.`;
}

function scoreTiles() {
  const goalDetail = card.goal_error.match_count === 0 ? "Expected goals were not stored on these rows." : "";
  return [
    {
      num: formatNat(card.home_draw_away.model_log_loss),
      label: `home / draw / away log loss, ${card.home_draw_away.match_count} matches`,
    },
    {
      cls: "gap",
      num: formatNat(card.book_comparison.gap_model_minus_closing),
      label: `model minus closing book, ${card.book_comparison.match_count} matches`,
      detail: gapDetail(),
    },
    {
      num: formatNat(totals.model_log_loss),
      label: `over / under 2.5 log loss, ${totals.match_count} matches`,
      detail: `Closing book ${formatNat(totals.closing_book_log_loss)} on the same ${totals.closing_book_match_count} matches. Opening prices and league averages are not on this scorecard yet.`,
    },
    {
      num: formatNat(both.model_log_loss),
      label: `both teams to score, model only, ${both.match_count} matches`,
    },
    {
      num: formatNat(recon.mean_gap),
      label: `scoreline log loss, model minus reconstructed book, ${recon.match_count} matches`,
      detail: reconDetail(),
    },
    {
      num: `${exact.hits} of ${exact.match_count}`,
      label: `exact-score hits, ${exact.match_count} matches`,
      detail: exactDetail(),
    },
    {
      num: `${results.hits} of ${results.match_count}`,
      label: `correct result, ${results.match_count} matches`,
      detail: `Average probability of that top result: ${results.mean_top_probability == null ? "not available" : pctLabel(results.mean_top_probability)}.`,
    },
    {
      num: formatNat(card.goal_error.mean_absolute_error),
      label: `goal error, ${card.goal_error.match_count} matches`,
      detail: goalDetail,
    },
    {
      cls: "running",
      label: "Running gap to the closing book, never restarted",
      detail: runningDetail(),
    },
  ];
}

function countsHtml() {
  const counts = [
    [card.counts.settled, "settled"],
    [card.counts.pending, "pending"],
    [card.counts.postponed, "postponed"],
    [card.counts.void, "void"],
  ];
  const items = counts.map(([num, label]) => `<li><span class="num nums">${num}</span> ${label}</li>`).join("");
  return `<section class="counts" aria-labelledby="counts-heading"><h2 class="section" id="counts-heading">Counts</h2><ul class="count-row">${items}</ul></section>`;
}

function tilesHtml() {
  const items = scoreTiles()
    .map((tile) => {
      const num = tile.num ? `<span class="num nums">${esc(tile.num)}</span>` : "";
      const detail = tile.detail ? `<span class="detail">${esc(tile.detail)}</span>` : "";
      return `<li class="${tile.cls ?? ""}">${num}<span class="tile-label">${esc(tile.label)}</span>${detail}</li>`;
    })
    .join("");
  return `<section class="scorecard" aria-labelledby="scores-heading"><h2 class="section" id="scores-heading">Scorecard</h2><p class="explain">Log loss is lower when more probability sat on the outcome that happened. Every figure below names how many matches it uses. Postponed and void matches stay in the list and out of these averages.</p><ul class="tiles">${items}</ul></section>`;
}

function waffleHtml() {
  const cells = waffle.cells
    .map((cell) => {
      const word = cell.hit ? "Hit" : "Miss";
      return `<span class="cell ${cell.hit ? "is-hit" : "is-miss"}" title="${esc(cell.title)}"><i></i><span>${word}</span></span>`;
    })
    .join("");
  return `<section class="waffle" aria-labelledby="waffle-heading"><h2 class="section" id="waffle-heading">Results</h2><p class="explain">One cell per settled match, in the order the ledger stored them. A filled cell is a result hit. An open cell is a result miss. Hits and misses are the same size.</p><div class="cells">${cells}</div><p class="caption nums">${waffle.hits} result hits / ${waffle.misses} result misses / ${waffle.total} settled matches</p></section>`;
}

function bucketHtml() {
  const rows = buckets.rows
    .map(
      (row) =>
        `<tr><td class="nums">${esc(row.bucket)}</td><td class="nums">${esc(row.predictedShare)}</td><td class="nums">${esc(row.observedShare)}</td><td class="nums">${esc(row.n)}</td></tr>`,
    )
    .join("");
  const w = 440;
  const h = 280;
  const pad = 28;
  const x = (p) => pad + p * (w - pad * 2);
  const y = (p) => h - pad - p * (h - pad * 2);
  const dots = buckets.points
    .map((point) => `<circle cx="${x(point.predicted).toFixed(1)}" cy="${y(point.observed).toFixed(1)}" r="5"><title>${esc(`${Math.round(point.predicted * 100)}% predicted, ${Math.round(point.observed * 100)}% observed, ${point.n} matches`)}</title></circle>`)
    .join("");
  const svg = `<svg viewBox="0 0 ${w} ${h}" role="img" aria-label="Reliability curve of predicted versus observed home-win rate"><line class="guide" x1="${x(0)}" y1="${y(0)}" x2="${x(1)}" y2="${y(1)}" />${dots}</svg>`;
  return `<div class="buckets"><p class="explain">When the model gave home this chance, how often the result was home. ${buckets.n} settled matches. When the page says about 40%, that outcome should happen about that often over many matches.</p>${svg}<table><caption class="explain">Each band names its match count. The curve is the same counts.</caption><thead><tr><th>Home chance</th><th>Predicted share</th><th>How often home</th><th>Matches</th></tr></thead><tbody>${rows}</tbody></table></div>`;
}

const METHOD = [
  ["s1", "What you are looking at", "Weekend probabilities for Premier League matches, home, draw, and away, with the book as a peer column. This is a public lab ledger, not a tip sheet."],
  ["s2", "Data", "Historical results and closing odds come from football-data.co.uk. Upcoming fixtures come from football-data.org. When that free book file has no Premier League rows, the book column stays empty."],
  ["s3", "Goals model, then a scoreline grid", "A goals model produces a scoreline grid. From that grid we derive home, draw, and away, both teams to score, and over / under 2.5. Secondary markets stay under each match. The most likely score is one cell. The most likely result is the largest of home, draw, and away. The two can disagree. Matchday 11, published on 17 Nov 2026, keeps the probabilities from that day. It has no predicted score, because none was stored then."],
  ["s4", "Walk-forward", "Walk-forward means we train only on what was knowable before each week, then score the next week cold. Folds stay research truth. The public site shows calendar and weekend views of stored rows. Publish writes a row once. A later fit leaves a match that already has a model line untouched."],
  ["s5", "Calibration", "When we say about 40%, we aim for that outcome to happen about that often over many matches. Reliability curves and outcome-bucket tables teach that. Rows whose version ends in -grid take home, draw, and away from the score table itself. The separate home, draw, and away calibration is not applied to those rows. Matchday 11, published on 17 Nov 2026, keeps the probabilities from that day. It has no predicted score, because none was stored then."],
  ["s6", "Model vs book", "Book percentages are de-vigged implied probabilities, so home, draw, and away are on the same scale. De-vig means removing the bookmaker margin so home / draw / away sum to 100% for fair comparison. Book over / under 2.5 shows beside model over / under 2.5 when present. Book both teams to score stays omitted until a source exists."],
];

function methodBody(options) {
  const slides = METHOD.map(([id, title, text]) => {
    const extra = id === "s5" && options.buckets ? bucketHtml() : "";
    return `<section class="slide still" aria-labelledby="${id}"><h2 class="section" id="${id}">${title}</h2><p>${text}</p>${extra}</section>`;
  }).join("");
  const claims = `<section class="slide claims still" aria-labelledby="s7"><h2 class="section" id="s7">What we do not claim</h2><ul><li>There is no affiliate link, and no control that asks a reader to act.</li><li>Beating the closing book is not required to ship.</li><li>Entertainment and probability literacy only. It is not financial advice.</li><li>A published row whose version ends in -grid is the plain sum of the score table.</li><li>The closing book has not been beaten.</li></ul></section>`;
  const diagram = `<section class="slide diagram" aria-labelledby="s8"><h2 class="section" id="s8">One diagram</h2><p class="flow" role="img" aria-label="Data to publish flow"><span>Data</span><span class="arrow" aria-hidden="true">→</span><span>Goals model</span><span class="arrow" aria-hidden="true">→</span><span>Grid to markets</span><span class="arrow" aria-hidden="true">→</span><span>Publish once</span></p><p class="flow-note">Ledger in git. The browser never fits the model.</p></section>`;
  const depth = `<details class="depth still"><summary>Optional depth</summary><div class="depth-body"><p>De-vig means removing the bookmaker margin from implied probabilities so home / draw / away sum to 100% and can sit next to the model.</p><p>Brier score measures how close probability forecasts were to the outcomes. Lower is closer. Log loss is a related proper score that penalises a confident wrong call more sharply.</p></div></details>`;
  const peeks = `<section class="peeks still" aria-label="Counted peeks"><p class="nums peek"><strong>${esc(brierText)}</strong><span>mean Brier (1X2), ${scores.n} settled matches</span></p><p class="nums peek"><strong>${esc(hitText)}</strong><span>most likely results that happened</span></p></section>`;
  return `${peeks}${slides}${claims}${diagram}${depth}`;
}

function weekendSections(renderMatch, delays) {
  if (!weekendDays.length) return `<p class="empty">No matches still to kick off.</p>`;
  return weekendDays
    .map((day) => {
      const rows = day.matches.map((match) => renderMatch(prepare(match), false, delays)).join("");
      return `<section class="slate" aria-labelledby="md-${day.matchday}"><h2 class="section" id="md-${day.matchday}">Matchday ${day.matchday}</h2><div class="matches">${rows}</div></section>`;
    })
    .join("");
}

function pastSections(renderMatch, delays) {
  return settledFile.matchdays
    .map((day) => {
      const rows = day.matches.map((match) => renderMatch(prepare(match), true, delays)).join("");
      return `<section class="slate" aria-labelledby="md-${day.matchday}"><h2 class="section" id="md-${day.matchday}"><a href="#md-${day.matchday}">Matchday ${day.matchday}</a><span class="count"> — ${day.matches.length} matches</span></h2><div class="matches">${rows}</div></section>`;
    })
    .join("");
}

function renderDesk(vm, past, delays) {
  return `<article class="match">${`<div class="fixture"><h3>${clubs(vm.match.home_team, vm.match.away_team, delays[0], delays[1])}</h3><time class="nums" datetime="${esc(vm.match.kickoff_utc)}">${esc(vm.kickoff)}</time></div>`}${`<div class="body">${forecast(vm)}${strip("model", vm.modelWidths)}${strip("book", vm.bookWidths)}${markets(vm, past)}</div>`}</article>`;
}

function renderRail(vm, past, delays) {
  const grade = vm.grade;
  const score = grade.scoreText
    ? `<p class="score"><span class="kicker">Most likely score</span><span class="big nums">${esc(grade.scoreText)}</span><span class="pct nums">${esc(grade.scorePct)}</span></p>`
    : `<p class="score missing">No predicted score stored</p>`;
  const rest = forecast(vm).replace(/<p class="score">[\s\S]*?<\/p>/, "").replace(/<p class="score missing">[\s\S]*?<\/p>/, "");
  return `<article class="rail"><div class="rail-top"><h3>${clubs(vm.match.home_team, vm.match.away_team, delays[0], delays[1])}</h3><time class="nums" datetime="${esc(vm.match.kickoff_utc)}">${esc(vm.kickoff)}</time></div>${score}<div class="forecast">${rest}</div><div class="strips">${strip("model", vm.modelWidths)}${strip("book", vm.bookWidths)}</div>${markets(vm, past)}</article>`;
}

function renderReport(vm, past, delays) {
  return `<tr class="match"><td class="fix">${clubs(vm.match.home_team, vm.match.away_team, delays[0], delays[1])}</td><td class="when nums"><time datetime="${esc(vm.match.kickoff_utc)}">${esc(vm.kickoff)}</time></td><td>${forecast(vm, false)}</td><td>${strip("model", vm.modelWidths)}</td><td>${strip("book", vm.bookWidths)}</td></tr><tr class="sub"><td colspan="5">${reconBlock(vm.match)}${markets(vm, past)}</td></tr>`;
}

function reportTable(days, past, delays) {
  const body = days
    .map((day) => {
      const head = past
        ? `<tr class="day" id="md-${day.matchday}"><th colspan="5"><a href="#md-${day.matchday}">Matchday ${day.matchday}</a><span class="count"> — ${day.matches.length} matches</span></th></tr>`
        : `<tr class="day" id="md-${day.matchday}"><th colspan="5">Matchday ${day.matchday}</th></tr>`;
      return head + day.matches.map((match) => renderReport(prepare(match), past, delays)).join("");
    })
    .join("");
  return `<table class="report"><thead><tr><th>Fixture</th><th>Kickoff</th><th>Score</th><th>Model</th><th>Book</th></tr></thead><tbody>${body}</tbody></table>`;
}

const LEAD = {
  weekend: `<p class="lead still">Most likely score, most likely result, and expected goals for matches still to kick off. The model is the headline. The book sits beside it when a line exists.<span class="sub">The most likely score and the most likely result can disagree. These numbers were stored before kickoff.</span></p>`,
  past: `<p class="lead still">Settled matches, predicted against actual.<span class="sub">${esc(card.note)}</span></p>`,
  how: `<p class="lead still">How the weekend numbers are made.<span class="sub">Data, a goals model, walk-forward checks, and a book column when a line exists.</span></p>`,
};

const VERSIONS = [
  {
    id: "v1",
    n: "1",
    name: "Desk",
    css: cssDesk,
    delays: ["0s", "0.22s"],
    weekend() {
      return `${LEAD.weekend}${weekendSections(renderDesk, this.delays)}`;
    },
    past() {
      return `${LEAD.past}${countsHtml()}${tilesHtml()}${pastSections(renderDesk, this.delays)}`;
    },
    how() {
      return `${LEAD.how}${methodBody({ buckets: false })}`;
    },
  },
  {
    id: "v2",
    n: "2",
    name: "Night board",
    css: cssNight,
    delays: ["0s", "0s"],
    weekend() {
      return `${LEAD.weekend}${weekendSections(renderRail, this.delays)}`;
    },
    past() {
      return `${LEAD.past}${countsHtml()}${tilesHtml()}${pastSections(renderRail, this.delays)}`;
    },
    how() {
      return `${LEAD.how}${methodBody({ buckets: false })}`;
    },
  },
  {
    id: "v3",
    n: "3",
    name: "Report",
    css: cssReport,
    delays: ["0s", "0s"],
    weekend() {
      const table = weekendDays.length ? reportTable(weekendDays, false, this.delays) : `<p class="empty">No matches still to kick off.</p>`;
      return `${LEAD.weekend}${table}`;
    },
    past() {
      return `${LEAD.past}${waffleHtml()}${countsHtml()}${tilesHtml()}${reportTable(settledFile.matchdays, true, this.delays)}`;
    },
    how() {
      return `${LEAD.how}${methodBody({ buckets: true })}`;
    },
  },
];

function shell({ css, n, name, title, active, body }) {
  const links = [
    ["weekend.html", "weekend", "Weekend"],
    ["past.html", "past", "Past"],
    ["how-it-works.html", "how", "Method"],
  ];
  const nav = links
    .map((link, index) => {
      const sep = index ? `<span class="sep"> / </span>` : "";
      const current = active === link[1] ? ` aria-current="page"` : "";
      return `${sep}<a href="${link[0]}"${current}>${link[2]}</a>`;
    })
    .join("");
  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>${esc(title)}</title>
  <link rel="stylesheet" href="../fonts/fonts.css" />
  <style>
${css()}
  </style>
</head>
<body>
  <div class="wrap">
    <header class="top">
      <h1>Premier League Prediction Engine<span>Public lab ledger / Preview ${n}, ${esc(name)}</span></h1>
      <nav aria-label="Primary">${nav}</nav>
    </header>
    <div class="rule" aria-hidden="true"></div>
    <main>
${body}
    </main>
    <footer>Entertainment and probability literacy only. Not financial advice. Affiliates off.</footer>
  </div>
</body>
</html>
`;
}

function writeVersion(version) {
  const dir = join(previewRoot, version.id);
  mkdirSync(dir, { recursive: true });
  const pages = [
    ["weekend.html", "weekend", `This weekend — Premier League Prediction Engine`, version.weekend()],
    ["past.html", "past", `Past scorecard — Premier League Prediction Engine`, version.past()],
    ["how-it-works.html", "how", `How it works — Premier League Prediction Engine`, version.how()],
  ];
  const written = [];
  for (const [file, active, title, body] of pages) {
    const html = shell({ css: version.css, n: version.n, name: version.name, title, active, body });
    scan(html, `${version.id}/${file}`);
    const path = join(dir, file);
    writeFileSync(path, html);
    written.push(path);
  }
  writeFileSync(
    join(dir, "index.html"),
    `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta http-equiv="refresh" content="0; url=weekend.html"><title>Weekend</title></head><body><p><a href="weekend.html">Weekend</a></p></body></html>\n`,
  );
  return written;
}

function scan(html, label) {
  const text = html
    .replace(/<style[\s\S]*?<\/style>/gi, " ")
    .replace(/<[^>]+>/g, " ")
    .replace(/\s+/g, " ");
  const rules = [
    [/streak/i, "streak"],
    [/\bunits\b/i, "units"],
    [/\bROI\b/, "ROI"],
    [/\bvalue\b/i, "value"],
    [/won the week/i, "won the week"],
    [/beat the book/i, "beat the book"],
    [/·/, "mid-dot"],
    [/•/, "bullet"],
    [/\bbet\b/i, "bet"],
    [/banker/i, "banker"],
    [/\block\b/i, "lock"],
    [/guaranteed/i, "guaranteed"],
    [/ACCA/, "ACCA"],
    [/sure thing/i, "sure thing"],
    [/\bedge\b/i, "edge"],
  ];
  for (const [pattern, name] of rules) {
    if (pattern.test(text)) throw new Error(`${label} contains ${name}`);
  }
  if (label.includes("past") && /beaten/i.test(text)) throw new Error(`${label} says beaten`);
  if (html.includes("<img")) throw new Error(`${label} has an image`);
}

function indexPage() {
  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <title>Desktop previews — Premier League Prediction Engine</title>
  <link rel="stylesheet" href="fonts/fonts.css" />
  <style>
    html { font-size: 112.5%; }
    body { margin: 48px auto; max-width: 40rem; padding: 0 24px; font-family: "IBM Plex Sans", "Noto Sans", sans-serif; color: #161616; background: #f3f1ec; line-height: 1.45; }
    a { color: #161616; }
    li { margin: 12px 0; }
  </style>
</head>
<body>
  <h1>Desktop previews</h1>
  <p>Three layouts of the same committed ledger. Probabilities are the stored figures. Desktop width.</p>
  <ul>
    <li><a href="v1/weekend.html">Preview 1, Desk</a>, <a href="v1/past.html">past</a>, <a href="v1/how-it-works.html">method</a></li>
    <li><a href="v2/weekend.html">Preview 2, Night board</a>, <a href="v2/past.html">past</a>, <a href="v2/how-it-works.html">method</a></li>
    <li><a href="v3/weekend.html">Preview 3, Report</a>, <a href="v3/past.html">past</a>, <a href="v3/how-it-works.html">method</a></li>
  </ul>
</body>
</html>
`;
}

const shared = `
  * { box-sizing: border-box; }
  html { font-size: 112.5%; }
  body { margin: 0; min-width: 1100px; line-height: 1.45; }
  a { color: inherit; text-decoration: none; }
  a:focus-visible { outline: 2px solid var(--model); outline-offset: 2px; }
  .nums { font-family: var(--font-mono); font-variant-numeric: tabular-nums; }
  .top { display: flex; align-items: baseline; justify-content: space-between; gap: 16px; }
  h1 { margin: 0; font-size: 1.2rem; font-weight: 700; letter-spacing: -0.02em; line-height: 1.25; }
  h1 span { display: block; margin-top: 6px; font-size: 0.9rem; font-weight: 500; letter-spacing: 0.04em; text-transform: uppercase; color: var(--ink-soft); }
  nav { font-size: 1.05rem; white-space: nowrap; }
  nav a { display: inline-flex; align-items: center; min-height: 44px; border-bottom: 1px solid transparent; }
  nav a[aria-current="page"] { border-bottom-color: var(--ink); font-weight: 600; }
  .sep { color: var(--ink-soft); }
  .rule { height: 1px; margin: 0 0 20px; background: var(--line); transform-origin: left center; animation: draw 0.8s ease-out 1; }
  .lead { max-width: 40em; margin: 0 0 28px; font-size: 1.08rem; }
  .lead .sub { display: block; margin-top: 10px; color: var(--ink-soft); font-size: 1rem; }
  h2.section { margin: 0 0 14px; font-size: 0.95rem; font-weight: 600; letter-spacing: 0.06em; text-transform: uppercase; color: var(--ink-soft); }
  h2.section a { border-bottom: none; }
  .count { font-weight: 400; letter-spacing: 0; text-transform: none; color: var(--ink-soft); }
  .club { display: inline-flex; align-items: center; gap: 8px; }
  .vs { font-weight: 500; }
  .chip { display: inline-flex; width: 36px; height: 20px; overflow: hidden; gap: 1px; border: 1px solid var(--ink); border-radius: 2px; background: var(--ink); box-shadow: inset 0 0 0 1px var(--ink); flex: 0 0 auto; transform-origin: center; animation: chip-pulse 0.9s ease both; animation-delay: var(--d, 0s); }
  .chip i { display: block; flex: 1 1 0; min-width: 0; }
  .fixture h3, .rail h3, .fix { font-size: 1.28rem; font-weight: 700; letter-spacing: -0.02em; line-height: 1.25; }
  .forecast .score { margin: 0; font-size: 1.4rem; font-weight: 700; letter-spacing: -0.02em; line-height: 1.25; }
  .xg, .result-line, .recon { margin: 6px 0 0; font-size: 1.05rem; line-height: 1.4; }
  .xg { font-weight: 600; }
  .note, .disagree, .markets, .blend { margin: 6px 0 0; font-size: 1.02rem; line-height: 1.45; color: var(--ink-soft); }
  .strip-row { display: grid; grid-template-columns: 4.6rem minmax(0, 1fr) auto; align-items: center; gap: 8px 12px; margin-top: 8px; }
  .strip-label { font-size: 0.9rem; font-weight: 600; letter-spacing: 0.04em; text-transform: uppercase; color: var(--ink-soft); }
  .strip-label.model { color: var(--model); }
  .bar { display: flex; height: 1.7rem; overflow: hidden; border-radius: 2px; background: var(--paper-2); }
  .model-bar { outline: 1px solid color-mix(in srgb, var(--model) 35%, transparent); }
  .seg { display: flex; align-items: center; justify-content: center; min-width: 0; color: #f7f5f0; font-family: var(--font-mono); font-size: 0.85rem; font-variant-numeric: tabular-nums; }
  .hd-a { min-width: 11em; color: var(--ink-soft); font-size: 0.95rem; text-align: right; white-space: nowrap; }
  .no-book, .empty-copy { margin: 8px 0 0; color: var(--ink-soft); font-size: 1rem; }
  .outcome { display: flex; flex-wrap: wrap; align-items: baseline; gap: 8px 10px; margin: 12px 0 0; font-size: 1.05rem; }
  .actual { font-size: 1.2rem; font-weight: 700; letter-spacing: -0.02em; }
  .calls { color: var(--ink-soft); }
  .stamp { display: inline-block; padding: 3px 8px; border: 1px solid var(--line); border-radius: 2px; color: var(--ink-soft); font-size: 0.85rem; font-weight: 600; letter-spacing: 0.05em; text-transform: uppercase; }
  .num { display: block; margin-bottom: 4px; font-size: 1.65rem; font-weight: 700; letter-spacing: -0.03em; line-height: 1.15; color: var(--ink); }
  .detail { display: block; margin-top: 6px; color: var(--ink-soft); font-size: 1rem; line-height: 1.45; }
  .explain { max-width: 40em; margin: 0 0 16px; font-size: 1.05rem; line-height: 1.45; }
  .count-row, .tiles { display: grid; gap: 4px 20px; margin: 0 0 32px; padding: 0; list-style: none; }
  .count-row { grid-template-columns: repeat(4, minmax(0, 1fr)); }
  .tiles { grid-template-columns: 1fr 1fr; }
  .count-row li, .tiles li { padding: 12px 0 10px; border-top: 1px solid var(--line-soft); font-size: 1.05rem; line-height: 1.4; }
  .slate { margin-bottom: 28px; }
  footer { margin-top: 20px; padding-top: 16px; border-top: 1px solid var(--line); color: var(--ink-soft); font-size: 1rem; }
  .peeks { display: flex; flex-wrap: wrap; gap: 20px 36px; margin: 0 0 32px; }
  .peek { margin: 0; }
  .peek strong { display: block; color: var(--ink); font-size: 1.85rem; font-weight: 700; letter-spacing: -0.03em; line-height: 1.1; }
  .peek span { display: block; max-width: 16em; margin-top: 6px; color: var(--ink-soft); font-family: var(--font-sans); font-size: 1.02rem; line-height: 1.35; }
  .slide { max-width: 38em; margin-bottom: 28px; }
  .slide p, .slide li { margin: 0 0 10px; font-size: 1.08rem; line-height: 1.5; }
  .slide ul { margin: 0; padding-left: 1.2em; }
  .flow { display: flex; flex-wrap: wrap; align-items: baseline; gap: 6px 10px; margin: 0 0 8px; font-size: 1.12rem; font-weight: 600; animation: settle 0.6s ease-out 1; }
  .arrow, .flow-note { color: var(--ink-soft); font-weight: 400; }
  .flow-note { margin: 0; font-size: 1.05rem; }
  .depth { max-width: 38em; margin-top: 12px; }
  .depth summary { display: flex; align-items: center; min-height: 44px; padding: 0 12px; border: 1px solid var(--line); border-radius: 3px; background: var(--paper-2); font-size: 1rem; font-weight: 600; letter-spacing: 0.04em; text-transform: uppercase; cursor: pointer; }
  .depth-body { margin-top: 8px; padding: 12px; border: 1px solid var(--line-soft); border-radius: 3px; color: var(--ink-soft); font-size: 1.05rem; line-height: 1.5; }
  .empty { color: var(--ink-soft); font-size: 1.02rem; }
  @keyframes draw { from { transform: scaleX(0); } to { transform: scaleX(1); } }
  @keyframes chip-pulse { 0%, 100% { transform: none; } 45% { transform: scale(1.16, 1.4); } 72% { transform: scale(0.96, 0.88); } }
  @keyframes settle { from { opacity: 0; transform: translateY(8px); } to { opacity: 1; transform: none; } }
  @media (prefers-reduced-motion: reduce) {
    *, *::before, *::after { animation: none !important; transition: none !important; }
  }
`;

function cssDesk() {
  return `:root {
    --paper: #f3f1ec; --paper-2: #ebe7df; --ink: #161616; --ink-soft: #5a5a55;
    --line: #cfc9bc; --line-soft: #ddd7cb; --model: #1f6b4a;
    --font-sans: "IBM Plex Sans", "Noto Sans", sans-serif;
    --font-mono: "IBM Plex Mono", "JetBrains Mono", ui-monospace, monospace;
    color-scheme: light;
  }
  body { font-family: var(--font-sans); color: var(--ink); background: radial-gradient(ellipse 90% 50% at 50% -10%, #ddd8ce 0%, transparent 55%), linear-gradient(180deg, #e4e0d6 0%, var(--paper) 28%, #ebe8e1 100%); }
  .wrap { max-width: 1128px; margin: 28px auto 64px; padding: 28px 32px 36px; background: var(--paper); border: 1px solid var(--line); border-radius: 3px; box-shadow: 0 1px 0 rgba(22, 22, 22, 0.04); }
  .match { display: grid; grid-template-columns: 340px minmax(0, 1fr); gap: 8px 28px; padding: 18px 0 20px; border-top: 1px solid var(--line-soft); }
  .match:last-child { border-bottom: 1px solid var(--line-soft); }
  .fixture time { display: block; margin-top: 8px; color: var(--ink-soft); font-size: 1rem; }
  .model-bar .seg.home { background: var(--model); }
  .model-bar .seg.draw { background: color-mix(in srgb, var(--model) 45%, #c8d9cf); color: var(--ink); }
  .model-bar .seg.away { background: color-mix(in srgb, var(--model) 70%, #1a1a18); }
  .book-bar .seg.home { background: #3a3936; }
  .book-bar .seg.draw { background: #b8b3a8; color: var(--ink); }
  .book-bar .seg.away { background: #7a756c; }
  ${shared}`;
}

function cssNight() {
  return `:root {
    --paper: #141613; --paper-2: #1e211c; --ink: #f4f1ea; --ink-soft: #b7b2a6;
    --line: #3a3d36; --line-soft: #2c2f2a; --model: #9ddec0;
    --font-sans: "Barlow", "Noto Sans", sans-serif;
    --font-display: "Barlow Condensed", "Barlow", sans-serif;
    --font-mono: "IBM Plex Mono", "JetBrains Mono", ui-monospace, monospace;
    color-scheme: dark;
  }
  body { font-family: var(--font-sans); color: var(--ink); background: #0c0d0b; }
  .wrap { max-width: 1240px; margin: 0 auto; padding: 32px 40px 72px; }
  .rail { position: relative; overflow: hidden; padding: 22px 0 24px; border-top: 1px solid var(--line); }
  .rail:last-child { border-bottom: 1px solid var(--line); }
  .rail::after { content: ""; position: absolute; top: 0; bottom: 0; left: 0; width: 24%; background: linear-gradient(90deg, transparent, rgba(244, 241, 234, 0.07), transparent); animation: scan 1.35s ease-out 1; pointer-events: none; }
  .rail-top { display: flex; align-items: baseline; justify-content: space-between; gap: 16px; }
  .rail h3 { margin: 0; font-family: var(--font-display); font-size: 2.5rem; font-weight: 700; letter-spacing: 0.01em; line-height: 1; }
  .rail time { color: var(--ink-soft); font-size: 1rem; }
  .rail .score { display: flex; flex-wrap: wrap; align-items: baseline; gap: 8px 14px; margin: 14px 0 0; }
  .kicker { font-size: 0.95rem; font-weight: 600; letter-spacing: 0.06em; text-transform: uppercase; color: var(--ink-soft); }
  .big { font-size: 2.6rem; font-weight: 500; letter-spacing: -0.04em; line-height: 1; color: var(--ink); }
  .pct { font-size: 1.2rem; color: var(--ink-soft); }
  .strips { margin-top: 8px; }
  .model-bar .seg.home { background: #1f7a52; }
  .model-bar .seg.draw { background: #d5e6dc; color: #161616; }
  .model-bar .seg.away { background: #124832; }
  .book-bar .seg.home { background: #6e6a63; }
  .book-bar .seg.draw { background: #d9d3c7; color: #161616; }
  .book-bar .seg.away { background: #9c968c; }
  .num { color: var(--ink); }
  .tiles .gap { grid-column: 1 / -1; }
  .tiles .gap .num { font-size: 2.6rem; }
  @keyframes scan { from { transform: translateX(-130%); } to { transform: translateX(520%); } }
  ${shared}`;
}

function cssReport() {
  return `:root {
    --paper: #e7ebf0; --paper-2: #f7f8fa; --ink: #14181f; --ink-soft: #4e5663;
    --line: #c5ccd6; --line-soft: #d5dbe3; --model: #1a4f86;
    --font-sans: "Schibsted Grotesk", "Noto Sans", sans-serif;
    --font-mono: "IBM Plex Mono", "JetBrains Mono", ui-monospace, monospace;
    color-scheme: light;
  }
  body { font-family: var(--font-sans); color: var(--ink); background: var(--paper); }
  .wrap { max-width: 1280px; margin: 0 auto; padding: 28px 36px 64px; }
  ${shared}
  .rule { height: 3px; background: var(--model); }
  table.report { width: 100%; border-collapse: collapse; table-layout: fixed; }
  table.report col.fixture { width: 22%; }
  table.report th, table.report td { padding: 12px 10px; border-bottom: 1px solid var(--line-soft); vertical-align: top; text-align: left; font-weight: 400; }
  table.report thead th { position: sticky; top: 0; background: var(--paper); font-size: 0.9rem; font-weight: 600; letter-spacing: 0.06em; text-transform: uppercase; color: var(--ink-soft); }
  table.report thead th:nth-child(1) { width: 20%; }
  table.report thead th:nth-child(2) { width: 12%; }
  table.report thead th:nth-child(3) { width: 32%; }
  table.report thead th:nth-child(4),
  table.report thead th:nth-child(5) { width: 18%; }
  tr.day th { padding-top: 22px; font-size: 0.95rem; font-weight: 600; letter-spacing: 0.06em; text-transform: uppercase; color: var(--ink-soft); }
  tr.sub td { padding-top: 0; color: var(--ink-soft); }
  .fix { font-size: 1.15rem; font-weight: 700; }
  .when { color: var(--ink-soft); font-size: 1rem; white-space: normal; }
  .strip-row { grid-template-columns: 1fr; gap: 4px; min-width: 0; }
  .hd-a { min-width: 0; text-align: left; white-space: normal; }
  .bar { width: 100%; }
  .model-bar .seg.home { background: #1a4f86; }
  .model-bar .seg.draw { background: #d5deea; color: var(--ink); }
  .model-bar .seg.away { background: #16385f; }
  .book-bar .seg.home { background: #3a3936; }
  .book-bar .seg.draw { background: #c4bfb4; color: var(--ink); }
  .book-bar .seg.away { background: #6e6a62; }
  .cells { display: flex; flex-wrap: wrap; gap: 8px; margin: 0 0 8px; }
  .cell { display: flex; flex-direction: column; align-items: center; gap: 4px; width: 52px; color: var(--ink-soft); font-size: 0.85rem; }
  .cell i { display: block; width: 28px; height: 28px; border: 1px solid var(--ink); border-radius: 2px; }
  .cell.is-hit i { background: var(--ink); }
  .caption { margin: 0 0 28px; color: var(--ink-soft); font-size: 1rem; }
  .buckets svg { display: block; width: min(440px, 100%); height: auto; margin: 0 0 12px; }
  .buckets .guide { stroke: var(--line); stroke-width: 1; }
  .buckets circle { fill: var(--ink); }
  .buckets table { width: 100%; max-width: 40em; border-collapse: collapse; margin: 0 0 8px; }
  .buckets caption { caption-side: bottom; padding-top: 8px; text-align: left; }
  .buckets th, .buckets td { padding: 8px 10px 8px 0; border-bottom: 1px solid var(--line-soft); font-size: 1rem; text-align: left; }
  .buckets th { font-size: 0.9rem; font-weight: 600; letter-spacing: 0.04em; text-transform: uppercase; color: var(--ink-soft); }
  @keyframes chip-pulse { 0%, 100% { transform: none; } 50% { transform: scaleX(1.28); } }
`;
}

const written = VERSIONS.flatMap(writeVersion);
writeFileSync(join(previewRoot, "index.html"), indexPage());
console.log(`as of ${new Date(nowMs).toISOString()}`);
console.log(`weekend matches ${weekendDays.reduce((n, day) => n + day.matches.length, 0)}`);
for (const path of written) console.log(path);
