/**
 * Acceptance checks for the ledger-backed site.
 * Run via npm run check:metrics, after the static build when dist exists.
 */

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { clubColours } from "../src/lib/club-colours.ts";
import { bookStripLabel, secondaryMarketsLine } from "../src/lib/format.ts";
import {
  asPrediction,
  bothTeamsSummary,
  byNewestKickoff,
  derivativeMarks,
  exactScoreSummary,
  formatNat,
  gradeMatch,
  kickedOffWithoutScore,
  matchdaysNewestFirst,
  overUnderSummary,
  publishBookGaps,
  resultHitSummary,
  runningBookGap,
  sampleAllowed,
  visibleUpcoming,
} from "../src/lib/ledger.ts";
import { pctWidths } from "../src/lib/metrics.ts";
import { cellsForMatch } from "../src/lib/score-table.ts";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

let failed = 0;
function assert(cond, msg) {
  if (!cond) {
    console.error("FAIL:", msg);
    failed += 1;
  } else {
    console.log("ok:", msg);
  }
}

const upcoming = JSON.parse(
  fs.readFileSync(path.join(root, "src/data/ledger-upcoming.json"), "utf8"),
);
const settled = JSON.parse(
  fs.readFileSync(path.join(root, "src/data/ledger-settled.json"), "utf8"),
);
const scorecard = JSON.parse(
  fs.readFileSync(path.join(root, "src/data/ledger-scorecard.json"), "utf8"),
);

const upcomingMatches = upcoming.matchdays.flatMap((day) => day.matches);
assert(
  upcomingMatches.every((match) => match.model_version !== "sample-local"),
  "upcoming ledger rows are not sample",
);

const settledIds = settled.matchdays.flatMap((day) => day.matches).map((match) => match.match_id);
const afterKickoff = Date.parse("2026-12-04T12:00:00Z");
const kept = visibleUpcoming(upcoming, afterKickoff, settledIds).flatMap((day) => day.matches);
const keptIds = new Set(kept.map((match) => match.match_id));
for (const match of upcomingMatches) {
  const status = String(match.status).toLowerCase();
  const parked = status === "postponed" || status === "cancelled" || status === "settled";
  const onPage = keptIds.has(match.match_id);
  if (settledIds.includes(match.match_id) || parked) {
    assert(!onPage, `${match.home_team} v ${match.away_team} leaves the weekend once settled or parked`);
  } else {
    assert(onPage, `${match.home_team} v ${match.away_team} stays on the weekend until that match_id is settled`);
  }
}
assert(
  kept.some((match) => kickedOffWithoutScore(match, afterKickoff)),
  "a kicked-off match with no score stays on the weekend",
);
const villa = upcoming.matchdays.flatMap((day) => day.matches).find((match) => match.match_id === 560666);
const leaked = visibleUpcoming(
  {
    matchdays: [
      {
        matchday: 13,
        matches: [
          {
            ...villa,
            match_id: 560668,
            home_team: "Coventry",
            away_team: "Ipswich",
            kickoff_utc: "2026-12-01T20:00:00Z",
          },
        ],
      },
    ],
  },
  afterKickoff,
  settledIds,
);
assert(
  leaked.every((day) => day.matches.every((match) => match.match_id !== 560668)),
  "Coventry leaves the weekend once that match_id is settled",
);
const postponedOnly = visibleUpcoming(
  {
    matchdays: [{ matchday: 13, matches: [{ ...villa, match_id: 9, status: "postponed" }] }],
  },
  afterKickoff,
  [],
);
assert(postponedOnly.length === 0, "a postponed match stays off the weekend");

