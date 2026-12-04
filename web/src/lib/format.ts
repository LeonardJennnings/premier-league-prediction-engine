/** Display helpers — percentages as whole numbers; tabular-friendly strings. */

import type { MatchPrediction } from "./types";

export function pct(p: number | null | undefined): string {
  if (p == null || Number.isNaN(p)) return "—";
  return String(Math.round(p * 100));
}

export function pctLabel(p: number | null | undefined): string {
  if (p == null || Number.isNaN(p)) return "—";
  return `${Math.round(p * 100)}%`;
}

export function emptyStripCopy(kind: "model" | "book"): string {
  return kind === "model" ? "No model line" : "No book line";
}

/** An opening price is not labelled as the closing book. */
export function bookStripLabel(kind: string | null | undefined): string {
  return kind === "opening" ? "Opening" : "Book";
}

function finite(p: number | null | undefined): p is number {
  return p != null && !Number.isNaN(p);
}

/** True when de-vigged home / draw / away are all present. */
export function hasBookOneXTwo(match: MatchPrediction): boolean {
  return (
    finite(match.book_p_home) &&
    finite(match.book_p_draw) &&
    finite(match.book_p_away)
  );
}

export type SecondaryPiece = {
  text: string;
  /** The model's call. The book price is not one. */
  market: "btts" | "over" | null;
};

/**
 * Both teams to score and over 2.5, in words.
 * An opening over/under price says Opening. A closing price says Book.
 * The file name and an empty book are not repeated here. The strip already says when there is no line.
 */
export function secondaryMarketPieces(match: MatchPrediction): SecondaryPiece[] {
  const pieces: SecondaryPiece[] = [
    { text: `Both teams to score ${pctLabel(match.p_btts_yes)}`, market: "btts" },
    { text: `Over 2.5 goals ${pctLabel(match.p_over_25)}`, market: "over" },
  ];
  if (finite(match.book_p_over_25)) {
    const who = match.book_kind === "opening" ? "Opening" : "Book";
    pieces.push({ text: `${who} over 2.5 goals ${pctLabel(match.book_p_over_25)}`, market: null });
  }
  return pieces;
}

export function secondaryMarketsLine(match: MatchPrediction): string {
  return `${secondaryMarketPieces(match)
    .map((piece) => piece.text)
    .join(". ")}.`;
}

export function formatKickoff(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return new Intl.DateTimeFormat("en-GB", {
    weekday: "short",
    day: "numeric",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
    timeZone: "Europe/London",
  }).format(d);
}

export function resultLabel(result: string | null | undefined): string {
  if (!result) return "—";
  if (result === "H") return "Home";
  if (result === "D") return "Draw";
  if (result === "A") return "Away";
  return result;
}
