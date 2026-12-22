/**
 * Read the committed ledger site files. The public page does not need an API.
 * Sample rows are allowed only when PUBLIC_SHOW_SAMPLE is exactly "1".
 */

import { pctLabel } from "./format.ts";
import { closeResults, pctWidths, topOneXTwo, type OutcomeCode } from "./metrics.ts";
import type { MatchPrediction } from "./types.ts";

export type LedgerScore = {
  home: number;
  away: number;
  probability: number;
};

export type LedgerBook = {
  kind: string;
  captured_at: string | null;
  source: string | null;
  p_home: number | null;
  p_draw: number | null;
  p_away: number | null;
  p_over_25: number | null;
  p_under_25: number | null;
};

export type LedgerMatch = {
  match_id: number;
  matchday: number | null;
  kickoff_utc: string;
  home_team: string;
  away_team: string;
  model_version: string;
  status: string;
  home_goals: number | null;
  away_goals: number | null;
  result: OutcomeCode | null;
  most_likely_score: LedgerScore | null;
  next_scores?: LedgerScore[] | null;
  p_home: number;
  p_draw: number;
  p_away: number;
  p_btts_yes: number;
  p_btts_no: number;
  p_over_25: number;
  p_under_25: number;
  lambda_home: number | null;
  lambda_away: number | null;
  score_omitted_reason: string | null;
  book: LedgerBook | null;
  model_plus_market?: {
    label: string;
    blend_weight: number | null;
    p_home: number;
    p_draw: number;
    p_away: number;
  } | null;
  book_reconstructed_score?: {
    home: number;
    away: number;
    probability: number;
    label: string;
  } | null;
};

export type MatchdayGroup<T> = {
  matchday: number | null;
  matches: T[];
};

export type LedgerFile = {
  note?: string;
  matchdays: MatchdayGroup<LedgerMatch>[];
};

export type ScorecardFile = {
  note: string;
  counts: {
    settled: number;
    pending: number;
    postponed: number;
    void: number;
  };
  home_draw_away: { match_count: number; model_log_loss: number | null };
  book_comparison: {
    match_count: number;
    model_log_loss: number | null;
    closing_book_log_loss: number | null;
    gap_model_minus_closing: number | null;
    range_95: number[] | null;
  };
  book_reconstruction?: {
    label: string;
    match_count: number;
    mean_gap: number | null;
    model_log_loss: number | null;
    reconstruction_log_loss: number | null;
    model_most_likely_hits: number;
    reconstruction_most_likely_hits: number;
  };
  exact_score: {
    match_count: number;
    hits: number;
    always_1_1_hits: number;
    mean_printed_probability: number | null;
  };
  goal_error: { match_count: number; mean_absolute_error: number | null };
};

export type ExactCall = "hit" | "miss" | "not stored";

export type MatchGrade = {
  /** Stored most likely score: the cell with the largest probability. */
  scoreText: string | null;
  scorePct: string | null;
  /** Best score inside the picked result. Never labelled "Most likely score". */
  resultScoreText: string | null;
  resultScorePct: string | null;
  resultScoreLabel: string | null;
  resultName: string;
  resultPct: string;
  /** Top results within one rounded point. The row prints these and does not name a winner. */
  closeCall: { name: string; pct: string }[] | null;
  expectedGoals: string | null;
  disagree: boolean;
  omittedReason: string | null;
  actualText: string | null;
  exact: ExactCall | null;
  resultCall: "hit" | "miss" | null;
};

const RESULT_NAME: Record<OutcomeCode, string> = {
  H: "Home",
  D: "Draw",
  A: "Away",
};

const RESULT_SCORE_LABEL: Record<OutcomeCode, string> = {
  H: "Most likely home score",
  D: "Most likely draw",
  A: "Most likely away score",
};

export function scoreOutcome(home: number, away: number): OutcomeCode {
  if (home > away) return "H";
  if (home < away) return "A";
  return "D";
}

