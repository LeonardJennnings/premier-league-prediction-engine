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
  bookStripLabel,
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
  kickedOffWithoutScore,
  overUnderSummary,
  publishBookGaps,
  resultHitSummary,
  runningBookGap,
  scoreOutcome,
  visibleUpcoming,
} from "../src/lib/ledger.ts";
import { buildWaffle, homeOutcomeBuckets, pctWidths, properScores } from "../src/lib/metrics.ts";
import { cellsForMatch } from "../src/lib/score-table.ts";

const webRoot = join(dirname(fileURLToPath(import.meta.url)), "..");
const previewRoot = join(webRoot, "preview");
const upcoming = JSON.parse(readFileSync(join(webRoot, "src/data/ledger-upcoming.json"), "utf8"));
const settledFile = JSON.parse(readFileSync(join(webRoot, "src/data/ledger-settled.json"), "utf8"));
const card = JSON.parse(readFileSync(join(webRoot, "src/data/ledger-scorecard.json"), "utf8"));

const nowMs = Date.now();
const settledMatches = flattenMatches(settledFile.matchdays);
const settledIds = settledMatches.map((match) => match.match_id);
const weekendDays = visibleUpcoming(upcoming, nowMs, settledIds);
const predictions = settledMatches.map(asPrediction);
const exact = exactScoreSummary(settledMatches, cellsForMatch);
const results = resultHitSummary(settledMatches);
const totals = overUnderSummary(settledMatches);
const both = bothTeamsSummary(settledMatches);
const running = runningBookGap(settledMatches);
const publishes = publishBookGaps(settledMatches);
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
  if (exact.hits !== 0 || exact.match_count !== 11) throw new Error(`exact score drifted: ${exact.hits} of ${exact.match_count}`);
  if (results.hits !== 11 || results.match_count !== 21) throw new Error("result hits drifted");
  if (formatNat(card.home_draw_away.model_log_loss) !== "1.057") throw new Error("1X2 log loss drifted");
  if (brierText !== "0.214") throw new Error(`Brier drifted: ${brierText}`);
  if (hitText !== "11 of 21") throw new Error(`hit text drifted: ${hitText}`);
  if (formatNat(card.goal_error.mean_absolute_error) !== "1.873") throw new Error("goal error drifted");
  if (publishes.length !== 2) throw new Error(`publishes drifted: ${publishes.length}`);
  if (publishes[0].matchday !== 11 || publishes[0].match_count !== 10 || formatNat(publishes[0].gap) !== "-0.103") {
    throw new Error("matchday 11 publish drifted");
  }
  if (publishes[1].matchday !== 12 || publishes[1].match_count !== 10 || formatNat(publishes[1].gap) !== "-0.035") {
    throw new Error("matchday 12 publish drifted");
  }
  const gridRows = callRows();
  if (gridRows.length !== 2) throw new Error("result grid has an extra row");
  const [, resultCalls] = gridRows[0];
  const [, scoreCalls] = gridRows[1];
  const hitsOf = (calls) => calls.filter((mark) => mark === "hit").length;
  const missingOf = (calls) => calls.filter((mark) => mark === "none").length;
  if (hitsOf(resultCalls) !== 11 || resultCalls.length !== 21 || missingOf(resultCalls) !== 0) {
    throw new Error("result grid drifted");
  }
  if (scoreCalls.length !== resultCalls.length || hitsOf(scoreCalls) !== 0 || missingOf(scoreCalls) !== 10) {
    throw new Error(`score grid drifted: ${hitsOf(scoreCalls)} hits, ${missingOf(scoreCalls)} not stored, ${scoreCalls.length} columns`);
  }
  if (scoreCalls.slice(0, 10).some((mark) => mark !== "none") || scoreCalls.slice(10).some((mark) => mark === "none")) {
    throw new Error("exact-score columns shifted");
  }
  const grid = callGrid();
  if (/Stored calls|Same size|Both teams to score|Over 2\.5/.test(grid)) throw new Error("past grid kept a removed row");
  if (!grid.includes("No score stored")) throw new Error("past grid has no third mark");
  const record = recordBlock();
  const rangeAt = record.indexOf("the range includes zero");
  const gapAt = record.indexOf(`>${formatNat(card.book_comparison.gap_model_minus_closing)}<`);
  if (rangeAt < 0 || gapAt < rangeAt) throw new Error("the range does not lead the point estimate");
  if (!record.includes("2 publishes") || !record.includes(formatNat(publishes[0].gap)) || !record.includes(formatNat(publishes[1].gap))) {
    throw new Error("the point estimate is not split by the two publishes");
  }
  console.log(`calls result ${hitsOf(resultCalls)} of ${resultCalls.length}, exact ${hitsOf(scoreCalls)} of ${scoreCalls.length - missingOf(scoreCalls)}, ${missingOf(scoreCalls)} not stored`);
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
    grade: gradeMatch(match, cellsForMatch(match)),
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

