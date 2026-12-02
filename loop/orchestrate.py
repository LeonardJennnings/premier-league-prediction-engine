"""End a round from fixture grades.

This does not launch agents. One shown version that clears the bar waits
for a pick. None clearing freezes the highest and advances, or ends missed
on round 3. A tie keeps the incumbent. If neither tied camp is the
incumbent, the lower camp number wins.
"""

from __future__ import annotations

from dataclasses import dataclass

from loop.grade import GRADE_WORDS, LIVE_SITE, clears, diff_target
from loop.run_state import RunRecord, close_without_clear, mark_cleared

_RANK = {"fail": 0, "pass": 1, "strong pass": 2}


class OrchestrateError(ValueError):
    """The fixture round cannot be applied."""


@dataclass(frozen=True)
class CampGrade:
    camp: int
    grade: str
    withheld: bool = False


def launch_agents(*_args: object, **_kwargs: object) -> None:
    """The fixture path has no agents to launch."""
    raise OrchestrateError("fixture grades do not launch agents")


def apply_fixture_round(record: RunRecord, grades: list[CampGrade]) -> RunRecord:
    """Apply three fixture grades. Does not launch agents."""
    if record.state != "building":
        raise OrchestrateError(f"expected building, got {record.state}")
    _check_grades(grades)

    record.versions = [_version(record, item) for item in grades]
    record.kept_camp = freeze_highest(grades, incumbent=record.kept_camp)
    if any(version["cleared"] for version in record.versions):
        mark_cleared(record)
        return record
    close_without_clear(record)
    return record


def freeze_highest(grades: list[CampGrade], *, incumbent: int | None) -> int:
    """Pick the camp that stays. A tie keeps the incumbent."""
    shown = [item for item in grades if not item.withheld]
    pool = shown if shown else list(grades)
    if not pool:
        raise OrchestrateError("nothing to freeze")
    best = max(_RANK[item.grade] for item in pool)
    tied = [item.camp for item in pool if _RANK[item.grade] == best]
    if incumbent is not None and incumbent in tied:
        return incumbent
    return min(tied)


def _version(record: RunRecord, item: CampGrade) -> dict[str, object]:
    cleared = (not item.withheld) and clears(item.grade, record.bar)
    return {
        "camp": item.camp,
        "grade": item.grade,
        "withheld": item.withheld,
        "cleared": cleared,
        "diff_target": _diff_for(record, item.camp),
    }


def _diff_for(record: RunRecord, camp: int) -> str:
    """Round 1 names the live site. A new version later names the kept one.

    The frozen camp keeps the label from the round it became highest. This
    record has no earlier label once a new round starts, so the frozen camp
    is not relabelled as if it had beaten itself.
    """
    if record.round <= 1 or record.kept_camp is None:
        return diff_target(1, live_site=LIVE_SITE)
    if camp == record.kept_camp:
        return LIVE_SITE
    return diff_target(record.round, kept_version=f"camp-{record.kept_camp}")


def _check_grades(grades: list[CampGrade]) -> None:
    camps = sorted(item.camp for item in grades)
    if camps != [1, 2, 3]:
        raise OrchestrateError("a round grades camps 1, 2, and 3")
    for item in grades:
        if item.grade not in GRADE_WORDS:
            raise OrchestrateError(item.grade)