function scoresOnRow(match: LedgerMatch, cells?: number[][] | null): LedgerScore[] {
  if (cells && cells.length) {
    const flat: LedgerScore[] = [];
    cells.forEach((row, home) => {
      row.forEach((probability, away) => {
        if (typeof probability !== "number" || Number.isNaN(probability)) return;
        flat.push({ home, away, probability });
      });
    });
    if (flat.length) return flat;
  }
  return [match.most_likely_score, ...(match.next_scores ?? [])].filter(
    (score): score is LedgerScore => score != null,
  );
}

/** Best cell of one result. A tie keeps the lower home score, then the lower away score. */
export function bestScoreOfResult(scores: LedgerScore[], result: OutcomeCode): LedgerScore | null {
  let best: LedgerScore | null = null;
  for (const score of scores) {
    if (scoreOutcome(score.home, score.away) !== result) continue;
    const closer =
      !best ||
      score.probability > best.probability + 1e-15 ||
      (Math.abs(score.probability - best.probability) <= 1e-15 &&
        (score.home < best.home || (score.home === best.home && score.away < best.away)));
    if (closer) best = score;
  }
  return best;
}

function resultTriple(match: LedgerMatch) {
  return { home: match.p_home, draw: match.p_draw, away: match.p_away };
}

function resultScoreOf(match: LedgerMatch, cells?: number[][] | null): LedgerScore | null {
  if (!match.most_likely_score) return null;
  if (closeResults(resultTriple(match)).length >= 2) return null;
  const pick = topOneXTwo(resultTriple(match));
  return bestScoreOfResult(scoresOnRow(match, cells), pick);
}

export function sampleAllowed(flag: string | undefined | null): boolean {
  return flag === "1";
}

export function kickoffMs(iso: string): number | null {
  const t = Date.parse(iso);
  return Number.isNaN(t) ? null : t;
}

/**
 * Weekend rows that are not in the settled file yet.
 * A kickoff that has passed stays here until that match_id is settled.
 * Postponed, cancelled, and already settled rows stay off this page.
 */
export function visibleUpcoming(
  file: LedgerFile,
  nowMs: number,
  settledIds?: Iterable<number>,
): MatchdayGroup<LedgerMatch>[] {
  if (!Number.isFinite(nowMs)) return [];
  const settled = settledIds instanceof Set ? settledIds : new Set(settledIds ?? []);
  return file.matchdays
    .map((day) => ({
      matchday: day.matchday,
      matches: day.matches.filter((match) => onWeekend(match, settled)),
    }))
    .filter((day) => day.matches.length > 0);
}

/** Kickoff has passed and the row still has no score. */
export function kickedOffWithoutScore(
  match: { kickoff_utc: string; home_goals?: number | null; away_goals?: number | null },
  nowMs: number,
): boolean {
  const t = kickoffMs(match.kickoff_utc);
  if (t == null || !Number.isFinite(nowMs) || t > nowMs) return false;
  return match.home_goals == null && match.away_goals == null;
}

export function flattenMatches(days: MatchdayGroup<LedgerMatch>[]): LedgerMatch[] {
  return days.flatMap((day) => day.matches);
}

/** Newest kickoff first. A tie keeps the stored order. */
export function byNewestKickoff<T extends { kickoff_utc: string }>(rows: readonly T[]): T[] {
  return rows.slice().sort((a, b) => {
    const ak = kickoffMs(a.kickoff_utc) ?? Number.NEGATIVE_INFINITY;
    const bk = kickoffMs(b.kickoff_utc) ?? Number.NEGATIVE_INFINITY;
    return bk - ak;
  });
}