const RESULT_SCORE_LABEL = {
  Home: "Most likely home score",
  Draw: "Most likely draw",
  Away: "Most likely away score",
};

function scoreSentence(grade) {
  if (grade.resultScoreText && grade.resultScoreLabel) {
    return `<p class="score under">${esc(grade.resultScoreLabel)} ${esc(grade.resultScoreText)} <span class="nums">(${esc(grade.resultScorePct)})</span></p>`;
  }
  if (!grade.scoreText) return `<p class="score under missing">No predicted score stored</p>`;
  return "";
}

function storedSentence(grade) {
  if (!grade.scoreText) return "";
  return `<p class="stored">Most likely score ${esc(grade.scoreText)} <span class="nums">(${esc(grade.scorePct)})</span></p>`;
}

function resultSentence(grade, rank) {
  const cls = rank === "hero" ? "result-line hero" : "result-line";
  if (grade.closeCall) {
    const text = grade.closeCall
      .map((row, index) => {
        const piece = `${esc(row.name)} <span class="nums">${esc(row.pct)}</span>`;
        if (index === 0) return piece;
        if (index === grade.closeCall.length - 1) return ` and ${piece}`;
        return `, ${piece}`;
      })
      .join("");
    return `<p class="${cls}">${text}</p>`;
  }
  return `<p class="${cls}">Most likely result ${esc(grade.resultName)} <span class="nums">(${esc(grade.resultPct)})</span></p>`;
}

function underScore(grade) {
  const parts = [];
  if (grade.expectedGoals) parts.push(`<p class="xg">Expected goals ${esc(grade.expectedGoals)}</p>`);
  if (grade.omittedReason) parts.push(`<p class="note">${esc(grade.omittedReason)}</p>`);
  if (grade.disagree) {
    parts.push(`<p class="disagree">The most likely score and the most likely result are not the same outcome.</p>`);
  }
  return parts.join("");
}

function rowForecast(vm, past) {
  const { grade } = vm;
  const played = past && grade.actualText;
  const actual = played ? `<p class="actual-line">Actual ${esc(grade.actualText)}</p>` : "";
  const result = resultSentence(grade, past ? "under" : "hero");
  return `<div class="forecast">${actual}${result}${scoreSentence(grade)}${storedSentence(grade)}${underScore(grade)}</div>`;
}

function segments(widths) {
  return ["home", "draw", "away"]
    .map((key) => `<span class="seg ${key}" style="width:${widths[key]}%"></span>`)
    .join("");
}

