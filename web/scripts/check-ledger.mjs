/**
 * Acceptance checks for the ledger-backed site.
 * Run via npm run check:metrics, after the static build when dist exists.
 */

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { clubColours } from "../src/lib/club-colours.ts";
import {
  bothTeamsSummary,
  exactScoreSummary,
  gradeMatch,
  overUnderSummary,
  resultHitSummary,
  runningBookGap,
  sampleAllowed,
  visibleUpcoming,
} from "../src/lib/ledger.ts";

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
assert(resultHitSummary(settledMatches).match_count === 21, "result hits use all 21 finished matches");
assert(overUnderSummary(settledMatches).match_count === 21, "over/under uses all 21 finished matches");
assert(bothTeamsSummary(settledMatches).match_count === 21, "both-teams-to-score uses all 21 finished matches");
const gap = runningBookGap(settledMatches);
assert(gap.length === 2 && gap[1].match_count === 20, "the running gap keeps the twenty matches with a closing price");
assert(
  Math.abs(gap[1].gap - scorecard.book_comparison.gap_model_minus_closing) < 1e-9,
  "the running gap matches the scorecard gap",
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
assert(beforeExact.match_count === 11 && beforeExact.hits === 1, "exact-score tile counts the eleven stored scores");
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
  assert(!html.includes("sample-local"), "production home has no sample rows");
  assert(!html.includes("127.0.0.1"), "production home does not call localhost");
  const pastPath = path.join(root, "dist/past/index.html");
  const past = visibleText(pastPath, fs.readFileSync(pastPath, "utf8"));
  assert(past.includes("Actual"), "past page shows actual scores");
  assert(fs.readFileSync(pastPath, "utf8").includes("club-colour"), "past page shows a flat colour cue beside a club");
  assert(past.includes("Nott'm Forest") && past.includes("3-2"), "past page shows Forest v Chelsea 3-2");
  assert(past.includes("Exact score not stored"), "past page says when the predicted score was not stored");
  assert(past.includes("postponed"), "past page shows the postponed count");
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
