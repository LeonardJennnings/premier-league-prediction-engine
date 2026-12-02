"""Fixture rounds: a clear, a freeze, a miss, and a tie."""

from __future__ import annotations

import loop.orchestrate as orchestrate
from loop.orchestrate import CampGrade, apply_fixture_round
from loop.run_state import new_run


def _three(first: str, second: str, third: str, withheld: tuple[int, ...] = ()) -> list[CampGrade]:
    grades = (first, second, third)
    return [
        CampGrade(camp, grade, withheld=camp in withheld)
        for camp, grade in enumerate(grades, start=1)
    ]


def test_fixture_grades_do_not_launch_agents(monkeypatch):
    def fail_launch(*_args, **_kwargs):
        raise AssertionError("launched agents")

    monkeypatch.setattr(orchestrate, "launch_agents", fail_launch)
    record = apply_fixture_round(new_run(), _three("fail", "strong pass", "fail"))
    assert record.state == "awaiting_pick"


def test_one_strong_pass_ends_awaiting_pick():
    record = apply_fixture_round(new_run(), _three("fail", "strong pass", "pass"))
    assert record.state == "awaiting_pick"
    assert record.round == 1
    assert record.pick is None
    by_camp = {version["camp"]: version for version in record.versions}
    assert by_camp[2]["cleared"] is True
    assert by_camp[3]["cleared"] is False
    assert record.pull_request_opened is False


def test_no_strong_pass_before_round_3_freezes_the_highest_and_advances():
    record = apply_fixture_round(new_run(), _three("fail", "pass", "fail"))
    assert record.state == "advancing"
    assert record.round == 1
    assert record.kept_camp == 2
    assert record.pull_request_opened is False


def test_no_strong_pass_on_round_3_ends_missed():
    record = new_run()
    record.round = 3
    apply_fixture_round(record, _three("pass", "fail", "pass"))
    assert record.state == "missed"
    assert record.pick is None
    assert record.pull_request_opened is False
    assert record.versions


def test_a_tie_keeps_the_incumbent():
    record = new_run()
    record.round = 2
    record.kept_camp = 3
    apply_fixture_round(record, _three("pass", "fail", "pass"))
    assert record.kept_camp == 3
    assert record.state == "advancing"
    new_camps = [version for version in record.versions if version["camp"] != 3]
    assert {version["diff_target"] for version in new_camps} == {"camp-3"}


def test_a_tie_with_no_incumbent_keeps_the_lower_camp_number():
    record = apply_fixture_round(new_run(), _three("fail", "pass", "pass"))
    assert record.kept_camp == 2
    assert record.state == "advancing"


def test_a_withheld_strong_pass_does_not_clear():
    record = apply_fixture_round(
        new_run(),
        _three("strong pass", "fail", "pass", withheld=(1,)),
    )
    assert record.state == "advancing"
    assert record.kept_camp == 3
    assert record.versions[0]["withheld"] is True
    assert record.versions[0]["cleared"] is False