function strip(kind, widths, bookKind) {
  const label = kind === "model" ? "Model" : bookStripLabel(bookKind);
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

function marketsLine(vm) {
  const pred = vm.pred;
  const finite = (n) => n != null && !Number.isNaN(n);
  const bits = [
    `Both teams to score ${pctLabel(pred.p_btts_yes)}`,
    `Over 2.5 goals ${pctLabel(pred.p_over_25)}`,
  ];
  if (finite(pred.book_p_over_25)) bits.push(`Book over 2.5 goals ${pctLabel(pred.book_p_over_25)}`);
  const source = pred.book_source ? `<p class="source">${esc(pred.book_source)}</p>` : "";
  return `<p class="markets nums">${esc(bits.join(" / "))}</p>${source}`;
}

function quietCalls(vm) {
  const { match, grade } = vm;
  const lines = [`<p class="quiet">${esc(statusLabel(match.status))}</p>`];
  if (grade.actualText) {
    if (grade.resultCall === "hit") lines.push(`<p class="quiet">Result hit</p>`);
    if (grade.resultCall === "miss") lines.push(`<p class="quiet">Result miss</p>`);
    if (grade.exact === "hit") lines.push(`<p class="quiet">Exact score hit</p>`);
    if (grade.exact === "miss") lines.push(`<p class="quiet">Exact score miss</p>`);
    if (grade.exact === "not stored") lines.push(`<p class="quiet">Exact score not stored</p>`);
  } else if (match.status === "pending") {
    lines.push(`<p class="quiet">No score yet</p>`);
  }
  return lines.join("");
}

function bookQuiet(vm) {
  return `${reconBlock(vm.match)}${blendLine(vm.match)}`;
}

function underRow(vm, past) {
  const waiting =
    !past && kickedOffWithoutScore(vm.match, nowMs)
      ? `<p class="outcome"><span class="actual">Kicked off, no score yet</span></p>`
      : "";
  return `${marketsLine(vm)}${waiting}${past ? quietCalls(vm) : ""}`;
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
      detail: `Closing book ${formatNat(totals.closing_book_log_loss)} on ${totals.closing_book_match_count} matches. Opening prices and league averages are not on this scorecard yet.`,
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
  ["s1", "What you are looking at", [
    "Weekend probabilities for Premier League matches: home, draw, and away, with the book beside the model when a line exists.",
    "This is a public lab ledger, not a tip sheet.",
  ]],
  ["s2", "Data", [
    "Historical results and closing odds come from football-data.co.uk. Upcoming fixtures come from football-data.org.",
    "When that free book file has no Premier League rows, the book column stays empty.",
  ]],
  ["s3", "Goals model", [
    "A goals model produces a scoreline grid. Home, draw, and away are the sums of that table.",
    "The most likely score is the cell with the largest probability. The most likely result is the largest of home, draw, and away. The two can disagree.",
    "Both teams to score, and over and under 2.5, are other sums of the same table.",
    "Matchday 11, published on 17 Nov 2026, keeps the probabilities from that day. It has no predicted score, because none was stored then.",
  ]],
  ["s4", "Walk-forward", [
    "Training uses only what was knowable before each week. The next week is scored cold.",
    "Publish writes a row once. The ledger is in git. The browser never fits the model.",
  ]],
  ["s5", "Calibration", [
    "When the page says about 40%, that outcome should happen about that often over many matches.",
    "The separate home, draw, and away calibration is not applied to rows taken from the score table.",
  ]],
  ["s6", "Model and the book", [
    "De-vig means the bookmaker margin is removed, so home, draw, and away sum to 100% and sit on the same scale as the model.",
  ]],
];

function methodBody() {
  const slides = METHOD.map(([id, title, paragraphs]) => {
    const body = paragraphs
      .map((text) => `<p class="${text.startsWith("Matchday 11") ? "quiet" : ""}">${text}</p>`)
      .join("");
    return `<section class="slide still" aria-labelledby="${id}"><h2 class="section" id="${id}">${title}</h2>${body}</section>`;
  }).join("");
  const claims = `<section class="slide claims still" aria-labelledby="s7"><h2 class="section" id="s7">What we do not claim</h2><ul><li>There are no sure things, bankers, or accumulator theatre.</li><li>There is no affiliate link and no control that asks anyone to act.</li><li>Beating the closing book is not required to ship.</li><li>Entertainment and probability literacy only. Not financial advice.</li></ul></section>`;
  const diagram = `<section class="slide diagram" aria-label="Data to publish flow"><p class="flow" role="img" aria-label="Data, goals model, grid to markets, publish once"><span>Data</span><span class="arrow" aria-hidden="true">→</span><span>Goals model</span><span class="arrow" aria-hidden="true">→</span><span>Grid to markets</span><span class="arrow" aria-hidden="true">→</span><span>Publish once</span></p><p class="flow-note">Ledger in git. The browser never fits the model.</p></section>`;
  const captions = `<p class="caption">Mean Brier, home, draw, or away, ${esc(brierText)}.</p><p class="caption">Correct result ${esc(hitText)}.</p>`;
  return `<p class="method-fact">How the weekend numbers are made.</p>${slides}${claims}${diagram}${captions}`;
}

function publishSentence() {
  if (!publishes.length) return "No settled match has a closing price yet.";
  const word = publishes.length === 1 ? "publish" : "publishes";
  const parts = publishes.map((row) => {
    const name = row.matchday == null ? "A publish across more than one matchday" : `Matchday ${row.matchday}`;
    return `${name} is ${formatNat(row.gap)} over ${row.match_count} matches`;
  });
  return `${publishes.length} ${word}. ${parts.join(". ")}.`;
}

function recordBlock() {
  const book = card.book_comparison;
  const printed = exact.mean_printed_probability == null ? "not available" : pctLabel(exact.mean_printed_probability);
  const points = running
    .map((point) => `After matchday ${point.matchday}, ${formatNat(point.gap)} over ${point.match_count} matches.`)
    .join(" ");
  return `<section class="record" aria-label="Short record"><p class="range-lead">${esc(rangeSentence())}</p><p class="gap-num nums">${esc(formatNat(book.gap_model_minus_closing))}</p><p class="gap-name">Model minus closing book, ${book.match_count} matches.</p><p>${esc(publishSentence())}</p><p class="fact">This is a small number of matches, and a week cannot show skill.</p><p>Model ${esc(formatNat(book.model_log_loss))}. Closing book ${esc(formatNat(book.closing_book_log_loss))}.</p><p>This ${book.match_count}-match gap is descriptive. A range on fewer than 380 settled matches is descriptive.</p><p>Those closing lines were captured after kickoff from the season file. Opening prices are not on this scorecard yet. League averages are not on this scorecard yet.</p></section><section class="quiet-record"><p>Log loss is lower when more probability sat on the outcome that happened. Every figure names how many matches it uses. Postponed and void matches stay in the list and out of these averages.</p><p>Home, draw, or away log loss ${esc(formatNat(card.home_draw_away.model_log_loss))}, ${card.home_draw_away.match_count} matches.</p><p>Exact score ${exact.hits} of ${exact.match_count}. Always saying 1-1 would have hit ${exact.always_1_1_hits} of the same ${exact.match_count}. Average probability printed: ${esc(printed)}. Matchday 11 has no stored predicted score, so it is not in this count.</p><p>Correct result ${results.hits} of ${results.match_count}.</p><p>Goal error ${esc(formatNat(card.goal_error.mean_absolute_error))}, ${card.goal_error.match_count} matches.</p><p>${card.counts.settled} settled. ${card.counts.pending} pending.</p><p>No settled match has both scoreline log losses yet. A missing price is left out.</p><p>The running gap to the closing book is never restarted. Each point names the matchday and the match count so far. ${points}</p></section>`;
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
      return `<section class="slate" aria-labelledby="md-${day.matchday}"><h2 class="section" id="md-${day.matchday}"><a href="matchday-${day.matchday}.html">Matchday ${day.matchday}</a></h2><div class="matches">${rows}</div></section>`;
    })
    .join("");
}