const settledMatches = settled.matchdays.flatMap((day) => day.matches);
const played = settledMatches.filter((match) => match.status === "settled" && match.home_goals != null);
assert(
  played.length > 0 && played.every((match) => gradeMatch(match).actualText != null),
  "each finished row has an actual score",
);
for (const match of played) {
  const grade = gradeMatch(match, cellsForMatch(match));
  if (!match.most_likely_score) {
    assert(grade.exact === "not stored", `${match.home_team} with no stored score is not a miss`);
    assert(grade.disagree === false, `${match.home_team} with no stored score does not disagree`);
    assert(grade.resultScoreLabel == null, `${match.home_team} with no stored score has no result-score label`);
    continue;
  }
  const storedHit =
    match.most_likely_score.home === match.home_goals && match.most_likely_score.away === match.away_goals;
  assert(grade.exact === (storedHit ? "hit" : "miss"), `${match.home_team} grades the stored score`);
}
for (const match of upcomingMatches) {
  if (settledIds.includes(match.match_id)) continue;
  const grade = gradeMatch(match, cellsForMatch(match));
  if (grade.closeCall) {
    assert(grade.closeCall.length >= 2, `${match.home_team} near tie prints both sides`);
    assert(grade.resultScoreText == null && grade.resultScoreLabel == null, `${match.home_team} does not pick a score on a near tie`);
    assert(grade.disagree === false, `${match.home_team} does not name a most likely result on a near tie`);
  } else if (grade.scoreText) {
    assert(
      grade.resultScoreLabel != null && grade.resultScoreLabel !== "Most likely score",
      `${match.home_team} labels the score under the result`,
    );
    assert(grade.resultScoreText != null, `${match.home_team} prints a score under the result`);
  }
}

const everton = settledMatches.find((match) => match.home_team === "Everton" && match.away_team === "Liverpool");
const evertonGrade = everton ? gradeMatch(everton, cellsForMatch(everton)) : null;
assert(evertonGrade?.resultScoreText === "0-1", "Everton prints 0-1 under the result");
assert(evertonGrade?.resultScoreLabel === "Most likely away score", "Everton labels the away score");
assert(evertonGrade?.scoreText === "1-1", "Everton stored score stays 1-1");
assert(evertonGrade?.exact === "hit", "Everton grades the stored 1-1 as a hit");
assert(evertonGrade?.disagree === true, "Everton stored score is not the away result");

