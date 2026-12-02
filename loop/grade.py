"""Grade words and the diff against the version a camp beat.

Words are fail, pass, and strong pass. Only a strong pass clears the default
bar. A pass clears only when the bar was set to pass. Two sections that do
the same job become one before the version is shown. Round 1 diffs against
the live site. A later round names the kept version.
"""

from __future__ import annotations

from dataclasses import dataclass

from loop.run_state import DEFAULT_BAR

GRADE_WORDS = ("fail", "pass", "strong pass")
LIVE_SITE = "live site"
_WEAKER_SCORES = ("adequate", "strong")


class GradeError(ValueError):
    """A grade word or a diff target is not one this loop uses."""


@dataclass(frozen=True)
class Section:
    name: str
    job: str


@dataclass(frozen=True)
class GradedVersion:
    grade: str
    sections: tuple[Section, ...]
    clears: bool


def clears(grade: str, bar: str = DEFAULT_BAR) -> bool:
    """Strong pass clears the default bar. Pass clears only a pass bar."""
    if grade not in GRADE_WORDS:
        raise GradeError(grade)
    if bar == "strong pass":
        return grade == "strong pass"
    if bar == "pass":
        return grade in ("pass", "strong pass")
    raise GradeError(bar)


def collapse_sections(sections: list[Section]) -> list[Section]:
    """Keep the first section for each job. A repeated job is dropped."""
    kept: list[Section] = []
    seen: set[str] = set()
    for section in sections:
        if section.job in seen:
            continue
        seen.add(section.job)
        kept.append(section)
    return kept


def grade_version(
    *,
    keep_reading: bool,
    honesty: str,
    desktop: str,
    sections: list[Section],
    bar: str = DEFAULT_BAR,
) -> GradedVersion:
    """Strong pass means a hiring manager would keep reading.

    Honesty and desktop feel are scored and may be weaker. They do not
    block a strong pass. A repeated section job is removed first.
    """
    shown = collapse_sections(sections)
    if keep_reading:
        word = "strong pass"
    elif honesty == "fail" or desktop == "fail":
        word = "fail"
    elif honesty in _WEAKER_SCORES and desktop in _WEAKER_SCORES:
        word = "pass"
    else:
        raise GradeError("honesty and desktop are fail, adequate, or strong")
    if word not in GRADE_WORDS:
        raise GradeError(word)
    return GradedVersion(grade=word, sections=tuple(shown), clears=clears(word, bar))


def diff_target(
    round_number: int,
    *,
    kept_version: str | None = None,
    live_site: str = LIVE_SITE,
) -> str:
    """Name the version this round's diff is against."""
    if round_number <= 1:
        return live_site
    if not kept_version:
        raise GradeError("a later round names the kept version")
    return kept_version
