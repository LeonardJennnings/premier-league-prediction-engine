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
  pairedOverUnderText,
  publishBookGaps,
  descriptiveRangeText,
  publishSplitText,
  rangeLeadText,
  scoreOutcome,
  storedScoreText,
  visibleUpcoming,
} from "../src/lib/ledger.ts";
import { METHOD_SECTIONS } from "../src/lib/method-copy.ts";
import { pctWidths } from "../src/lib/metrics.ts";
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
const exact = exactScoreSummary(settledMatches);
const totals = overUnderSummary(settledMatches);
const both = bothTeamsSummary(settledMatches);
const publishes = publishBookGaps(settledMatches);

assertLedger();

function assertLedger() {
  const gridRows = callRows();
  if (gridRows.length !== 1 || gridRows[0][0] !== "Result") throw new Error("past grid is not one result row");
  const [, resultCalls] = gridRows[0];
  const grid = callGrid();
  if (/Stored calls|Same size|Both teams to score|Over 2\.5|Exact score/.test(grid)) {
    throw new Error("past grid kept a removed row");
  }
  if (!grid.includes("No score stored")) throw new Error("past grid has no third mark");
  const record = recordBlock();
  const range = card.book_comparison.range_95;
  if (range && range.length === 2 && range[0] <= 0 && range[1] >= 0) {
    const rangeAt = record.indexOf("the range includes zero");
    const gapAt = record.indexOf(`>${formatNat(card.book_comparison.gap_model_minus_closing)}<`);
    if (rangeAt < 0 || gapAt < rangeAt) throw new Error("the range does not lead the point estimate");
  }
  const word = publishes.length === 1 ? "publish" : "publishes";
  if (publishes.length && !record.includes(`${publishes.length} ${word}`)) {
    throw new Error("the point estimate is not split by the publishes");
  }
  for (const row of publishes) {
    if (!record.includes("on its own")) throw new Error("a publish is not shown on its own");
    if (!record.includes(formatNat(row.gap))) throw new Error("a publish gap is missing from the record");
  }
  if ((record.match(/descriptive/g) ?? []).length > 1) throw new Error("descriptive is said twice");
  if (record.includes("not available")) throw new Error("the record prints not available");
  if (record.includes("The closing book has not been beaten.")) throw new Error("the record hardcodes the closing book");
  const hitsOf = (calls) => calls.filter((mark) => mark === "hit").length;
  console.log(`calls result ${hitsOf(resultCalls)} of ${resultCalls.length}`);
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

const RESULT_SCORE_LABEL = {
  Home: "Most likely home score",
  Draw: "Most likely draw",
  Away: "Most likely away score",
};

function scoreSentence(grade) {
  if (grade.resultScoreText && grade.resultScoreLabel) {
    return `<p class="score under">${esc(grade.resultScoreLabel)} ${esc(grade.resultScoreText)} <span class="nums">(${esc(grade.resultScorePct)})</span></p>`;
  }
  if (!grade.scoreText) {
    const text = grade.exact === "not stored" ? "No stored score" : "No predicted score stored";
    return `<p class="score under missing">${text}</p>`;
  }
  return "";
}

function storedSentence(grade) {
  if (!grade.scoreText) return "";
  const note =
    grade.exact === "hit" || grade.exact === "miss"
      ? ` <span class="grade-note">Stored score ${grade.exact}</span>`
      : "";
  return `<p class="stored">Most likely score ${esc(grade.scoreText)} <span class="nums">(${esc(grade.scorePct)})</span>${note}</p>`;
}

function resultSentence(grade, rank) {
  const cls = rank === "hero" ? "result-line hero" : "result-line";
  const note = !grade.closeCall && grade.resultCall ? ` <span class="grade-note">Result ${grade.resultCall}</span>` : "";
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
  return `<p class="${cls}">${esc(grade.resultName)} <span class="nums">${esc(grade.resultPct)}</span>${note}</p>`;
}

function underScore(grade) {
  const parts = [];
  if (grade.expectedGoals) parts.push(`<p class="xg">Expected goals ${esc(grade.expectedGoals)}</p>`);
  if (grade.omittedReason) parts.push(`<p class="note">${esc(grade.omittedReason)}</p>`);
  if (grade.disagree) {
    parts.push(`<p class="disagree">The stored score and the result are not the same outcome.</p>`);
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
    .map((key) => `<span class="seg ${key}" style="flex:0 0 ${widths[key]}%;width:${widths[key]}%"></span>`)
    .join("");
}

function strip(kind, widths, bookKind) {
  const label = kind === "model" ? "Model" : bookStripLabel(bookKind);
  if (!widths) {
    if (kind === "book") return `<p class="no-book">No book line yet</p>`;
    return `<div class="strip-row"><span class="strip-label">Model</span><div class="bar empty" role="img" aria-label="Model probabilities unavailable"><span class="empty-copy">No model line</span></div><span class="hd-a nums">H — / D — / A —</span></div>`;
  }
  const sum = widths.home + widths.draw + widths.away;
  const read = `H ${widths.home} / D ${widths.draw} / A ${widths.away}${sum === 100 ? "" : `, ${sum}`}`;
  const aria = `${label} ${widths.home} home, ${widths.draw} draw, ${widths.away} away${sum === 100 ? "" : `, ${sum}`}`;
  return `<div class="strip-row"><span class="strip-label ${kind}">${label}</span><div class="bar ${kind}-bar" role="img" aria-label="${esc(aria)}">${segments(widths)}</div><span class="hd-a nums">${read}</span></div>`;
}

function blendLine(match) {
  const blend = match.model_plus_market;
  if (!blend) return "";
  return `<p class="blend">Model plus market <span class="nums">H ${esc(pctLabel(blend.p_home))} / D ${esc(pctLabel(blend.p_draw))} / A ${esc(pctLabel(blend.p_away))}</span></p>`;
}

function marketsLine(vm) {
  return `<p class="markets nums">${esc(secondaryMarketsLine(vm.pred))}</p>`;
}

function bookQuiet(vm) {
  return blendLine(vm.match);
}

function underRow(vm) {
  return marketsLine(vm);
}

function countSentence(counts) {
  const parts = [];
  if (counts.settled) parts.push(`${counts.settled} settled`);
  if (counts.pending) parts.push(`${counts.pending} pending`);
  if (counts.postponed) parts.push(`${counts.postponed} postponed`);
  if (counts.void) parts.push(`${counts.void} void`);
  return parts.length ? `${parts.join(". ")}.` : "";
}

function scorelineSentence() {
  const recon = card.book_reconstruction;
  if (!recon || recon.mean_gap == null || !recon.match_count) return "";
  return `<p>Scoreline log loss, model minus reconstructed book, ${esc(formatNat(recon.mean_gap))} on ${recon.match_count} matches.</p>`;
}

function goalSentence() {
  if (card.goal_error.mean_absolute_error == null) return "";
  return `<p>Goal error ${esc(formatNat(card.goal_error.mean_absolute_error))} on ${card.goal_error.match_count} matches.</p>`;
}

function methodBody() {
  const slides = METHOD_SECTIONS.map((section) => {
    const body = section.paragraphs
      .map((text) => `<p class="${text.startsWith("Matchday 11") ? "quiet" : ""}">${esc(text)}</p>`)
      .join("");
    return `<section class="slide still" aria-labelledby="${section.id}"><h2 class="section" id="${section.id}">${esc(section.title)}</h2>${body}</section>`;
  }).join("");
  const flow = `<section class="slide still" aria-labelledby="s8"><h2 class="section" id="s8">From the data to the page</h2><p class="flow" role="img" aria-label="Data, goals model, grid to markets, publish once"><span>Data</span><span class="arrow" aria-hidden="true">→</span><span>Goals model</span><span class="arrow" aria-hidden="true">→</span><span>Grid to markets</span><span class="arrow" aria-hidden="true">→</span><span>Publish once</span></p><p class="flow-note">Ledger in git. The browser does not fit the model.</p></section>`;
  return `${slides}${flow}`;
}

function recordBlock() {
  const book = card.book_comparison;
  const descriptiveNote = descriptiveRangeText(book.match_count);
  const descriptive = descriptiveNote ? `<p>${esc(descriptiveNote)}</p>` : "";
  const ou = pairedOverUnderText(totals);
  const counts = countSentence(card.counts);
  return `<section class="record" aria-label="Short record"><p class="range-lead">${esc(rangeLeadText(book.range_95))}</p><p class="gap-num nums">${esc(formatNat(book.gap_model_minus_closing))}</p><p class="gap-name">Model minus closing book, ${book.match_count} matches.</p><p>${esc(publishSplitText(publishes))}</p><p class="fact">${esc(card.note)}</p><p>Model ${esc(formatNat(book.model_log_loss))}. Closing book ${esc(formatNat(book.closing_book_log_loss))}.</p>${descriptive}<p>Those closing lines were captured after kickoff from the season file. Opening prices stay out of this comparison.</p></section><section class="quiet-record"><p>Log loss is lower when more probability sat on the outcome that happened. Each figure names its matches.</p><p>Home, draw, or away log loss ${esc(formatNat(card.home_draw_away.model_log_loss))} on ${card.home_draw_away.match_count} matches. The closing comparison uses ${book.match_count} matches.</p>${ou ? `<p>${esc(ou)}</p>` : ""}<p>${esc(storedScoreText(exact))}</p><p>Both teams to score, model only, ${esc(formatNat(both.model_log_loss))} on ${both.match_count} matches.</p>${goalSentence()}${scorelineSentence()}${counts ? `<p>${esc(counts)}</p>` : ""}</section>`;
}

function weekendSections(renderMatch, delays) {
  if (!weekendDays.length) return `<p class="empty">No matches on this weekend.</p>`;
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

function fixtureBlock(vm, delays, past) {
  const waiting =
    !past && kickedOffWithoutScore(vm.match, nowMs)
      ? `<p class="status">Kicked off, no score yet</p>`
      : past && !vm.grade.actualText
        ? `<p class="status">No score yet</p>`
        : "";
  return `<div class="fixture"><h3>${clubs(vm.match.home_team, vm.match.away_team, delays[0], delays[1])}</h3><time class="nums" datetime="${esc(vm.match.kickoff_utc)}">${esc(vm.kickoff)}</time>${waiting}</div>`;
}

function renderDesk(vm, past, delays) {
  const body = `<div class="body">${rowForecast(vm, past)}${strip("model", vm.modelWidths)}${strip("book", vm.bookWidths, vm.match.book?.kind)}${bookQuiet(vm)}${underRow(vm)}</div>`;
  return `<article class="match">${fixtureBlock(vm, delays, past)}${body}</article>`;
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
  for (const match of played) {
    result.push(callMark(gradeMatch(match, cellsForMatch(match)).resultCall));
  }
  return [["Result", result]];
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
  weekend: `<p class="lead still">These numbers were stored before kickoff.</p>`,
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
      return `${recordBlock()}${callGrid()}${pastSections(renderDesk, this.delays)}`;
    },
    how() {
      return methodBody();
    },
  },
];

function shell({ css, n, title, heading, active, body }) {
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
      <p class="brand">Premier League Prediction Engine<span>Public lab ledger</span></p>
      <div class="end">
        <p class="preview-mark">Preview ${n}</p>
        <nav aria-label="Primary">${nav}</nav>
      </div>
    </header>
    <div class="rule" aria-hidden="true"></div>
    <main>
      <h1>${esc(heading)}</h1>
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
    ["weekend.html", "weekend", `This weekend — Premier League Prediction Engine`, "This weekend", version.weekend()],
    ["past.html", "past", `Past scorecard — Premier League Prediction Engine`, "Past scorecard", version.past()],
    ["how-it-works.html", "how", `How it works — Premier League Prediction Engine`, "How it works", version.how()],
  ];
  const written = [];
  for (const [file, active, title, heading, body] of pages) {
    const html = shell({ css: version.css, n: version.n, name: version.name, title, heading, active, body });
    scan(html, `${version.id}/${file}`);
    const path = join(dir, file);
    writeFileSync(path, html);
    written.push(path);
  }
  for (const day of settledFile.matchdays) {
    const rows = day.matches.map((match) => version.render(prepare(match), true, version.delays)).join("");
    const slate = `<section class="slate"><div class="matches">${rows}</div></section>`;
    const body = `<p class="lead still">Matchday ${day.matchday}, predicted against actual.<span class="sub">${day.matches.length} matches.</span></p><p class="back"><a href="past.html">All matchdays</a></p>${slate}`;
    const file = `matchday-${day.matchday}.html`;
    const html = shell({
      css: version.css,
      n: version.n,
      title: `Matchday ${day.matchday} — Premier League Prediction Engine`,
      heading: `Matchday ${day.matchday}`,
      active: "past",
      body,
    });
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
  body { margin: 0; line-height: 1.45; }
  a { color: inherit; text-decoration: none; }
  a:focus-visible { outline: 2px solid var(--model); outline-offset: 2px; }
  .nums { font-family: var(--font-mono); font-variant-numeric: tabular-nums; }
  .top { display: flex; align-items: flex-start; justify-content: space-between; gap: 16px; }
  .end { display: flex; flex-direction: column; align-items: flex-end; }
  .preview-mark { margin: 0; font-size: 0.9rem; font-weight: 500; letter-spacing: 0.04em; text-transform: uppercase; color: var(--ink-soft); }
  .brand { margin: 0; font-size: 1.2rem; font-weight: 700; letter-spacing: -0.02em; line-height: 1.25; }
  .brand span { display: block; margin-top: 6px; font-size: 0.9rem; font-weight: 500; letter-spacing: 0.04em; text-transform: uppercase; color: var(--ink-soft); }
  h1 { margin: 0 0 16px; font-size: 1.85rem; font-weight: 700; letter-spacing: -0.02em; line-height: 1.15; }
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
  .marks { grid-column: 1 / -1; display: flex; flex-wrap: wrap; gap: 4px; }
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
  .club { display: inline; white-space: normal; }
  .status { margin: 8px 0 0; font-size: 1.05rem; font-weight: 500; line-height: 1.4; color: var(--ink-soft); }
  .grade-note { font-size: 1rem; font-weight: 500; color: var(--ink-soft); }
  .vs { font-weight: 500; }
  .chip { display: inline-flex; width: 36px; height: 20px; margin-right: 8px; overflow: hidden; gap: 1px; border: 1px solid var(--ink); border-radius: 2px; background: var(--ink); box-shadow: inset 0 0 0 1px var(--ink); vertical-align: -3px; transform-origin: center; animation: chip-pulse 0.9s ease both; animation-delay: var(--d, 0s); }
  .chip i { display: block; flex: 1 1 0; min-width: 0; }
  .fixture h3, .fix { font-size: 1.28rem; font-weight: 700; letter-spacing: -0.02em; line-height: 1.25; }
  .forecast .score { margin: 0; font-size: 1.75rem; font-weight: 700; letter-spacing: -0.02em; line-height: 1.2; font-variant-numeric: tabular-nums; }
  .forecast .score .nums { font-size: 1.3rem; font-weight: 500; }
  .forecast .score.under { margin-top: 8px; font-size: 1.05rem; font-weight: 500; }
  .forecast .score.under .nums { font-size: 1rem; font-weight: 500; }
  .forecast .score.missing { font-size: 1.05rem; font-weight: 500; line-height: 1.4; color: var(--ink-soft); }
  .actual-line { margin: 0 0 8px; font-size: 1.85rem; font-weight: 700; letter-spacing: -0.02em; line-height: 1.15; font-variant-numeric: tabular-nums; }
  .xg, .actual { font-variant-numeric: tabular-nums; }
  .result-line { margin: 8px 0 0; font-size: 1.15rem; font-weight: 600; line-height: 1.35; }
  .result-line.hero { margin: 0; font-size: 1.85rem; font-weight: 700; letter-spacing: -0.02em; line-height: 1.15; }
  .result-line.hero .nums { font-size: inherit; font-weight: 700; }
  .xg { margin: 8px 0 0; font-size: 1.05rem; font-weight: 500; line-height: 1.4; }
  .recon { margin: 10px 0 0; font-size: 1rem; font-weight: 400; line-height: 1.4; color: var(--ink-soft); }
  .note, .disagree, .markets, .blend, .source, .quiet, .stored { margin: 6px 0 0; font-size: 1rem; line-height: 1.45; color: var(--ink-soft); }
  .method-fact { margin: 0 0 28px; max-width: 16em; font-size: 2.05rem; font-weight: 700; letter-spacing: -0.03em; line-height: 1.15; }
  .record { margin: 0 0 20px; }
  .record .range-lead { margin: 0 0 14px; max-width: 16em; font-size: 1.85rem; font-weight: 700; letter-spacing: -0.03em; line-height: 1.15; }
  .record .fact { margin: 0 0 12px; max-width: 28em; color: var(--ink); font-size: 1.05rem; font-weight: 400; line-height: 1.4; }
  .record .gap-num { margin: 0; font-size: 1.25rem; font-weight: 600; letter-spacing: -0.02em; line-height: 1.2; }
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
  .bar { display: flex; flex-wrap: nowrap; height: 1.7rem; border-radius: 2px; background: var(--paper-2); }
  .seg { height: 100%; flex-grow: 0; flex-shrink: 0; }
  .seg.home { background: #c4bfb4; }
  .seg.draw { background: #8a847b; }
  .seg.away { background: #5c5853; }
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
  .match { display: grid; grid-template-columns: minmax(12rem, 0.9fr) minmax(0, 1.4fr); gap: 8px 28px; padding: 22px 0 24px; border-top: 1px solid var(--line-soft); }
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
if (weekendHtml.includes("Most likely result")) throw new Error("the weekend still says Most likely result");
if (/<span class="seg [^"]*>\d/.test(weekendHtml)) throw new Error("a digit is inside a bar");
if (weekendHtml.includes("still to kick off")) throw new Error("the weekend says the list is still to kick off");
if (weekendHtml.includes("fixtures.csv") || weekendHtml.includes("BTTS") || weekendHtml.includes("book O2.5")) {
  throw new Error("market jargon is still on the weekend");
}
if (weekendHtml.includes("#2a2a28")) throw new Error("the home slice is still the dark ink");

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
    if (match.book?.kind === "opening") {
      if (!block.includes(">Opening<") || !block.includes("Opening over 2.5 goals") || block.includes("Book over 2.5")) {
        throw new Error(`${match.home_team} v ${match.away_team} opening price is not labelled Opening`);
      }
    }
  }
}
const pastHtml = readFileSync(join(previewRoot, "v1/past.html"), "utf8");
const pastArticles = articleBlocks(pastHtml);
for (const match of settledMatches) {
  if (match.book?.kind !== "opening") continue;
  const block = pastArticles.find((article) => blockHas(article, match.home_team, match.away_team));
  if (!block || !block.includes(">Opening<") || !block.includes("Opening over 2.5 goals") || block.includes("Book over 2.5")) {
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
if (totals.closing_book_match_count !== finishedClosing || totals.closing_model_match_count !== finishedClosing) {
  throw new Error(`opening prices are inside the closing over/under average: ${totals.closing_book_match_count}`);
}
if (pastHtml.includes("fixtures.csv") || pastHtml.includes("book O2.5") || pastHtml.includes("BTTS")) {
  throw new Error("market jargon is still on the past page");
}
if (pastHtml.includes("not available")) throw new Error("past page says not available");
if (pastHtml.includes("our reconstruction of the book's score table")) {
  throw new Error("the reconstruction clause is still on the past page");
}
if ((pastHtml.match(/descriptive/g) ?? []).length > 1) throw new Error("descriptive is said twice");
console.log(`as of ${new Date(nowMs).toISOString()}`);
console.log(`weekend matches ${weekendDays.reduce((n, day) => n + day.matches.length, 0)}`);
for (const path of written) console.log(path);