const template = upcomingMatches.find((match) => !settledIds.includes(match.match_id));
if (template) {
  const drawRow = {
    ...template,
    p_home: 0.2,
    p_draw: 0.6,
    p_away: 0.2,
    most_likely_score: { home: 1, away: 1, probability: 0.2 },
    next_scores: [{ home: 1, away: 0, probability: 0.1 }],
    status: "scheduled",
    home_goals: null,
    away_goals: null,
    result: null,
  };
  const drawGrade = gradeMatch(drawRow);
  assert(drawGrade.resultScoreLabel === "Most likely draw", "a draw result names the draw");
  assert(drawGrade.resultScoreText === "1-1", "the draw score is the stored 1-1");
  assert(drawGrade.disagree === false, "a stored draw does not disagree with a draw");
  assert(drawGrade.scoreText === "1-1", "the stored score stays on a draw row");
}
assert(
  resultHitSummary(settledMatches).match_count === played.filter((match) => match.result != null).length,
  "result hits use every finished match with a result",
);
const totals = overUnderSummary(settledMatches);
const finished = settledMatches.filter((match) => match.status === "settled" && match.home_goals != null);
const openingFinished = finished.filter((match) => match.book?.kind === "opening");
assert(openingFinished.length > 0, "a settled opening price is in the ledger");
assert(
  totals.closing_model_match_count === totals.closing_book_match_count,
  "over/under compares the model and the book on the same matches",
);
assert(
  totals.closing_book_match_count <= finished.length - openingFinished.length,
  "opening prices stay out of the over/under closing average",
);
assert(typeof totals.closing_book_log_loss === "number", "the closing over/under average is a loss");
assert(bookStripLabel("opening") === "Opening", "an opening price is labelled Opening");
assert(bookStripLabel("closing") === "Book", "a closing price stays Book");
assert(bookStripLabel(null) === "Book", "a missing kind stays Book");
const openingRow = openingFinished.find((match) => match.book?.p_over_25 != null);
const openingLine = secondaryMarketsLine(asPrediction(openingRow));
assert(openingLine.includes("Opening over 2.5 goals"), "an opening over/under says Opening");
assert(!/book over/i.test(openingLine) && !openingLine.includes("book O2.5"), "an opening over/under does not say book");
assert(!openingLine.includes("fixtures.csv") && !openingLine.includes("BTTS") && !openingLine.includes("no book line"), "the markets line drops the file jargon");
const closingLine = secondaryMarketsLine(asPrediction(finished.find((match) => match.book?.kind === "closing")));
assert(closingLine.includes("Book over 2.5 goals") && !closingLine.includes("Opening over"), "a closing over/under stays Book");
const priced = finished.find((match) => match.book?.kind === "closing");
const missingUnder = overUnderSummary([
  {
    ...priced,
    book: { ...priced.book, p_over_25: 0.6, p_under_25: null },
  },
]);
assert(missingUnder.closing_book_log_loss === null, "a missing under price is not a loss");
assert(missingUnder.closing_book_match_count === 0, "a missing under price stays out of the closing count");
assert(missingUnder.model_log_loss != null, "a complete model pair still has a loss");
const missingOver = overUnderSummary([
  {
    ...priced,
    p_over_25: null,
    p_under_25: 0.4,
    book: null,
  },
]);
assert(missingOver.model_log_loss === null, "a missing over price is not a loss");
assert(missingOver.match_count === 0, "a missing over price stays out of the model count");
const openingOnly = overUnderSummary([
  {
    ...priced,
    book: { ...priced.book, kind: "opening", p_over_25: 0.55, p_under_25: 0.45 },
  },
]);
assert(openingOnly.closing_book_match_count === 0, "an opening price is not a closing average");
assert(openingOnly.closing_book_log_loss === null, "an opening price is not a closing loss");
assert(bothTeamsSummary(settledMatches).match_count === played.length, "both-teams-to-score uses every finished match");
const newestDays = matchdaysNewestFirst(settled.matchdays);
const newestRows = newestDays.flatMap((day) => day.matches);
for (let i = 1; i < newestRows.length; i += 1) {
  assert(
    newestRows[i - 1].kickoff_utc >= newestRows[i].kickoff_utc,
    "settled rows run from the newest kickoff to the oldest",
  );
}
assert(
  newestDays.every((day) => {
    const sorted = byNewestKickoff(day.matches);
    return sorted.every((match, index) => match.match_id === day.matches[index].match_id);
  }),
  "each matchday is already newest kickoff first",
);
const derivativePlayed = newestRows.filter(
  (match) => match.status === "settled" && match.home_goals != null && match.away_goals != null,
);
const derivative = derivativePlayed.map((match) => derivativeMarks(match));
assert(
  derivative.every((mark) => mark.bothTeams === "hit" || mark.bothTeams === "miss"),
  "every settled match has a both-teams call",
);
assert(
  derivative.every((mark) => mark.over25 === "hit" || mark.over25 === "miss"),
  "every settled match has an over 2.5 call",
);
assert(
  derivative.some((mark) => mark.bothTeams === "hit") && derivative.some((mark) => mark.bothTeams === "miss"),
  "both teams to score has a hit and a miss",
);
const pendingMark = derivativeMarks({
  ...derivativePlayed[0],
  status: "pending",
  home_goals: null,
  away_goals: null,
});
assert(pendingMark.bothTeams == null && pendingMark.over25 == null, "a pending row has no derivative call");
const gap = runningBookGap(settledMatches);
assert(gap.length > 0, "the running gap has a closing price");
assert(
  gap[gap.length - 1].match_count === scorecard.book_comparison.match_count,
  "the running gap uses the closing comparison",
);
assert(
  Math.abs(gap[gap.length - 1].gap - scorecard.book_comparison.gap_model_minus_closing) < 1e-9,
  "the running gap matches the scorecard gap",
);
const publishes = publishBookGaps(settledMatches);
assert(publishes.length > 0, "the closing gap has a publish");
if (publishes.length > 1) {
  assert(
    publishes.every((row) => row.match_count < scorecard.book_comparison.match_count),
    "each publish is counted on its own",
  );
}
assert(
  Math.abs(
    publishes.reduce((sum, row) => sum + row.gap * row.match_count, 0) -
      scorecard.book_comparison.gap_model_minus_closing * scorecard.book_comparison.match_count,
  ) < 1e-9,
  "the publishes add up to the scorecard gap",
);

