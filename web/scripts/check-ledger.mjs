/**
 * Acceptance checks for the ledger-backed site.
 * Run via npm run check:metrics, after the static build when dist exists.
 */

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { clubColours } from "../src/lib/club-colours.ts";
import { bookStripLabel } from "../src/lib/format.ts";
import {
  bothTeamsSummary,
  exactScoreSummary,
  formatNat,
  gradeMatch,
  kickedOffWithoutScore,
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

// Clock of the committed ledger export. A kickoff before this is not upcoming.
const now = Date.parse("2026-12-02T19:57:28Z");
const days = visibleUpcoming(upcoming, now);
const upcomingMatches = days.flatMap((day) => day.matches);
assert(days.some((day) => day.matchday === 13), "matchday 13 is one group");
assert(
  days.find((day) => day.matchday === 13).matches.length === 5,
  "matchday 13 lists the five matches still to kick off",
);
assert(days.some((day) => day.matchday === 14), "matchday 14 is one group");
assert(
  days.find((day) => day.matchday === 14).matches.length === 10,
  "matchday 14 lists ten matches",
);
assert(!days.some((day) => day.matchday === 12), "matchday 12 has left the upcoming file");
assert(upcomingMatches.every((match) => Date.parse(match.kickoff_utc) > now), "no past kickoff is upcoming");
assert(
  upcomingMatches.every((match) => match.model_version !== "sample-local"),
  "upcoming ledger rows are not sample",
);
assert(!upcomingMatches.some((match) => match.match_id === 560658), "Forest v Chelsea is no longer upcoming");
assert(!upcomingMatches.some((match) => match.match_id === 560664), "Hull v Nott'm Forest has left the upcoming file");
assert(!upcomingMatches.some((match) => match.match_id === 560668), "Coventry v Ipswich has left the upcoming file");

const settledIds = settled.matchdays.flatMap((day) => day.matches).map((match) => match.match_id);
const afterKickoff = Date.parse("2026-12-02T23:05:00Z");
const kept = visibleUpcoming(upcoming, afterKickoff, settledIds).flatMap((day) => day.matches);
const stayed = [
  [560666, "Aston Villa", "Everton"],
  [560667, "Brentford", "Arsenal"],
  [560670, "Newcastle", "Man United"],
  [560671, "Bournemouth", "Brighton"],
];
for (const [id, home, away] of stayed) {
  const match = kept.find((row) => row.match_id === id);
  assert(
    match != null && match.home_team === home && match.away_team === away,
    `${home} v ${away} stays on the weekend after kickoff`,
  );
  assert(match != null && kickedOffWithoutScore(match, afterKickoff), `${home} v ${away} is kicked off with no score`);
}
const tottenhamKept = kept.find((match) => match.match_id === 560662);
assert(tottenhamKept != null, "Tottenham stays on the weekend");
assert(
  tottenhamKept != null && !kickedOffWithoutScore(tottenhamKept, afterKickoff),
  "Tottenham has not kicked off at 23:05",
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
const matchday11 = settledMatches.filter((match) => match.matchday === 11);
const matchday12 = settledMatches.filter((match) => match.matchday === 12);
const played = settledMatches.filter((match) => match.status === "settled");
const waiting = settledMatches.filter((match) => match.status === "pending");
assert(matchday11.length === 10 && matchday12.length === 10, "matchdays 11 and 12 are both in the settled file");
assert(
  matchday11.length === 10 && matchday11.every((match) => gradeMatch(match).exact === "not stored"),
  "matchday 11 exact score is not stored, not a fake miss",
);
assert(
  matchday12.length === 10 &&
    matchday12.every((match) => gradeMatch(match).exact === "hit" || gradeMatch(match).exact === "miss"),
  "matchday 12 exact score uses the stored table",
);
assert(
  played.length === 21 && played.every((match) => gradeMatch(match).actualText != null),
  "each finished row has an actual score",
);
assert(
  waiting.length === 4 && waiting.every((match) => gradeMatch(match).actualText == null),
  "a kicked-off match with no score stays pending",
);
const hull = waiting.find((match) => match.match_id === 560664);
assert(
  hull != null && hull.home_team === "Hull" && hull.away_team === "Nott'm Forest" && hull.home_goals == null,
  "Hull v Nott'm Forest is waiting for a score",
);
const coventry = played.find((match) => match.match_id === 560668);
const coventryGrade = coventry ? gradeMatch(coventry) : null;
assert(
  coventry != null && coventry.home_team === "Coventry" && coventry.away_team === "Ipswich",
  "Coventry v Ipswich is in the settled file",
);
assert(coventryGrade?.actualText === "2-0", "Coventry v Ipswich finished 2-0");
assert(coventryGrade?.scoreText === "2-1", "Coventry stored score is 2-1");
assert(coventryGrade?.exact === "miss", "Coventry stored score was not the result");
const forest = settledMatches.find((match) => match.match_id === 560658);
assert(forest.home_team === "Nott'm Forest" && forest.away_team === "Chelsea", "Forest v Chelsea is settled");
const forestGrade = gradeMatch(forest);
assert(forestGrade.actualText === "3-2", "Forest v Chelsea finished 3-2");
assert(forestGrade.scoreText === "1-1", "Forest stored score is 1-1");
assert(forestGrade.exact === "miss", "Forest stored score was not the result");

const chelsea = upcomingMatches.find((match) => match.home_team === "Chelsea" && match.away_team === "Liverpool");
const chelseaGrade = chelsea ? gradeMatch(chelsea, cellsForMatch(chelsea)) : null;
assert(
  chelseaGrade?.closeCall?.map((row) => `${row.name} ${row.pct}`).join(" and ") === "Home 37% and Away 38%",
  "Chelsea prints both probabilities",
);
assert(chelseaGrade?.resultScoreText == null && chelseaGrade?.resultScoreLabel == null, "Chelsea does not pick the away score");
assert(chelseaGrade?.scoreText === "1-1", "Chelsea stored score stays 1-1");
assert(chelseaGrade?.disagree === false, "Chelsea does not call a most likely result");
const arsenal = upcoming.matchdays
  .flatMap((day) => day.matches)
  .find((match) => match.home_team === "Brentford" && match.away_team === "Arsenal");
const arsenalGrade = arsenal ? gradeMatch(arsenal, cellsForMatch(arsenal)) : null;
assert(
  arsenalGrade?.closeCall?.map((row) => `${row.name} ${row.pct}`).join(" and ") === "Home 36% and Away 36%",
  "Brentford prints both sides at 36%",
);
assert(arsenalGrade?.resultScoreLabel == null, "Brentford does not pick a score on the rounding");
const leeds = upcomingMatches.find((match) => match.home_team === "Leeds" && match.away_team === "Ipswich");
const leedsGrade = leeds ? gradeMatch(leeds, cellsForMatch(leeds)) : null;
const leedsBar = leeds ? pctWidths({ home: leeds.p_home, draw: leeds.p_draw, away: leeds.p_away }) : null;
assert(leedsGrade?.closeCall == null && leedsGrade?.resultPct === "65%", "Leeds still names Home at 65%");
assert(leedsBar?.home === 65 && leedsBar.draw === 21 && leedsBar.away === 15, "Leeds bar uses 65, 21, 15");

const tottenham = upcomingMatches.find((match) => match.home_team === "Tottenham" && match.away_team === "Fulham");
const spurs = tottenham ? gradeMatch(tottenham, cellsForMatch(tottenham)) : null;
assert(spurs?.resultName === "Home", "Tottenham result is Home");
assert(spurs?.resultScoreLabel === "Most likely home score", "Tottenham labels the home score");
assert(spurs?.resultScoreText === "1-0", "Tottenham home score is 1-0");
assert(spurs?.scoreText === "1-1", "Tottenham stored score stays 1-1");
assert(spurs?.disagree === true, "Tottenham says the stored score is a different outcome");
assert(spurs?.resultScoreLabel !== "Most likely score", "the score under the result is not called the most likely score");

const everton = settledMatches.find((match) => match.home_team === "Everton" && match.away_team === "Liverpool");
const evertonGrade = everton ? gradeMatch(everton, cellsForMatch(everton)) : null;
assert(evertonGrade?.resultScoreText === "0-1", "Everton prints 0-1 under the result");
assert(evertonGrade?.resultScoreLabel === "Most likely away score", "Everton labels the away score");
assert(evertonGrade?.scoreText === "1-1", "Everton stored score stays 1-1");
assert(evertonGrade?.exact === "miss", "Everton does not call a printed 0-1 an exact hit");
assert(evertonGrade?.disagree === true, "Everton stored score is not the away result");

const missing = matchday11[0];
const missingGrade = gradeMatch(missing, cellsForMatch(missing));
assert(missingGrade.exact === "not stored", "a row with no stored score is not a miss");
assert(missingGrade.disagree === false, "a missing score does not disagree");
assert(missingGrade.resultScoreLabel == null, "a missing score is not given a result-score label");

if (tottenham) {
  const drawRow = {
    ...tottenham,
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
assert(resultHitSummary(settledMatches).match_count === 21, "result hits use all 21 finished matches");
assert(overUnderSummary(settledMatches).match_count === 21, "over/under uses all 21 finished matches");
const totals = overUnderSummary(settledMatches);
const finished = settledMatches.filter((match) => match.status === "settled" && match.home_goals != null);
const openingFinished = finished.filter((match) => match.book?.kind === "opening");
assert(
  openingFinished.length === 1 && openingFinished[0].match_id === 560668,
  "Coventry v Ipswich is the settled opening price",
);
assert(
  totals.closing_book_match_count === finished.length - openingFinished.length,
  "opening prices stay out of the over/under closing average",
);
assert(typeof totals.closing_book_log_loss === "number", "the closing over/under average is a loss");
assert(bookStripLabel("opening") === "Opening", "an opening price is labelled Opening");
assert(bookStripLabel("closing") === "Book", "a closing price stays Book");
assert(bookStripLabel(null) === "Book", "a missing kind stays Book");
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
assert(bothTeamsSummary(settledMatches).match_count === 21, "both-teams-to-score uses all 21 finished matches");
const gap = runningBookGap(settledMatches);
assert(gap.length === 2 && gap[1].match_count === 20, "the running gap keeps the twenty matches with a closing price");
assert(
  Math.abs(gap[1].gap - scorecard.book_comparison.gap_model_minus_closing) < 1e-9,
  "the running gap matches the scorecard gap",
);
const publishes = publishBookGaps(settledMatches);
assert(publishes.length === 2, "the closing gap is two publishes");
assert(
  publishes[0].matchday === 11 && publishes[0].match_count === 10,
  "the first publish is matchday 11",
);
assert(
  publishes[1].matchday === 12 && publishes[1].match_count === 10,
  "the second publish is matchday 12",
);
assert(
  Math.abs(
    publishes[0].gap * publishes[0].match_count +
      publishes[1].gap * publishes[1].match_count -
      scorecard.book_comparison.gap_model_minus_closing * scorecard.book_comparison.match_count,
  ) < 1e-9,
  "the two publishes add up to the scorecard gap",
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
const beforeExact = exactScoreSummary(settledMatches, cellsForMatch);
const withPostponed = exactScoreSummary([...settledMatches, postponed], cellsForMatch);
assert(withPostponed.match_count === beforeExact.match_count, "a postponed match stays out of the exact-score count");
assert(beforeExact.match_count === 11 && beforeExact.hits === 0, "exact-score tile grades the score printed on the row");
assert(
  exactScoreSummary(settledMatches).hits === beforeExact.hits,
  "the stored top scores and the score grid pick the same printed score",
);
assert(scorecard.counts.postponed === 0, "scorecard prints the postponed count");
assert(scorecard.counts.settled === 21, "scorecard prints the settled count");
assert(scorecard.counts.pending === 4, "scorecard prints the pending count");
assert(scorecard.exact_score.match_count === 11, "exact-score tile prints its match count");
assert(scorecard.exact_score.hits === 1, "exact-score tile prints the stored hits");
assert(typeof scorecard.exact_score.always_1_1_hits === "number", "always 1-1 sits on the same tile");
assert(
  "mean_printed_probability" in scorecard.exact_score,
  "average printed probability sits on the same tile",
);
for (const block of ["home_draw_away", "book_comparison", "book_reconstruction", "exact_score", "goal_error"]) {
  assert(typeof scorecard[block].match_count === "number", `${block} prints a match count`);
}
assert(scorecard.book_reconstruction.match_count === 0, "reconstructed book gap names its match count");
assert(scorecard.book_reconstruction.mean_gap === null, "no settled reconstruction is not a zero gap");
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
  assert(html.includes("Tottenham") && html.includes("Arsenal"), "production home shows a fixture still to kick off");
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
  const resultAt = spursText.indexOf("Most likely result");
  const homeScoreAt = spursText.indexOf("Most likely home score");
  const storedAt = spursText.indexOf("Most likely score");
  assert(resultAt >= 0 && homeScoreAt > resultAt, "Tottenham shows Home before the home score");
  assert(storedAt > homeScoreAt && spursText.includes("1-1"), "Tottenham keeps 1-1 visible as the stored score");
  assert(spursText.includes("are not the same outcome"), "Tottenham says the stored score disagrees");
  const chelseaText = fixtureSlice(html, "Chelsea", "Liverpool");
  const chelseaEnd = chelseaText.indexOf("Man United");
  const chelseaOnly = chelseaEnd > 0 ? chelseaText.slice(0, chelseaEnd) : chelseaText;
  assert(chelseaOnly.includes("37%") && chelseaOnly.includes("38%"), "Chelsea prints 37% and 38%");
  assert(!chelseaOnly.includes("Most likely result"), "Chelsea does not say most likely result");
  assert(!chelseaOnly.includes("Most likely away score"), "Chelsea does not pick the away score");
  assert(chelseaOnly.includes("1-1"), "Chelsea keeps the stored 1-1");
  const leedsText = fixtureSlice(html, "Leeds", "Ipswich");
  assert(leedsText.includes("Most likely result") && leedsText.includes("65%"), "Leeds sentence is 65%");
  assert(leedsText.includes("H 65 / D 21 / A 15"), "Leeds readout uses the same 65, 21, 15");
  const homeRaw = fs.readFileSync(distIndex, "utf8");
  const leedsAt = homeRaw.indexOf("Leeds");
  const leedsEnd = homeRaw.indexOf("<article", leedsAt);
  const leedsRaw = homeRaw.slice(leedsAt, leedsEnd === -1 ? leedsAt + 4000 : leedsEnd);
  assert(leedsRaw.includes("width:65%") && leedsRaw.includes("width:21%") && leedsRaw.includes("width:15%"), "Leeds home slice is 65 wide");
  assert(!leedsRaw.includes("width:64%"), "Leeds does not hand a point away from 65");
  assert(!html.includes("sample-local"), "production home has no sample rows");
  assert(!html.includes("127.0.0.1"), "production home does not call localhost");
  const pastPath = path.join(root, "dist/past/index.html");
  const past = visibleText(pastPath, fs.readFileSync(pastPath, "utf8"));
  assert(past.includes("Actual"), "past page shows actual scores");
  assert(fs.readFileSync(pastPath, "utf8").includes("club-colour"), "past page shows a flat colour cue beside a club");
  assert(past.includes("Nott'm Forest") && past.includes("3-2"), "past page shows Forest v Chelsea 3-2");
  assert(past.includes("Exact score not stored"), "past page says when the predicted score was not stored");
  const evertonText = fixtureSlice(past, "Everton", "Liverpool");
  assert(evertonText.includes("0-1"), "Everton prints 0-1");
  assert(evertonText.includes("1-1"), "Everton still shows the stored 1-1");
  assert(evertonText.includes("Most likely away score"), "Everton labels the away score");
  assert(evertonText.includes("Exact score miss"), "Everton grades the printed 0-1 as a miss");
  assert(!evertonText.includes("Exact score hit"), "Everton does not say exact score hit beside 0-1");
  const cityText = fixtureSlice(past, "Man City", "Fulham");
  assert(cityText.includes("No predicted score stored"), "matchday 11 says the score was not stored");
  assert(!cityText.includes("are not the same outcome"), "a row with no score does not disagree");
  assert(!past.includes("Exact score hit"), "no settled row marks an exact hit for a score it does not print");
  assert(past.includes("postponed"), "past page shows the postponed count");
  assert(
    past.includes(`Closing book ${formatNat(totals.closing_book_log_loss)} on ${totals.closing_book_match_count} matches`),
    "past page counts the closing over/under matches",
  );
  assert(!past.includes("on the same 21 matches"), "past page does not call the opening price a closing match");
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
    }
  }
  const coventryArticle = articleFor(pastArticles, "Coventry", "Ipswich");
  assert(coventryArticle != null && coventryArticle.includes(">Opening<"), "Coventry v Ipswich is labelled Opening");
  const forestArticle = articleFor(pastArticles, "Nott'm Forest", "Chelsea");
  assert(
    forestArticle != null && forestArticle.includes(">Book<") && !forestArticle.includes(">Opening<"),
    "a closing price stays labelled Book",
  );
  assert(!past.includes("sample-local"), "past page has no sample rows");
  assert(!past.includes("last 10") && !past.includes("last ten"), "past page has no last-10 tile");
  assert(
    past.includes(
      "our reconstruction of the book's score table from its prices, not the bookmaker's correct-score odds",
    ),
    "past page keeps the reconstruction label",
  );
  assert(past.includes("model minus reconstructed book"), "past page shows the scoreline gap with its count");
  assert(!past.toLowerCase().includes("beat the book"), "past page does not claim to beat the book");
  const matchRow = fs.readFileSync(path.join(root, "src/components/MatchRow.astro"), "utf8");
  assert(
    matchRow.includes("Book reconstructed most likely score"),
    "upcoming row can name the reconstructed score",
  );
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
  const slateCss = fs.readFileSync(path.join(root, "src/styles/match-slate.css"), "utf8");
  assert(!slateCss.includes(".model-bar .seg"), "the slate bar is not model green");
  const liveStrip = fs.readFileSync(path.join(root, "src/components/LiveWeekend.tsx"), "utf8");
  assert(!liveStrip.includes(">= 12"), "the live strip does not print a digit in the segment");
  const howPath = path.join(root, "dist/how-it-works/index.html");
  const howHtml = fs.readFileSync(howPath, "utf8");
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
