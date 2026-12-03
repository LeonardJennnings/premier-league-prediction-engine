/**
 * Sanity checks for web/src/lib/metrics.ts — imports the shared module
 * (no duplicated formulae) via Node's TypeScript strip-types.
 *
 * Run: npm run check:metrics
 */

import {
  closeResults,
  topOneXTwo,
  matchBrier,
  pctWidths,
} from "../src/lib/metrics.ts";

let failed = 0;
function assert(cond, msg) {
  if (!cond) {
    console.error("FAIL:", msg);
    failed += 1;
  } else {
    console.log("ok:", msg);
  }
}

assert(topOneXTwo({ home: 0.4, draw: 0.4, away: 0.2 }) === "H", "tie H vs D prefers H");
assert(topOneXTwo({ home: 0.3, draw: 0.35, away: 0.35 }) === "D", "tie D vs A prefers D");
assert(
  Math.abs(matchBrier({ home: 1, draw: 0, away: 0 }, "H") - 0) < 1e-12,
  "perfect home Brier is 0",
);
assert(
  Math.abs(matchBrier({ home: 0, draw: 0, away: 1 }, "H") - 2 / 3) < 1e-12,
  "wrong sure-away Brier is 2/3",
);
const w = pctWidths({ home: 0.333, draw: 0.333, away: 0.334 });
assert(w.home === 33 && w.draw === 33 && w.away === 33, "a 99 sum stays 33, 33, 33");
assert(w.home + w.draw + w.away === 99, "pctWidths does not add the spare point");
const over = pctWidths({ home: 0.6478, draw: 0.2064, away: 0.1455 });
assert(over.home === 65 && over.draw === 21 && over.away === 15, "Leeds rounding is 65, 21, 15");
assert(over.home + over.draw + over.away === 101, "a 101 sum is not pulled back to 100");
const tied = pctWidths({ home: 0.3631, draw: 0.2734, away: 0.3635 });
assert(tied.home === 36 && tied.draw === 27 && tied.away === 36, "equal slices are not given the spare point");
const empty = pctWidths({ home: 0, draw: 0, away: 0 });
assert(empty.home === 0 && empty.draw === 0 && empty.away === 0, "a zero vector stays zero");
const chelsea = closeResults({ home: 0.3732, draw: 0.2504, away: 0.3763 });
assert(
  chelsea.map((row) => `${row.name} ${row.pct}`).join(" and ") === "Home 37 and Away 38",
  "Chelsea prints home and away, a point apart",
);
const brentford = closeResults({ home: 0.3631, draw: 0.2734, away: 0.3635 });
assert(
  brentford.map((row) => `${row.name} ${row.pct}`).join(" and ") === "Home 36 and Away 36",
  "Brentford prints both sides that round to 36",
);
assert(closeResults({ home: 0.6478, draw: 0.2064, away: 0.1455 }).length === 0, "Leeds is not a near tie");
const three = closeResults({ home: 0.34, draw: 0.33, away: 0.33 });
assert(
  three.map((row) => `${row.name} ${row.pct}`).join(", ") === "Home 34, Draw 33, Away 33",
  "three results within a point are all printed",
);

if (failed) {
  process.exit(1);
}
console.log("All metric checks passed.");
