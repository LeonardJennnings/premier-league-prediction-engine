"""Leonard sets the bar, picks, or rejects.

No agent path writes the bar or the pick. A pick is stored only for a shown
version that clears the bar. A reject stores no pick.
"""

from __future__ import annotations

import loop.camps as camps
import loop.gate as gate
import loop.grade as grade
import loop.orchestrate as orchestrate
from loop.grade import GRADE_WORDS, clears
from loop.orchestrate import CampGrade, freeze_highest
from loop.run_state import RunRecord, reject

LEONARD = "leonard"
AGENT_FIELDS = ("bar", "pick")


class PickRefused(ValueError):
    """Leonard did not accept this pick, or an agent tried to write one."""


def agent_may_write(field: str) -> bool:
    """Camps, the gate, the grade, and the orchestrator do not write these."""
    return field not in AGENT_FIELDS


def set_bar(record: RunRecord, bar: str, *, actor: str) -> RunRecord:
    """Set the bar before the run. Only Leonard can."""
    _leonard(actor)
    if bar not in ("pass", "strong pass"):
        raise PickRefused(bar)
    if record.state != "building" or record.round != 1 or record.versions:
        raise PickRefused("the bar is set before the run")
    record.bar = bar
    return record


def pick_version(record: RunRecord, camp: int, *, actor: str) -> RunRecord:
    """Store a pick of a shown version that clears the bar."""
    _leonard(actor)
    if record.state != "awaiting_pick":
        raise PickRefused("not awaiting a pick")
    version = _version(record, camp)
    if version is None:
        raise PickRefused("unknown version")
    if version.get("withheld"):
        raise PickRefused("withheld")
    word = version.get("grade")
    if word not in GRADE_WORDS or not clears(str(word), record.bar):
        raise PickRefused("did not clear")
    record.pick = int(camp)
    return record


def reject_version(record: RunRecord, *, actor: str) -> RunRecord:
    """Reject the round. The record stores no pick."""
    _leonard(actor)
    if record.state != "awaiting_pick":
        raise PickRefused("not awaiting a pick")
    _freeze_kept(record)
    reject(record)
    return record


def _leonard(actor: str) -> None:
    if actor != LEONARD:
        raise PickRefused("only Leonard sets the bar, picks, or rejects")


def _version(record: RunRecord, camp: int) -> dict | None:
    for version in record.versions:
        if version.get("camp") == camp:
            return version
    return None


def _freeze_kept(record: RunRecord) -> None:
    grades: list[CampGrade] = []
    for version in record.versions:
        word = version.get("grade")
        if word not in GRADE_WORDS:
            return
        grades.append(
            CampGrade(
                camp=int(version["camp"]),
                grade=str(word),
                withheld=bool(version.get("withheld")),
            )
        )
    if grades:
        record.kept_camp = freeze_highest(grades, incumbent=record.kept_camp)


def agent_modules() -> tuple[object, ...]:
    """Modules that build, gate, grade, and orchestrate. They do not pick."""
    return (camps, gate, grade, orchestrate)