/** Matchday groups, then the matches inside each group, newest kickoff first. */
export function matchdaysNewestFirst<T extends { kickoff_utc: string }>(
  days: readonly MatchdayGroup<T>[],
): MatchdayGroup<T>[] {
  const sorted = days.map((day) => ({ ...day, matches: byNewestKickoff(day.matches) }));
  return sorted.sort((a, b) => {
    const ak = kickoffMs(a.matches[0]?.kickoff_utc ?? "") ?? Number.NEGATIVE_INFINITY;
    const bk = kickoffMs(b.matches[0]?.kickoff_utc ?? "") ?? Number.NEGATIVE_INFINITY;
    return bk - ak;
  });
}

type SideCall = "hit" | "miss" | null;

/**
 * The side with the greater probability. A tie leans to yes.
 * Null until the match is settled and both scores are stored.
 */
export function derivativeMarks(match: {
  status: string;
  home_goals: number | null;
  away_goals: number | null;
  p_btts_yes: number | null;
  p_btts_no: number | null;
  p_over_25: number | null;
  p_under_25: number | null;
}): { bothTeams: SideCall; over25: SideCall } {
  if (match.status !== "settled" || match.home_goals == null || match.away_goals == null) {
    return { bothTeams: null, over25: null };
  }
  return {
    bothTeams: sideMark(match.p_btts_yes, match.p_btts_no, match.home_goals > 0 && match.away_goals > 0),
    over25: sideMark(match.p_over_25, match.p_under_25, match.home_goals + match.away_goals >= 3),
  };
}

function sideMark(yes: number | null, no: number | null, happened: boolean): SideCall {
  if (yes == null || no == null || Number.isNaN(yes) || Number.isNaN(no)) return null;
  return (yes >= no) === happened ? "hit" : "miss";
}

export function gradeMatch(match: LedgerMatch, cells?: number[][] | null): MatchGrade {
  const triple = resultTriple(match);
  const widths = pctWidths(triple);
  const close = closeResults(triple);
  const near = close.length >= 2;
  const pick = topOneXTwo(triple);
  const pickPct = pick === "H" ? widths.home : pick === "D" ? widths.draw : widths.away;
  const score = match.most_likely_score;
  const scoreCode = score ? scoreOutcome(score.home, score.away) : null;
  const resultScore = resultScoreOf(match, cells);
  const played = match.status === "settled" && match.home_goals != null && match.away_goals != null;
  let exact: ExactCall | null = null;
  if (played) {
    if (!score) exact = "not stored";
    else if (score.home === match.home_goals && score.away === match.away_goals) exact = "hit";
    else exact = "miss";
  }
  let resultCall: "hit" | "miss" | null = null;
  if (played && match.result) {
    resultCall = pick === match.result ? "hit" : "miss";
  }
  return {
    scoreText: score ? `${score.home}-${score.away}` : null,
    scorePct: score ? pctLabel(score.probability) : null,
    resultScoreText: resultScore ? `${resultScore.home}-${resultScore.away}` : null,
    resultScorePct: resultScore ? pctLabel(resultScore.probability) : null,
    resultScoreLabel: resultScore ? RESULT_SCORE_LABEL[pick] : null,
    resultName: RESULT_NAME[pick],
    resultPct: `${pickPct}%`,
    closeCall: near ? close.map((row) => ({ name: row.name, pct: `${row.pct}%` })) : null,
    expectedGoals:
      match.lambda_home != null && match.lambda_away != null
        ? `${match.lambda_home.toFixed(2)} home, ${match.lambda_away.toFixed(2)} away`
        : null,
    disagree: !near && scoreCode != null && scoreCode !== pick,
    omittedReason: score ? null : match.score_omitted_reason,
    actualText: played ? `${match.home_goals}-${match.away_goals}` : null,
    exact,
    resultCall,
  };
}

/**
 * Exact-score tally. Grades the stored most likely score.
 * The score printed under the result is not graded.
 * Postponed, pending, and rows with no stored score stay out.
 */
