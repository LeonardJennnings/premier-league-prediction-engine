"""Grade words, one job per section, and the round-2 diff target."""

from __future__ import annotations

from loop.grade import (
    GRADE_WORDS,
    Section,
    clears,
    collapse_sections,
    diff_target,
    grade_version,
)


def test_grade_words_are_fail_pass_and_strong_pass():
    assert GRADE_WORDS == ("fail", "pass", "strong pass")


def test_only_strong_pass_clears_the_default_bar():
    assert clears("strong pass") is True
    assert clears("pass") is False
    assert clears("fail") is False


def test_pass_clears_only_when_the_bar_is_pass():
    assert clears("pass", bar="pass") is True
    assert clears("strong pass", bar="pass") is True
    assert clears("fail", bar="pass") is False
    assert clears("pass", bar="strong pass") is False


def test_two_sections_with_the_same_job_become_one():
    sections = collapse_sections(
        [
            Section("Weekend", "show the weekend"),
            Section("Weekend again", "show the weekend"),
            Section("Past", "show what settled"),
        ]
    )
    jobs = [section.job for section in sections]
    assert jobs.count("show the weekend") == 1
    assert jobs == ["show the weekend", "show what settled"]
    assert sections[0].name == "Weekend"


def test_round_2_diff_names_the_kept_version_not_the_live_site():
    target = diff_target(2, kept_version="camp-1", live_site="live site")
    assert target == "camp-1"
    assert target != "live site"
    assert "live site" not in target


def test_keep_reading_still_strong_passes_when_desktop_is_adequate():
    graded = grade_version(
        keep_reading=True,
        honesty="adequate",
        desktop="adequate",
        sections=[
            Section("Weekend", "show the weekend"),
            Section("Copy of weekend", "show the weekend"),
        ],
    )
    assert graded.grade == "strong pass"
    assert graded.clears is True
    assert len(graded.sections) == 1