const postponed = {
  ...settledMatches[0],
  match_id: 1,
  status: "postponed",
  home_goals: null,
  away_goals: null,
  result: null,
  most_likely_score: { home: 1, away: 1, probability: 0.12 },
};
const beforeExact = exactScoreSummary(settledMatches);
const withPostponed = exactScoreSummary([...settledMatches, postponed]);
assert(withPostponed.match_count === beforeExact.match_count, "a postponed match stays out of the exact-score count");
assert(beforeExact.hits === scorecard.exact_score.hits, "recomputed stored hits match the scorecard");
assert(beforeExact.match_count === scorecard.exact_score.match_count, "recomputed stored-score count matches the scorecard");
assert(
  Math.abs(beforeExact.mean_stored_probability - scorecard.exact_score.mean_printed_probability) < 1e-9,
  "the stored-score average matches the scorecard",
);
assert(typeof scorecard.counts.settled === "number", "scorecard prints the settled count");
assert(typeof scorecard.counts.pending === "number", "scorecard prints the pending count");
assert(typeof scorecard.exact_score.always_1_1_hits === "number", "always 1-1 sits on the same tile");
assert(
  "mean_printed_probability" in scorecard.exact_score,
  "average printed probability sits on the same tile",
);
for (const block of ["home_draw_away", "book_comparison", "book_reconstruction", "exact_score", "goal_error"]) {
  assert(typeof scorecard[block].match_count === "number", `${block} prints a match count`);
}
assert(typeof scorecard.book_reconstruction.match_count === "number", "reconstructed book gap names its match count");
if (scorecard.book_reconstruction.mean_gap == null) {
  assert(scorecard.book_reconstruction.match_count === 0, "a missing reconstruction is not a zero gap");
}
assert(
  scorecard.book_reconstruction.label ===
    "our reconstruction of the book's score table from its prices, not the bookmaker's correct-score odds",
  "reconstructed book keeps the plain label",
);
assert(!JSON.stringify(scorecard).includes("last 10"), "no last-10 tile in the scorecard");
assert(scorecard.note.includes("small number of matches"), "the short-record sentence is on the scorecard");

const namedClubs = new Set();
function collectClubs(value) {
  if (!value || typeof value !== "object") return;
  if (typeof value.home_team === "string") namedClubs.add(value.home_team);
  if (typeof value.away_team === "string") namedClubs.add(value.away_team);
  for (const child of Object.values(value)) collectClubs(child);
}
collectClubs(upcoming);
collectClubs(settled);
collectClubs(
  JSON.parse(fs.readFileSync(path.join(root, "src/lib/sample-settled.json"), "utf8")),
);
for (const name of namedClubs) {
  const colours = clubColours(name);
  assert(
    colours != null && colours.length >= 1 && colours.length <= 2,
    `${name} has one or two flat colour cues`,
  );
}
assert(clubColours("Manchester City")?.length === 1, "Manchester City uses the Man City cue");
assert(clubColours("Nottingham Forest")?.length === 1, "Nottingham Forest uses the Forest cue");
assert(clubColours("Not a club") == null, "an unknown club gets no colour cue");

assert(sampleAllowed(undefined) === false, "sample stays off unless the flag is exactly 1");
assert(sampleAllowed("") === false, "an empty sample flag does not show sample");
assert(sampleAllowed("1") === true, "PUBLIC_SHOW_SAMPLE=1 is the only sample switch");

const banned = [
  [/\bstreak\b/i, "streak"],
  [/\bunits\b/i, "units"],
  [/\bROI\b/, "ROI"],
  [/\bvalue\b/i, "value"],
  [/won the week/i, "won the week"],
  [/·/, "mid-dot"],
];