export function exactScoreSummary(matches: LedgerMatch[]) {
  const rows = matches.filter((match) => {
    if (match.status !== "settled" || match.home_goals == null || match.away_goals == null) return false;
    return match.most_likely_score != null;
  });
  let hits = 0;
  let always = 0;
  let stored = 0;
  for (const match of rows) {
    const score = match.most_likely_score!;
    if (score.home === match.home_goals && score.away === match.away_goals) hits += 1;
    if (match.home_goals === 1 && match.away_goals === 1) always += 1;
    stored += score.probability;
  }
  return {
    match_count: rows.length,
    hits,
    always_1_1_hits: always,
    mean_stored_probability: rows.length ? stored / rows.length : null,
  };
}

/** Correct-result hits on every settled match, with the average probability of that top pick. */
export function resultHitSummary(matches: LedgerMatch[]) {
  const rows = matches.filter(
    (match) => match.status === "settled" && match.result != null && match.home_goals != null,
  );
  let hits = 0;
  let printed = 0;
  for (const match of rows) {
    const pick = topOneXTwo({
      home: match.p_home,
      draw: match.p_draw,
      away: match.p_away,
    });
    const p = pick === "H" ? match.p_home : pick === "D" ? match.p_draw : match.p_away;
    printed += p;
    if (pick === match.result) hits += 1;
  }
  return {
    match_count: rows.length,
    hits,
    mean_top_probability: rows.length ? printed / rows.length : null,
  };
}

export function asPrediction(match: LedgerMatch): MatchPrediction {
  const book = match.book;
  return {
    match_id: match.match_id,
    home_team: match.home_team,
    away_team: match.away_team,
    kickoff_utc: match.kickoff_utc,
    matchday: match.matchday,
    competition: "PL",
    status: match.status,
    p_home: match.p_home,
    p_draw: match.p_draw,
    p_away: match.p_away,
    p_btts_yes: match.p_btts_yes,
    p_btts_no: match.p_btts_no,
    p_over_25: match.p_over_25,
    p_under_25: match.p_under_25,
    book_p_home: book?.p_home ?? null,
    book_p_draw: book?.p_draw ?? null,
    book_p_away: book?.p_away ?? null,
    book_p_over_25: book?.p_over_25 ?? null,
    book_p_under_25: book?.p_under_25 ?? null,
    book_source: book?.source ?? null,
    book_kind: book?.kind ?? null,
    published_at: "",
    as_of_date: "",
    model_version: match.model_version,
    model_plus_market: match.model_plus_market ?? null,
    book_reconstructed_score: match.book_reconstructed_score ?? null,
    home_goals: match.home_goals,
    away_goals: match.away_goals,
    result: match.result,
    settled_at: null,
  };
}

/**
 * Over/under 2.5 log loss.
 * The closing comparison uses only `book.kind === "closing"`, and only rows
 * where both the model and the book have an over and an under. Opening prices stay out.
 * A row missing either probability is left out.
 */
export function overUnderSummary(matches: LedgerMatch[]) {
  const rows = settledWithScore(matches);
  const modelLosses = rows
    .map((match) => overUnderLoss(match.p_over_25, match.p_under_25, over25(match)))
    .filter((loss): loss is number => loss != null);
  const closing = rows.filter((match) => match.book?.kind === "closing");
  const paired: { model: number; book: number }[] = [];
  for (const match of closing) {
    const happened = over25(match);
    const bookLoss = overUnderLoss(match.book?.p_over_25, match.book?.p_under_25, happened);
    const modelLoss = overUnderLoss(match.p_over_25, match.p_under_25, happened);
    if (bookLoss == null || modelLoss == null) continue;
    paired.push({ model: modelLoss, book: bookLoss });
  }
  return {
    match_count: modelLosses.length,
    model_log_loss: mean(modelLosses),
    closing_book_match_count: paired.length,
    closing_book_log_loss: mean(paired.map((row) => row.book)),
    closing_model_match_count: paired.length,
    closing_model_log_loss: mean(paired.map((row) => row.model)),
  };
}