function fixtureBlock(vm, delays) {
  return `<div class="fixture"><h3>${clubs(vm.match.home_team, vm.match.away_team, delays[0], delays[1])}</h3><time class="nums" datetime="${esc(vm.match.kickoff_utc)}">${esc(vm.kickoff)}</time></div>`;
}

function renderDesk(vm, past, delays) {
  const body = `<div class="body">${rowForecast(vm, past)}${strip("model", vm.modelWidths)}${strip("book", vm.bookWidths, vm.match.book?.kind)}${bookQuiet(vm)}${underRow(vm, past)}</div>`;
  return `<article class="match">${fixtureBlock(vm, delays)}${body}</article>`;
}

function callMark(value) {
  if (value === "hit" || value === "miss") return value;
  return "none";
}

function callRows() {
  const played = settledMatches.filter(
    (match) => match.status === "settled" && match.home_goals != null && match.away_goals != null,
  );
  const result = [];
  const score = [];
  for (const match of played) {
    const grade = gradeMatch(match, cellsForMatch(match));
    result.push(callMark(grade.resultCall));
    score.push(callMark(grade.exact === "not stored" ? "none" : grade.exact));
  }
  return [
    ["Result", result],
    ["Exact score", score],
  ];
}

function callGrid() {
  const rows = callRows()
    .map(([label, calls]) => {
      const hits = calls.filter((mark) => mark === "hit").length;
      const missing = calls.filter((mark) => mark === "none").length;
      const graded = calls.length - missing;
      const count = missing ? `${hits} of ${graded}, ${missing} not stored` : `${hits} of ${calls.length}`;
      const marks = calls
        .map((mark) => `<i class="mark is-${mark}"></i>`)
        .join("");
      return `<div class="grade-row"><span class="grade-label">${label}</span><span class="nums">${count}</span><span class="marks" aria-hidden="true">${marks}</span></div>`;
    })
    .join("");
  return `<section class="grade" aria-label="Results">${rows}<p class="grade-key"><i class="mark is-hit" aria-hidden="true"></i> Hit. <i class="mark is-miss" aria-hidden="true"></i> Miss. <i class="mark is-none" aria-hidden="true"></i> No score stored.</p></section>`;
}