function visibleText(file, text) {
  if (!file.endsWith(".html")) return text;
  return text
    .replace(/<script[\s\S]*?<\/script>/gi, " ")
    .replace(/<style[\s\S]*?<\/style>/gi, " ")
    .replace(/<[^>]+>/g, " ")
    .replace(/&#39;|&apos;/g, "'")
    .replace(/&quot;/g, '"')
    .replace(/&amp;/g, "&");
}

function scan(file) {
  const text = visibleText(file, fs.readFileSync(file, "utf8"));
  for (const [pattern, name] of banned) {
    if (pattern.test(text)) {
      assert(false, `${path.relative(root, file)} contains banned ${name}`);
    }
  }
}

function walk(dir) {
  if (!fs.existsSync(dir)) return;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) walk(full);
    else if (entry.name.endsWith(".html")) scan(full);
  }
}

function walkAstro(dir) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) walkAstro(full);
    else if (entry.name.endsWith(".astro")) scan(full);
  }
}
walkAstro(path.join(root, "src/pages"));
walk(path.join(root, "dist"));
const distIndex = path.join(root, "dist/index.html");
if (fs.existsSync(distIndex)) {
  const html = visibleText(distIndex, fs.readFileSync(distIndex, "utf8"));
  assert(html.includes("Tottenham") && html.includes("Arsenal"), "production home shows a fixture");
  assert(!html.includes("still to kick off"), "the weekend does not say the list is still to kick off");
  assert(!html.includes("Most likely result"), "the big line does not say most likely result");
  assert(fs.readFileSync(distIndex, "utf8").includes("club-colour"), "home page shows a flat colour cue beside a club");
  assert(html.includes("Most likely score"), "production home shows a predicted score");
  assert(html.includes("Most likely home score"), "production home names the home score");
  function fixtureSlice(text, home, away) {
    let from = 0;
    while (from < text.length) {
      const at = text.indexOf(home, from);
      if (at < 0) return "";
      const window = text.slice(at, at + 180);
      if (window.includes(away)) return text.slice(at, at + 1600);
      from = at + home.length;
    }
    return "";
  }
  const spursText = fixtureSlice(html, "Tottenham", "Fulham");
  const homeScoreAt = spursText.indexOf("Most likely home score");
  const storedAt = spursText.indexOf("Most likely score");
  assert(homeScoreAt > 0 && storedAt > homeScoreAt, "Tottenham shows the home score, then the stored score");
  assert(!spursText.includes("Most likely result"), "Tottenham does not say most likely result");
  assert(spursText.includes("are not the same outcome"), "Tottenham says the stored score disagrees");
  const homeRaw = fs.readFileSync(distIndex, "utf8");
  assert(homeRaw.includes("flex:0 0"), "bar slices do not grow or shrink");
  for (const match of upcomingMatches) {
    if (settledIds.includes(match.match_id)) continue;
    const widths = pctWidths({ home: match.p_home, draw: match.p_draw, away: match.p_away });
    const sum = widths.home + widths.draw + widths.away;
    const read = `H ${widths.home} / D ${widths.draw} / A ${widths.away}${sum === 100 ? "" : `, ${sum}`}`;
    assert(html.includes(read), `${match.home_team} readout matches the rounded bar`);
  }
  assert(!html.includes("sample-local"), "production home has no sample rows");
  assert(!html.includes("127.0.0.1"), "production home does not call localhost");
  const pastPath = path.join(root, "dist/past/index.html");
  const past = visibleText(pastPath, fs.readFileSync(pastPath, "utf8"));
  assert(past.includes("Actual"), "past page shows actual scores");
  assert(past.includes("No score stored"), "the hit grid is on the past page");
  assert(!html.includes("No score stored"), "the hit grid stays off the weekend");
  function headingText(raw) {
    return [...raw.matchAll(/<h1[^>]*>([\s\S]*?)<\/h1>/gi)].map((match) =>
      match[1].replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim(),
    );
  }
  assert(headingText(homeRaw).join(" | ") === "This weekend", "the weekend page has one h1, the page name");
  const pastRaw = fs.readFileSync(pastPath, "utf8");
  assert(headingText(pastRaw).join(" | ") === "Past scorecard", "the past page has one h1, the page name");
  const gridAt = pastRaw.indexOf('aria-label="Both teams to score and over 2.5"');
  const recordAt = pastRaw.indexOf('aria-label="Short record"');
  assert(gridAt >= 0 && recordAt > gridAt, "the derivative grid sits above the short record");
  assert(!homeRaw.includes('aria-label="Both teams to score and over 2.5"'), "weekend has no derivative grid");
  function markSequence(raw, market) {
    const block = raw.match(new RegExp(`data-market="${market}"[\\s\\S]*?</span>`))?.[0] ?? "";
    return [...block.matchAll(/is-(hit|miss|none)/g)].map((match) => match[1]);
  }
  assert(
    markSequence(pastRaw, "btts").join(",") === derivative.map((mark) => mark.bothTeams).join(","),
    "both-teams squares follow the rows, newest first",
  );
  assert(
    markSequence(pastRaw, "over").join(",") === derivative.map((mark) => mark.over25).join(","),
    "over 2.5 squares follow the rows, newest first",
  );
  const firstDay = newestDays[0];
  const firstMatch = firstDay.matches[0];
  const matchdayIds = [...pastRaw.matchAll(/id="md-(\d+)"/g)].map((match) => Number(match[1]));
  assert(matchdayIds[0] === firstDay.matchday, "the past page opens on the newest matchday");
  const firstRow = pastRaw.slice(pastRaw.indexOf(`id="md-${firstDay.matchday}"`)).split(/<article\b/)[1] ?? "";
  assert(
    firstRow.includes(firstMatch.home_team) && firstRow.includes(firstMatch.away_team),
    "the first settled row is the newest kickoff",
  );
  assert(fs.readFileSync(pastPath, "utf8").includes("club-colour"), "past page shows a flat colour cue beside a club");
  assert(past.includes("No stored score"), "past page says when the predicted score was not stored");
  assert(past.includes("the range includes zero"), "the range leads the past record");
  assert(past.includes("on its own"), "each publish is shown on its own");
  const evertonText = fixtureSlice(past, "Everton", "Liverpool");
  assert(evertonText.includes("0-1"), "Everton prints 0-1");
  assert(evertonText.includes("1-1"), "Everton still shows the stored 1-1");
  assert(evertonText.includes("Most likely away score"), "Everton labels the away score");
  assert(evertonText.includes("Stored score hit"), "Everton grades the stored 1-1 as a hit");
  const cityText = fixtureSlice(past, "Man City", "Fulham");
  assert(cityText.includes("No stored score"), "a row with no stored score says so");
  assert(!cityText.includes("are not the same outcome"), "a row with no score does not disagree");
  assert(!past.includes("not available"), "past page has no not-available tile");
  assert(
    past.includes(`Closing book ${formatNat(totals.closing_book_log_loss)} on ${totals.closing_book_match_count} matches`),
    "past page counts the closing over/under matches",
  );
  assert(
    past.includes(`Model ${formatNat(totals.closing_model_log_loss)} on ${totals.closing_model_match_count} matches`),
    "past page compares over/under on the same matches",
  );
  assert(!past.includes("fixtures.csv") && !html.includes("fixtures.csv"), "the file name stays off the row");
  assert(!past.includes("BTTS") && !html.includes("BTTS"), "the row does not say BTTS");
  assert(!past.includes("book O2.5") && !html.includes("book O2.5"), "the row does not say book O2.5");
  function articleText(html) {
    return html
      .replace(/<script[\s\S]*?<\/script>/gi, " ")
      .replace(/<style[\s\S]*?<\/style>/gi, " ")
      .replace(/<[^>]+>/g, " ")
      .replace(/\s+/g, " ");
  }
  const homeArticles = fs.readFileSync(distIndex, "utf8").split(/<article\b/).slice(1);
  const pastArticles = fs.readFileSync(pastPath, "utf8").split(/<article\b/).slice(1);
  function articleFor(articles, home, away) {
    return articles.find((block) => {
      const text = block.replace(/&#39;|&apos;/g, "'").replace(/&amp;/g, "&");
      const at = text.indexOf(home);
      return at >= 0 && text.slice(at, at + 1500).includes(away);
    });
  }
  const builtNow = Date.now();
  for (const match of upcoming.matchdays.flatMap((day) => day.matches)) {
    if (settledIds.includes(match.match_id)) continue;
    const article = articleFor(homeArticles, match.home_team, match.away_team);
    assert(article != null, `${match.home_team} v ${match.away_team} stays on the built weekend page`);
    if (!article) continue;
    const text = articleText(article);
    if (kickedOffWithoutScore(match, builtNow)) {
      assert(text.includes("Kicked off, no score yet"), `${match.home_team} v ${match.away_team} says kicked off, no score yet`);
    } else {
      assert(!text.includes("Kicked off, no score yet"), `${match.home_team} v ${match.away_team} has not kicked off`);
    }
    if (match.book?.kind === "opening") {
      assert(article.includes(">Opening<"), `${match.home_team} v ${match.away_team} opening price is labelled Opening`);
      if (match.book.p_over_25 != null) {
        assert(text.includes("Opening over 2.5 goals"), `${match.home_team} over/under says Opening`);
        assert(!text.includes("Book over 2.5"), `${match.home_team} opening over/under does not say book`);
      }
    }
  }
  const coventryArticle = articleFor(pastArticles, "Coventry", "Ipswich");
  assert(
    coventryArticle != null && coventryArticle.includes(">Opening<") && coventryArticle.includes("Opening over 2.5 goals"),
    "Coventry v Ipswich opening over/under says Opening",
  );
  const forestArticle = articleFor(pastArticles, "Nott'm Forest", "Chelsea");
  assert(
    forestArticle != null && forestArticle.includes(">Book<") && !forestArticle.includes(">Opening<"),
    "a closing price stays labelled Book",
  );
  function articleForMatch(articles, match) {
    return articles.find((block) => {
      const text = block.replace(/&#39;|&apos;/g, "'").replace(/&amp;/g, "&");
      return (
        text.includes(`datetime="${match.kickoff_utc}"`) &&
        text.includes(match.home_team) &&
        text.includes(match.away_team)
      );
    });
  }
  for (const match of derivativePlayed) {
    const article = articleForMatch(pastArticles, match);
    const marks = derivativeMarks(match);
    const forecast = article?.split("secondary")[0] ?? "";
    const missed = [...(article ?? "").matchAll(/<span[^>]*\bis-miss\b[^>]*>/g)].map((item) => item[0]);
    const expected = [marks.bothTeams, marks.over25].filter((mark) => mark === "miss").length;
    assert(
      article != null &&
        !forecast.includes("is-miss") &&
        missed.length === expected &&
        missed.every((tag) => tag.includes("data-market")),
      `${match.home_team} v ${match.away_team} strikes only a missed derivative call`,
    );
  }
  assert(
    homeArticles.every((block) => !block.includes("is-miss")),
    "weekend rows do not strike a call",
  );
  const matchdayRaw = fs.readFileSync(path.join(root, `dist/past/${firstDay.matchday}/index.html`), "utf8");
  assert(
    !matchdayRaw.includes('aria-label="Both teams to score and over 2.5"') && !matchdayRaw.includes("No score stored"),
    "a matchday page has neither history grid",
  );
  const matchdayFirst = matchdayRaw.split(/<article\b/)[1] ?? "";
  assert(
    matchdayFirst.includes(firstMatch.home_team) && matchdayFirst.includes(firstMatch.away_team),
    "the matchday page opens on the newest kickoff",
  );
  assert(!past.includes("sample-local"), "past page has no sample rows");
  assert(!past.includes("last 10") && !past.includes("last ten"), "past page has no last-10 tile");
  assert(
    !past.includes("our reconstruction of the book's score table"),
    "past page drops the reconstruction clause",
  );
  if (scorecard.book_reconstruction.mean_gap != null) {
    assert(past.includes("model minus reconstructed book"), "past page shows the scoreline gap with its count");
  }
  assert(!past.toLowerCase().includes("beat the book"), "past page does not claim to beat the book");
  assert(!past.includes("The closing book has not been beaten."), "past page does not hardcode the closing book");
  const matchRow = fs.readFileSync(path.join(root, "src/components/MatchRow.astro"), "utf8");
  assert(!matchRow.includes("Book reconstructed most likely score"), "the row drops the reconstruction clause");
  assert(!matchRow.includes("This line uses the price available before kickoff"), "the row drops the blend sentence");
  assert(matchRow.includes("ClubName"), "fixture row prints each club with its name");
  const clubName = fs.readFileSync(path.join(root, "src/components/ClubName.astro"), "utf8");
  assert(clubName.includes('aria-hidden="true"'), "the colour cue is not a second label");
  assert(!clubName.includes("<img") && !clubName.includes("crest"), "the colour cue is not a crest");
  assert(clubName.includes("@keyframes cue-pop"), "the colour cue pops once");
  assert(clubName.includes("@keyframes cue-slide"), "the colour cue slides once");
  assert(clubName.includes("prefers-reduced-motion"), "the colour cue stays still when motion is reduced");
  assert(!/\.club\s*\{[^}]*animation/.test(clubName), "the club name itself does not animate");
  assert(!matchRow.includes("transition") && !matchRow.includes("@keyframes"), "the score and the fixture row do not animate");
  const strip = fs.readFileSync(path.join(root, "src/components/ProbabilityStrip.astro"), "utf8");
  assert(!strip.includes("@keyframes") && !strip.includes("animation:"), "probabilities do not animate");
  assert(!strip.includes(".model-bar .seg"), "the home slice is not model green");
  assert(!strip.includes(">= 12"), "the segment does not carry its own digit");
  assert(strip.includes("flex:0 0"), "the bar does not squeeze a 99 or 101 total");
  assert(strip.includes("sum === 100"), "a total other than 100 is printed");
  const tokens = fs.readFileSync(path.join(root, "src/styles/tokens.css"), "utf8");
  const fill = (name) => tokens.match(new RegExp(`--${name}:\\s*(#[0-9a-fA-F]{6})`))?.[1];
  const lum = (hex) => {
    const n = parseInt(hex.slice(1), 16);
    const r = (n >> 16) & 255;
    const g = (n >> 8) & 255;
    const b = n & 255;
    return 0.2126 * r + 0.7152 * g + 0.0722 * b;
  };
  const homeFill = fill("home-fill");
  const drawFill = fill("draw-fill");
  const awayFill = fill("away-fill");
  const ink = fill("ink");
  assert(homeFill && drawFill && awayFill && ink, "strip greys are set");
  assert(homeFill !== ink, "the home slice is not the hit ink");
  assert(lum(homeFill) > lum(drawFill) && lum(homeFill) > lum(awayFill), "the home slice is not darker than the others");
  const globalCss = fs.readFileSync(path.join(root, "src/styles/global.css"), "utf8");
  assert(!globalCss.includes("radial-gradient") && !globalCss.includes("linear-gradient"), "the public page has no gradient");
  assert(!globalCss.includes("box-shadow"), "the public page has no sheet shadow");
  const deskBuild = fs.readFileSync(path.join(root, "scripts/build-page-versions.mjs"), "utf8");
  assert(!deskBuild.includes("min-width: 1100px"), "the desk page does not lock a 1100px width");
  assert(/\.marks \{[^}]*flex-wrap:\s*wrap/.test(deskBuild), "hit marks can wrap");
  assert(!deskBuild.includes('gap !== "-0.069"'), "the desk build does not pin the gap");
  const howPath = path.join(root, "dist/how-it-works/index.html");
  const howHtml = fs.readFileSync(howPath, "utf8");
  assert(headingText(howHtml).join(" | ") === "How it works", "the method page has one h1, the page name");
  const howText = visibleText(howPath, howHtml);
  const shown = [...namedClubs].filter((name) => {
    const escaped = name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    return new RegExp(`(?:^|[^A-Za-z0-9'])${escaped}(?=$|[^A-Za-z0-9'])`).test(howText);
  });
  if (shown.length > 0) {
    assert(howHtml.includes("club-colour"), "how-it-works shows a flat colour cue beside a club");
  } else {
    assert(true, "how-it-works prints no club name");
  }
} else {
  assert(false, "dist is missing; run the site build before this check");
}

if (failed) {
  process.exit(1);
}
console.log("All ledger page checks passed.");