/** The 95% range, including the clause when zero sits inside it. */
export function rangeLeadText(range: number[] | null | undefined): string {
  if (!range || range.length !== 2) return "No range until there are two matches.";
  const includes = range[0] <= 0 && range[1] >= 0 ? ", and the range includes zero" : "";
  return `95% range ${formatNat(range[0])} to ${formatNat(range[1])}${includes}.`;
}

/** A short record between the 380 and 1,140 looks is descriptive, not a skill claim. */
export function descriptiveRangeText(matchCount: number): string | null {
  if (matchCount >= 380) return null;
  return `A range on ${matchCount} settled matches is descriptive.`;
}

/** Each publish on its own. A later publish does not absorb the earlier one. */
export function publishSplitText(
  points: { matchday: number | null; match_count: number; gap: number }[],
): string {
  if (!points.length) return "No settled match has a closing price yet.";
  const word = points.length === 1 ? "publish" : "publishes";
  const parts = points.map((row) => {
    const name =
      row.matchday == null
        ? "A publish across more than one matchday, on its own,"
        : `Matchday ${row.matchday} on its own`;
    return `${name} is ${formatNat(row.gap)} over ${row.match_count} matches`;
  });
  return `${points.length} ${word}. ${parts.join(". ")}.`;
}

/** Model and closing book over/under, on the same matches. Null when either side is missing. */
export function pairedOverUnderText(totals: {
  closing_model_log_loss: number | null;
  closing_model_match_count: number;
  closing_book_log_loss: number | null;
  closing_book_match_count: number;
}): string | null {
  if (
    totals.closing_model_log_loss == null ||
    totals.closing_book_log_loss == null ||
    totals.closing_model_match_count !== totals.closing_book_match_count
  ) {
    return null;
  }
  return `Over 2.5 goals. Model ${formatNat(totals.closing_model_log_loss)} on ${totals.closing_model_match_count} matches. Closing book ${formatNat(totals.closing_book_log_loss)} on ${totals.closing_book_match_count} matches.`;
}

/** Exact-score line. Names the stored score, and omits a null average. */
export function storedScoreText(summary: {
  hits: number;
  match_count: number;
  always_1_1_hits: number;
  mean_stored_probability: number | null;
}): string {
  const avg =
    summary.mean_stored_probability == null
      ? ""
      : ` Average probability of the stored score: ${pctLabel(summary.mean_stored_probability)}.`;
  return `Stored score ${summary.hits} of ${summary.match_count}. This grades the stored most likely score.${avg} Always saying 1-1 would have hit ${summary.always_1_1_hits} of the same ${summary.match_count}. Rows with no stored score stay out of this count.`;
}

/** Both-teams-to-score log loss for the model. The book does not price this market here. */
export function bothTeamsSummary(matches: LedgerMatch[]) {
  const rows = settledWithScore(matches);
  return {
    match_count: rows.length,
    model_log_loss: mean(
      rows.map((match) => binaryLoss(match.p_btts_yes, match.p_btts_no, bothScored(match))),
    ),
  };
}

/**
 * Cumulative model-minus-closing gap after each settled matchday, in kickoff order.
 * The line is never restarted.
 */
export function runningBookGap(matches: LedgerMatch[]) {
  const rows = settledWithScore(matches)
    .filter((match) => match.book?.kind === "closing" && match.result)
    .slice()
    .sort((a, b) => a.kickoff_utc.localeCompare(b.kickoff_utc) || a.match_id - b.match_id);
  const byDay = new Map<number | null, LedgerMatch[]>();
  for (const match of rows) {
    const bucket = byDay.get(match.matchday) ?? [];
    bucket.push(match);
    byDay.set(match.matchday, bucket);
  }
  let seen = 0;
  let gapSum = 0;
  const points: { matchday: number | null; match_count: number; gap: number }[] = [];
  for (const matchday of [...byDay.keys()]) {
    for (const match of byDay.get(matchday) ?? []) {
      const modelP = resultProbability(match);
      const bookP = bookResultProbability(match);
      if (modelP == null || bookP == null) continue;
      gapSum += naturalLoss(modelP) - naturalLoss(bookP);
      seen += 1;
    }
    if (seen > 0) {
      points.push({ matchday, match_count: seen, gap: gapSum / seen });
    }
  }
  return points;
}

