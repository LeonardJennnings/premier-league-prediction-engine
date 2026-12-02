/**
 * The stored score grid. Desk and the public row both ask gradeMatch for the
 * best score of a result, and both pass the cells from here so they name the
 * same score.
 */

import { existsSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import type { LedgerMatch, LedgerScore } from "./ledger.ts";

type StoredRow = {
  match_id: number;
  model_version?: string;
  forecast_line?: string;
  most_likely_score?: LedgerScore | null;
  score_table?: { cells?: number[][] | null } | null;
};

let tables: Map<number, StoredRow[]> | null = null;

function predictionsPath(): string {
  const starts = [dirname(fileURLToPath(import.meta.url)), process.cwd()];
  for (const start of starts) {
    let dir = start;
    for (let i = 0; i < 8; i += 1) {
      const candidate = join(dir, "data", "ledger", "predictions.jsonl");
      if (existsSync(candidate)) return candidate;
      const parent = dirname(dir);
      if (parent === dir) break;
      dir = parent;
    }
  }
  throw new Error("data/ledger/predictions.jsonl was not found");
}

function loadScoreTables(): Map<number, StoredRow[]> {
  if (tables) return tables;
  const byId = new Map<number, StoredRow[]>();
  for (const line of readFileSync(predictionsPath(), "utf8").split("\n")) {
    if (!line.trim()) continue;
    const row = JSON.parse(line) as StoredRow;
    if (row.forecast_line && row.forecast_line !== "model") continue;
    if (String(row.model_version || "").endsWith("+market")) continue;
    if (!row.score_table?.cells) continue;
    const bucket = byId.get(row.match_id) ?? [];
    bucket.push(row);
    byId.set(row.match_id, bucket);
  }
  tables = byId;
  return byId;
}

export function cellsForMatch(
  match: Pick<LedgerMatch, "match_id" | "model_version" | "most_likely_score">,
): number[][] | null {
  const rows = loadScoreTables().get(match.match_id) ?? [];
  const sameVersion = rows.filter((row) => row.model_version === match.model_version);
  const pool = sameVersion.length ? sameVersion : rows;
  const stored = match.most_likely_score;
  if (stored) {
    const hit = pool.find((row) => {
      const score = row.most_likely_score;
      return (
        score != null &&
        score.home === stored.home &&
        score.away === stored.away &&
        Math.abs(score.probability - stored.probability) < 1e-9
      );
    });
    if (hit?.score_table?.cells) return hit.score_table.cells;
  }
  return pool.at(-1)?.score_table?.cells ?? null;
}