const LEAD = {
  weekend: `<p class="lead still">Matches still to kick off.<span class="sub">These numbers were stored before kickoff.</span></p>`,
  past: `<p class="lead still">Settled matches, predicted against actual.</p>`,
};

const VERSIONS = [
  {
    id: "v1",
    n: "1",
    name: "Desk",
    css: cssDesk,
    render: renderDesk,
    delays: ["0s", "0.22s"],
    weekend() {
      return `${LEAD.weekend}${weekendSections(renderDesk, this.delays)}`;
    },
    past() {
      return `${callGrid()}${LEAD.past}${recordBlock()}${pastSections(renderDesk, this.delays)}`;
    },
    how() {
      return methodBody();
    },
  },
];

function shell({ css, n, title, active, body }) {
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
      <h1>Premier League Prediction Engine<span>Public lab ledger</span></h1>
      <div class="end">
        <p class="preview-mark">Preview ${n}</p>
        <nav aria-label="Primary">${nav}</nav>
      </div>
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
  for (const day of settledFile.matchdays) {
    const rows = day.matches.map((match) => version.render(prepare(match), true, version.delays)).join("");
    const slate = `<section class="slate"><div class="matches">${rows}</div></section>`;
    const body = `<p class="lead still">Matchday ${day.matchday}, predicted against actual.<span class="sub">${day.matches.length} matches. A Monday game stays with this round.</span></p><p class="back"><a href="past.html">All matchdays</a></p>${slate}`;
    const file = `matchday-${day.matchday}.html`;
    const html = shell({ css: version.css, n: version.n, title: `Matchday ${day.matchday} — Premier League Prediction Engine`, active: "past", body });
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
    [/\block\b/i, "lock"],
    [/guaranteed/i, "guaranteed"],
    [/ACCA/, "ACCA"],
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
  <h1>Desk</h1>
  <p>The numbers are the stored figures.</p>
  <ul>
    <li><a href="v1/weekend.html">Weekend</a>, <a href="v1/past.html">past</a>, <a href="v1/how-it-works.html">method</a></li>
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
  .top { display: flex; align-items: flex-start; justify-content: space-between; gap: 16px; }
  .end { display: flex; flex-direction: column; align-items: flex-end; }
  .preview-mark { margin: 0; font-size: 0.9rem; font-weight: 500; letter-spacing: 0.04em; text-transform: uppercase; color: var(--ink-soft); }
  h1 { margin: 0; font-size: 1.2rem; font-weight: 700; letter-spacing: -0.02em; line-height: 1.25; }
  h1 span { display: block; margin-top: 6px; font-size: 0.9rem; font-weight: 500; letter-spacing: 0.04em; text-transform: uppercase; color: var(--ink-soft); }
  nav { font-size: 1.05rem; white-space: nowrap; }
  nav a { display: inline-flex; align-items: center; min-height: 44px; border-bottom: 1px solid transparent; }
  nav a[aria-current="page"] { border-bottom-color: var(--ink); font-weight: 600; }
  .sep { color: var(--ink-soft); }
  .rule { height: 1px; margin: 0 0 20px; background: var(--line); transform-origin: left center; animation: draw 0.8s ease-out 1; }
  .lead { max-width: 38em; margin: 0 0 28px; font-size: 1.08rem; line-height: 1.45; }
  .grade { margin: 0 0 32px; }
  .grade-row { display: grid; grid-template-columns: 14rem auto; justify-content: start; align-items: baseline; gap: 4px 16px; margin-top: 16px; }
  .grade-label { font-size: 1.15rem; font-weight: 600; }
  .grade-row .nums { font-size: 1.05rem; color: var(--ink-soft); }
  .marks { grid-column: 1 / -1; display: flex; flex-wrap: nowrap; gap: 4px; }
  .mark { display: inline-block; width: 28px; height: 28px; border-radius: 2px; flex: 0 0 auto; }
  .mark.is-hit { background: var(--ink); }
  .mark.is-miss { background: #b7ad9e; }
  .mark.is-none { background: transparent; box-shadow: inset 0 0 0 1.5px #8a8175; }
  .grade-key { margin: 14px 0 0; color: var(--ink-soft); font-size: 1rem; }
  .grade-key .mark { width: 14px; height: 14px; margin: 0 6px 0 0; vertical-align: -2px; }
  .grade-key .mark.is-miss, .grade-key .mark.is-none { margin-left: 14px; }
  .lead .sub { display: block; margin-top: 10px; color: var(--ink-soft); font-size: 1rem; }
  h2.section { margin: 0 0 14px; font-size: 0.95rem; font-weight: 600; letter-spacing: 0.06em; text-transform: uppercase; color: var(--ink-soft); }
  h2.section a { border-bottom: none; }
  .count { font-weight: 400; letter-spacing: 0; text-transform: none; color: var(--ink-soft); }
  .club { display: inline-flex; align-items: center; gap: 8px; }
  .vs { font-weight: 500; }
  .chip { display: inline-flex; width: 36px; height: 20px; overflow: hidden; gap: 1px; border: 1px solid var(--ink); border-radius: 2px; background: var(--ink); box-shadow: inset 0 0 0 1px var(--ink); flex: 0 0 auto; transform-origin: center; animation: chip-pulse 0.9s ease both; animation-delay: var(--d, 0s); }
  .chip i { display: block; flex: 1 1 0; min-width: 0; }
  .fixture h3, .fix { font-size: 1.28rem; font-weight: 700; letter-spacing: -0.02em; line-height: 1.25; }
  .forecast .score { margin: 0; font-size: 1.75rem; font-weight: 700; letter-spacing: -0.02em; line-height: 1.2; font-variant-numeric: tabular-nums; }
  .forecast .score .nums { font-size: 1.3rem; font-weight: 500; }
  .forecast .score.under { margin-top: 8px; font-size: 1.15rem; font-weight: 600; }
  .forecast .score.under .nums { font-size: 1.05rem; }
  .forecast .score.missing { font-size: 1.28rem; line-height: 1.25; }
  .actual-line { margin: 0 0 8px; font-size: 1.28rem; font-weight: 700; letter-spacing: -0.02em; line-height: 1.25; font-variant-numeric: tabular-nums; }
  .xg, .actual { font-variant-numeric: tabular-nums; }
  .result-line { margin: 8px 0 0; font-size: 1.15rem; font-weight: 600; line-height: 1.35; }
  .result-line.hero { margin: 0; font-size: 1.85rem; font-weight: 700; letter-spacing: -0.02em; line-height: 1.15; }
  .result-line.hero .nums { font-size: 1.35rem; font-weight: 500; }
  .xg { margin: 8px 0 0; font-size: 1.05rem; font-weight: 500; line-height: 1.4; }
  .recon { margin: 10px 0 0; font-size: 1rem; font-weight: 400; line-height: 1.4; color: var(--ink-soft); }
  .note, .disagree, .markets, .blend, .source, .quiet, .stored { margin: 6px 0 0; font-size: 1rem; line-height: 1.45; color: var(--ink-soft); }
  .method-fact { margin: 0 0 28px; max-width: 16em; font-size: 2.05rem; font-weight: 700; letter-spacing: -0.03em; line-height: 1.15; }
  .record { margin: 0 0 20px; }
  .record .range-lead { margin: 0 0 14px; max-width: 16em; font-size: 2.05rem; font-weight: 700; letter-spacing: -0.03em; line-height: 1.15; }
  .record .fact { margin: 0 0 12px; max-width: 28em; color: var(--ink-soft); font-size: 1.08rem; font-weight: 400; line-height: 1.4; }
  .record .gap-num { margin: 0; font-size: 2.15rem; font-weight: 700; letter-spacing: -0.03em; line-height: 1; }
  .record .gap-name { margin: 6px 0 14px; max-width: 36em; font-size: 1.05rem; font-weight: 500; letter-spacing: 0; line-height: 1.35; }
  .record p { max-width: 40em; margin: 0 0 8px; font-size: 1.05rem; }
  .quiet-record { margin: 0 0 36px; }
  .quiet-record p, .caption, .back { max-width: 40em; margin: 0 0 8px; color: var(--ink-soft); font-size: 1rem; line-height: 1.45; }
  .back { margin-bottom: 20px; }
  .back a { border-bottom: 1px solid var(--line); }
  .slide h2.section { margin-bottom: 8px; color: var(--ink); font-size: 1.35rem; font-weight: 700; letter-spacing: -0.02em; text-transform: none; }
  .strip-row { display: grid; grid-template-columns: 5.6rem minmax(0, 1fr) auto; align-items: center; gap: 8px 12px; margin-top: 8px; }
  .strip-label { font-size: 0.9rem; font-weight: 600; letter-spacing: 0.04em; text-transform: uppercase; color: var(--ink-soft); white-space: nowrap; }
  .strip-label.model { color: var(--model); }
  .bar { display: flex; height: 1.7rem; overflow: hidden; border-radius: 2px; background: var(--paper-2); }
  .seg { display: flex; align-items: center; justify-content: center; min-width: 0; color: #f7f5f0; font-family: var(--font-mono); font-size: 0.85rem; font-variant-numeric: tabular-nums; }
  .seg.home { background: #2a2a28; }
  .seg.draw { background: #c4bfb4; color: var(--ink); }
  .seg.away { background: #6e6a62; }
  .hd-a { min-width: 11em; color: var(--ink-soft); font-size: 0.95rem; text-align: right; white-space: nowrap; }
  .no-book, .empty-copy { margin: 8px 0 0; color: var(--ink-soft); font-size: 1rem; }
  .outcome { display: flex; flex-wrap: wrap; align-items: baseline; gap: 8px 10px; margin: 12px 0 0; font-size: 1.05rem; }
  .actual { font-size: 1.45rem; font-weight: 700; letter-spacing: -0.02em; }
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
  .slide p.quiet { color: var(--ink-soft); font-size: 1rem; }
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
  body { font-family: var(--font-sans); color: var(--ink); background: var(--paper); }
  .wrap { max-width: 1128px; margin: 0 auto; padding: 36px 32px 72px; }
  .match { display: grid; grid-template-columns: 360px minmax(0, 1fr); gap: 8px 28px; padding: 22px 0 24px; border-top: 1px solid var(--line-soft); }
  .match:last-child { border-bottom: 1px solid var(--line-soft); }
  .fixture h3 { margin: 0; }
  .fixture time { display: block; margin-top: 8px; color: var(--ink-soft); font-size: 1rem; }
  ${shared}`;
}

if (methodBody().includes("The closing book has not been beaten.")) {
  throw new Error("method still hardcodes the closing book");
}

for (const day of weekendDays) {
  for (const match of day.matches) {
    const grade = gradeMatch(match, cellsForMatch(match));
    const widths = widthsOf(match.p_home, match.p_draw, match.p_away);
    if (!widths) throw new Error(`${match.home_team} has no model bar`);
    if (grade.closeCall) {
      if (grade.closeCall.length < 2) throw new Error(`${match.home_team} close call is a single result`);
      if (grade.resultScoreText || grade.resultScoreLabel) {
        throw new Error(`${match.home_team} picks a score on a near tie`);
      }
      if (grade.disagree) throw new Error(`${match.home_team} names a most likely result on a near tie`);
      const line = grade.closeCall.map((row) => `${row.name} ${row.pct}`).join(" ");
      if (line.includes("Most likely")) throw new Error(`${match.home_team} close call uses most likely`);
      for (const row of grade.closeCall) {
        const key = row.name === "Home" ? "home" : row.name === "Draw" ? "draw" : "away";
        if (row.pct !== `${widths[key]}%`) {
          throw new Error(`${match.home_team} ${row.name} ${row.pct} is not the bar's ${widths[key]}`);
        }
      }
    } else {
      if (!grade.resultScoreText || !grade.resultScoreLabel) {
        throw new Error(`${match.home_team} has no score under ${grade.resultName}`);
      }
      if (grade.resultScoreLabel !== RESULT_SCORE_LABEL[grade.resultName]) {
        throw new Error(`${match.home_team} labels the result score "${grade.resultScoreLabel}"`);
      }
      const [home, away] = grade.resultScoreText.split("-").map(Number);
      const want = { Home: "H", Draw: "D", Away: "A" }[grade.resultName];
      if (scoreOutcome(home, away) !== want) {
        throw new Error(`${match.home_team} shows ${grade.resultScoreText} under ${grade.resultName}`);
      }
      const picked = { Home: widths.home, Draw: widths.draw, Away: widths.away }[grade.resultName];
      if (grade.resultPct !== `${picked}%`) {
        throw new Error(`${match.home_team} says ${grade.resultPct} beside a ${picked} bar`);
      }
    }
    if (!grade.scoreText) throw new Error(`${match.home_team} hides the stored score`);
  }
}

const written = VERSIONS.flatMap(writeVersion);
writeFileSync(join(previewRoot, "index.html"), indexPage());
const weekendHtml = readFileSync(join(previewRoot, "v1/weekend.html"), "utf8");
if (weekendHtml.includes(".model-bar .seg") || weekendHtml.includes("background: var(--model)")) {
  throw new Error("the bar still uses model green");
}
if (!weekendHtml.includes(".strip-label.model { color: var(--model)")) {
  throw new Error("the model word lost its green");
}
const chelseaAt = weekendHtml.indexOf("Chelsea");
const chelseaEnd = weekendHtml.indexOf("<article", chelseaAt);
const chelseaBlock = weekendHtml.slice(chelseaAt, chelseaEnd);
if (!chelseaBlock.includes("Liverpool")) throw new Error("Chelsea block missed Liverpool");
if (!chelseaBlock.includes('Home <span class="nums">37%</span> and Away <span class="nums">38%</span>')) {
  throw new Error("Chelsea does not print both probabilities on the large line");
}
if (chelseaBlock.includes("Most likely result") || chelseaBlock.includes("Most likely away score")) {
  throw new Error("Chelsea still crowns the away side");
}
const leedsAt = weekendHtml.indexOf("Leeds");
const leedsEnd = weekendHtml.indexOf("<article", leedsAt);
const leedsBlock = weekendHtml.slice(leedsAt, leedsEnd);
if (!leedsBlock.includes("Ipswich")) throw new Error("Leeds block missed Ipswich");
if (!leedsBlock.includes("Most likely result Home <span class=\"nums\">(65%)</span>")) {
  throw new Error("Leeds sentence is not 65%");
}
if (!leedsBlock.includes("width:65%") || !leedsBlock.includes("H 65 / D 21 / A 15")) {
  throw new Error("Leeds bar does not use 65, 21, 15");
}
if (/<span class="seg [^"]*">\d/.test(leedsBlock)) throw new Error("a digit is inside the Leeds bar");

function articleBlocks(html) {
  return html.split(/<article\b/).slice(1);
}
function blockHas(block, home, away) {
  const text = block.replace(/&#39;|&apos;/g, "'").replace(/&amp;/g, "&");
  const homeAt = text.indexOf(`>${home}<`);
  const from = homeAt >= 0 ? homeAt : text.indexOf(home);
  if (from < 0) return false;
  return text.slice(from, from + 1500).includes(away);
}
const weekendArticles = articleBlocks(weekendHtml);
for (const day of upcoming.matchdays) {
  for (const match of day.matches) {
    if (settledIds.includes(match.match_id)) continue;
    const block = weekendArticles.find((article) => blockHas(article, match.home_team, match.away_team));
    if (!block) throw new Error(`${match.home_team} v ${match.away_team} left the weekend`);
    const waiting = kickedOffWithoutScore(match, nowMs);
    if (block.includes("Kicked off, no score yet") !== waiting) {
      throw new Error(`${match.home_team} v ${match.away_team} kicked-off line does not match the clock`);
    }
    if (match.book?.kind === "opening" && !block.includes(">Opening<")) {
      throw new Error(`${match.home_team} v ${match.away_team} opening price is not labelled Opening`);
    }
  }
}
const pastHtml = readFileSync(join(previewRoot, "v1/past.html"), "utf8");
const pastArticles = articleBlocks(pastHtml);
for (const match of settledMatches) {
  if (match.book?.kind !== "opening") continue;
  const block = pastArticles.find((article) => blockHas(article, match.home_team, match.away_team));
  if (!block || !block.includes(">Opening<")) {
    throw new Error(`${match.home_team} v ${match.away_team} opening price is not labelled Opening`);
  }
}
const forestBlock = pastArticles.find((article) => blockHas(article, "Nott'm Forest", "Chelsea"));
if (!forestBlock || !forestBlock.includes(">Book<") || forestBlock.includes(">Opening<")) {
  throw new Error("a closing strip is not labelled Book");
}
const finishedClosing = settledMatches.filter(
  (match) => match.status === "settled" && match.home_goals != null && match.book?.kind === "closing",
).length;
if (totals.closing_book_match_count !== finishedClosing) {
  throw new Error(`opening prices are inside the closing over/under average: ${totals.closing_book_match_count}`);
}
console.log(`as of ${new Date(nowMs).toISOString()}`);
console.log(`weekend matches ${weekendDays.reduce((n, day) => n + day.matches.length, 0)}`);
for (const path of written) console.log(path);