/**
 * Model-minus-closing gap for each publish. A publish is one model version.
 * This is not the running total: a later publish does not absorb the earlier one.
 */
export function publishBookGaps(matches: LedgerMatch[]) {
  const rows = settledWithScore(matches)
    .filter((match) => match.book?.kind === "closing" && match.result)
    .slice()
    .sort((a, b) => a.kickoff_utc.localeCompare(b.kickoff_utc) || a.match_id - b.match_id);
  const groups: LedgerMatch[][] = [];
  const index = new Map<string, number>();
  for (const match of rows) {
    let at = index.get(match.model_version);
    if (at == null) {
      at = groups.length;
      index.set(match.model_version, at);
      groups.push([]);
    }
    groups[at].push(match);
  }
  const points: {
    model_version: string;
    matchday: number | null;
    match_count: number;
    gap: number;
  }[] = [];
  for (const group of groups) {
    let gapSum = 0;
    let seen = 0;
    const days = new Set<number | null>();
    for (const match of group) {
      const modelP = resultProbability(match);
      const bookP = bookResultProbability(match);
      if (modelP == null || bookP == null) continue;
      gapSum += naturalLoss(modelP) - naturalLoss(bookP);
      seen += 1;
      days.add(match.matchday);
    }
    if (!seen) continue;
    points.push({
      model_version: group[0].model_version,
      matchday: days.size === 1 ? [...days][0] : null,
      match_count: seen,
      gap: gapSum / seen,
    });
  }
  return points;
}

export function formatNat(value: number | null | undefined): string {
  if (value == null || Number.isNaN(value)) return "not available";
  return value.toFixed(3);
}

function settledWithScore(matches: LedgerMatch[]): LedgerMatch[] {
  return matches.filter(
    (match) => match.status === "settled" && match.home_goals != null && match.away_goals != null,
  );
}

function over25(match: LedgerMatch): boolean {
  return match.home_goals! + match.away_goals! >= 3;
}

function bothScored(match: LedgerMatch): boolean {
  return match.home_goals! > 0 && match.away_goals! > 0;
}

function binaryLoss(yes: number | null, no: number | null, happened: boolean): number {
  const p = happened ? yes : no != null ? no : yes == null ? null : 1 - yes;
  return naturalLoss(p ?? 0);
}

/** Both sides are required. A missing over or under is not a loss. */
function overUnderLoss(
  over: number | null | undefined,
  under: number | null | undefined,
  happened: boolean,
): number | null {
  if (over == null || under == null || Number.isNaN(over) || Number.isNaN(under)) return null;
  return naturalLoss(happened ? over : under);
}

function resultProbability(match: LedgerMatch): number | null {
  if (match.result === "H") return match.p_home;
  if (match.result === "D") return match.p_draw;
  if (match.result === "A") return match.p_away;
  return null;
}

function bookResultProbability(match: LedgerMatch): number | null {
  const book = match.book;
  if (!book || !match.result) return null;
  if (match.result === "H") return book.p_home;
  if (match.result === "D") return book.p_draw;
  if (match.result === "A") return book.p_away;
  return null;
}

function naturalLoss(probability: number): number {
  const clipped = Math.min(Math.max(probability, 1e-15), 1);
  return -Math.log(clipped);
}

function mean(values: number[]): number | null {
  if (!values.length) return null;
  return values.reduce((sum, value) => sum + value, 0) / values.length;
}

function onWeekend(match: LedgerMatch, settledIds: Set<number>): boolean {
  if (settledIds.has(match.match_id)) return false;
  const status = match.status.toLowerCase();
  if (status === "postponed" || status === "cancelled" || status === "settled") return false;
  return kickoffMs(match.kickoff_utc) != null;
}

