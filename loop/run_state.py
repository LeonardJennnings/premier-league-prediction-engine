"""One record per agent-loop run.

States follow the loop: building, awaiting_pick, advancing, missed, shipped.
A resume loads that record and does not open a pull request.
"""

from __future__ import annotations

import json
from dataclasses import dataclass, field
from pathlib import Path
from typing import Any

MAX_ROUND = 3
STATES = ("building", "awaiting_pick", "advancing", "missed", "shipped")
DEFAULT_BAR = "strong pass"


class RunStateError(ValueError):
    """The record cannot take this step."""


@dataclass
class RunRecord:
    """Round, bar, grades, diff targets, and whether a version was withheld."""

    round: int = 1
    state: str = "building"
    bar: str = DEFAULT_BAR
    versions: list[dict[str, Any]] = field(default_factory=list)
    pick: int | None = None
    kept_camp: int | None = None
    pull_request_opened: bool = False

    def to_dict(self) -> dict[str, Any]:
        return {
            "round": self.round,
            "state": self.state,
            "bar": self.bar,
            "versions": list(self.versions),
            "pick": self.pick,
            "kept_camp": self.kept_camp,
            "pull_request_opened": self.pull_request_opened,
        }

    @classmethod
    def from_dict(cls, data: dict[str, Any]) -> RunRecord:
        if data.get("state") not in STATES:
            raise RunStateError(f"unknown state {data.get('state')!r}")
        return cls(
            round=int(data.get("round", 1)),
            state=str(data["state"]),
            bar=str(data.get("bar", DEFAULT_BAR)),
            versions=list(data.get("versions") or []),
            pick=data.get("pick"),
            kept_camp=data.get("kept_camp"),
            pull_request_opened=bool(data.get("pull_request_opened", False)),
        )


def new_run() -> RunRecord:
    """A run starts in building at round 1. The bar is a strong pass."""
    return RunRecord()


def save_run(record: RunRecord, path: Path) -> None:
    path = Path(path)
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(record.to_dict(), indent=2) + "\n", encoding="utf-8")


def load_run(path: Path) -> RunRecord:
    data = json.loads(Path(path).read_text(encoding="utf-8"))
    return RunRecord.from_dict(data)


def resume(path: Path) -> RunRecord:
    """Load the last saved state.

    Resume does not open a pull request. Shipping stays on the promote step.
    """
    return load_run(path)


def open_pull_request(record: RunRecord) -> None:
    """Mark that a pull request would open. Does not push, and resume never calls this."""
    record.pull_request_opened = True


def mark_cleared(record: RunRecord) -> RunRecord:
    """A shown version cleared the bar. building becomes awaiting_pick."""
    _require(record, "building")
    record.state = "awaiting_pick"
    return record


def reject(record: RunRecord) -> RunRecord:
    """Leonard rejects. A round that remains advances. Round 3 ends missed.

    A reject stores no pick.
    """
    _require(record, "awaiting_pick")
    record.pick = None
    if record.round >= MAX_ROUND:
        record.state = "missed"
    else:
        record.state = "advancing"
    return record


def start_next_round(record: RunRecord) -> RunRecord:
    """advancing becomes building at the next round. The kept camp stays."""
    _require(record, "advancing")
    if record.round >= MAX_ROUND:
        raise RunStateError("no round remains")
    record.round += 1
    record.state = "building"
    record.versions = []
    record.pick = None
    return record


def close_without_clear(record: RunRecord) -> RunRecord:
    """Nothing shown cleared. Round 3 is a miss. An earlier round advances."""
    _require(record, "building")
    record.pick = None
    if record.round >= MAX_ROUND:
        record.state = "missed"
    else:
        record.state = "advancing"
    return record


def mark_shipped(record: RunRecord) -> RunRecord:
    """A stored pick of a cleared version. awaiting_pick becomes shipped."""
    _require(record, "awaiting_pick")
    if record.pick is None:
        raise RunStateError("missing pick")
    record.state = "shipped"
    return record


def _require(record: RunRecord, state: str) -> None:
    if record.state != state:
        raise RunStateError(f"expected {state}, got {record.state}")
