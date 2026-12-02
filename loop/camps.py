"""Three camp branches. None of them is the live tree.

Fifty agents split 17, 17, and 16. Each camp owns one version of weekend,
past, and how it works. After a keep, the highest camp only re-grades.
"""

from __future__ import annotations

from dataclasses import dataclass, replace

AGENT_COUNT = 50
CAMP_SIZES = (17, 17, 16)
PAGES = ("weekend", "past", "how it works")
BUILD = "build"
REGRADE = "re-grade"


class CampError(ValueError):
    """The camp split does not match the loop."""


@dataclass(frozen=True)
class Camp:
    number: int
    size: int
    agents: tuple[int, ...]
    branch: str
    mode: str
    pages: tuple[str, ...] = PAGES


def assign_camps(live_branch: str) -> tuple[Camp, Camp, Camp]:
    """Give every agent a camp. Camp branches are not the live branch."""
    if sum(CAMP_SIZES) != AGENT_COUNT:
        raise CampError("camp sizes must use all fifty agents")
    agents = tuple(range(1, AGENT_COUNT + 1))
    camps: list[Camp] = []
    start = 0
    for number, size in enumerate(CAMP_SIZES, start=1):
        chunk = agents[start : start + size]
        start += size
        camps.append(
            Camp(
                number=number,
                size=size,
                agents=chunk,
                branch=_branch(number, live_branch),
                mode=BUILD,
            )
        )
    return (camps[0], camps[1], camps[2])


def assign_after_keep(
    camps: tuple[Camp, ...] | list[Camp],
    highest_camp: int,
) -> tuple[Camp, Camp, Camp]:
    """The highest camp is re-grade only. The other two build replacements."""
    numbers = {camp.number for camp in camps}
    if highest_camp not in numbers:
        raise CampError(f"camp {highest_camp} is not in this round")
    if len(camps) != 3:
        raise CampError("a round has three camps")
    kept = tuple(
        replace(camp, mode=REGRADE if camp.number == highest_camp else BUILD)
        for camp in camps
    )
    return (kept[0], kept[1], kept[2])


def _branch(number: int, live_branch: str) -> str:
    branch = f"loop/camp-{number}"
    if branch == live_branch:
        branch = f"loop/camp-{number}-work"
    if branch == live_branch:
        raise CampError("camp branch collided with the live branch")
    return branch
