"""Desktop and honesty gate.

A version is withheld when it is not marked built, or when a published
probability differs from the ledger JSON. One camp's failure leaves the
other camps alone. This unit does not run npm.
"""

from __future__ import annotations

import json
from dataclasses import dataclass
from pathlib import Path
from typing import Any

PROBABILITY_KEYS = (
    "p_home",
    "p_draw",
    "p_away",
    "p_btts_yes",
    "p_btts_no",
    "p_over_25",
    "p_under_25",
)


class GateError(ValueError):
    """The gate could not read a version."""


@dataclass(frozen=True)
class GateResult:
    camp: int
    withheld: bool
    shown: bool
    reason: str | None = None


def gate_version(
    *,
    camp: int,
    published: dict[str, Any] | str | Path,
    ledger: dict[str, Any] | str | Path,
    built: bool,
    metrics_ok: bool = True,
) -> GateResult:
    """Show a version only when it is marked built and its numbers match."""
    if not built or not metrics_ok:
        reason = "build" if not built else "metrics"
        return GateResult(camp=camp, withheld=True, shown=False, reason=reason)
    try:
        differs = published_numbers_differ(published, ledger)
    except (OSError, json.JSONDecodeError, TypeError, KeyError) as exc:
        return GateResult(camp=camp, withheld=True, shown=False, reason=str(exc))
    if differs:
        return GateResult(camp=camp, withheld=True, shown=False, reason="numbers")
    return GateResult(camp=camp, withheld=False, shown=True, reason=None)


def gate_camps(versions: list[dict[str, Any]]) -> list[GateResult]:
    """Gate each camp on its own. A withheld camp does not withhold the others."""
    results: list[GateResult] = []
    for version in versions:
        camp = int(version["camp"])
        try:
            results.append(
                gate_version(
                    camp=camp,
                    published=version["published"],
                    ledger=version["ledger"],
                    built=bool(version["built"]),
                    metrics_ok=bool(version.get("metrics_ok", True)),
                )
            )
        except Exception as exc:
            results.append(
                GateResult(camp=camp, withheld=True, shown=False, reason=str(exc))
            )
    return results


def published_numbers_differ(
    published: dict[str, Any] | str | Path,
    ledger: dict[str, Any] | str | Path,
) -> bool:
    """True when a published probability is missing from the ledger or not equal to it."""
    published_rows = _by_id(_load(published))
    ledger_rows = _by_id(_load(ledger))
    if not published_rows:
        return True
    for match_id, row in published_rows.items():
        source = ledger_rows.get(match_id)
        if source is None:
            return True
        published_numbers = _numbers(row)
        if not published_numbers:
            return True
        ledger_numbers = _numbers(source)
        for key, value in published_numbers.items():
            if key not in ledger_numbers or ledger_numbers[key] != value:
                return True
    return False


def _load(document: dict[str, Any] | str | Path) -> dict[str, Any]:
    if isinstance(document, (str, Path)):
        loaded = json.loads(Path(document).read_text(encoding="utf-8"))
        if not isinstance(loaded, dict):
            raise GateError("ledger JSON must be an object")
        return loaded
    return document


def _by_id(document: dict[str, Any]) -> dict[Any, dict[str, Any]]:
    rows: dict[Any, dict[str, Any]] = {}
    for match in _iter_matches(document):
        match_id = match.get("match_id")
        if match_id is None or match_id in rows:
            continue
        rows[match_id] = match
    return rows


def _iter_matches(document: dict[str, Any]) -> list[dict[str, Any]]:
    matches: list[dict[str, Any]] = []
    raw = document.get("matches")
    if isinstance(raw, list):
        matches.extend(match for match in raw if isinstance(match, dict))
    days = document.get("matchdays")
    if isinstance(days, list):
        for day in days:
            if not isinstance(day, dict):
                continue
            day_matches = day.get("matches")
            if isinstance(day_matches, list):
                matches.extend(match for match in day_matches if isinstance(match, dict))
    return matches


def _numbers(match: dict[str, Any]) -> dict[str, Any]:
    numbers: dict[str, Any] = {}
    _take(numbers, "", match)
    blend = match.get("model_plus_market")
    if isinstance(blend, dict):
        _take(numbers, "model_plus_market.", blend)
    return numbers


def _take(numbers: dict[str, Any], prefix: str, row: dict[str, Any]) -> None:
    for key in PROBABILITY_KEYS:
        if key in row and row[key] is not None:
            numbers[f"{prefix}{key}"] = row[key]
    score = row.get("most_likely_score")
    if isinstance(score, dict) and score.get("probability") is not None:
        numbers[f"{prefix}most_likely_score.probability"] = score["probability"]
