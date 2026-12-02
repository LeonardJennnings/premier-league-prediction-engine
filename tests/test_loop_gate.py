"""Honesty gate: ledger numbers, a built match, and one withheld camp."""

from __future__ import annotations

import subprocess

from loop.gate import gate_camps, gate_version

_LEDGER = {
    "matchdays": [
        {
            "matchday": 13,
            "matches": [
                {"match_id": 560666, "p_home": 0.46, "p_draw": 0.27, "p_away": 0.27},
            ],
        }
    ]
}

_MATCHING = {
    "matches": [
        {"match_id": 560666, "p_home": 0.46, "p_draw": 0.27, "p_away": 0.27},
    ]
}

_CHANGED = {
    "matches": [
        {"match_id": 560666, "p_home": 0.9, "p_draw": 0.05, "p_away": 0.05},
    ]
}


def test_a_changed_probability_is_withheld():
    result = gate_version(
        camp=1,
        published=_CHANGED,
        ledger=_LEDGER,
        built=True,
    )
    assert result.withheld is True
    assert result.shown is False
    assert result.reason == "numbers"


def test_a_matching_fixture_marked_built_is_shown():
    result = gate_version(
        camp=2,
        published=_MATCHING,
        ledger=_LEDGER,
        built=True,
    )
    assert result.shown is True
    assert result.withheld is False
    assert result.reason is None


def test_one_withheld_camp_does_not_withhold_the_others():
    results = gate_camps(
        [
            {"camp": 1, "published": _CHANGED, "ledger": _LEDGER, "built": True},
            {"camp": 2, "published": _MATCHING, "ledger": _LEDGER, "built": True},
            {"camp": 3, "published": _MATCHING, "ledger": _LEDGER, "built": True},
        ]
    )
    by_camp = {result.camp: result for result in results}
    assert by_camp[1].withheld is True
    assert by_camp[1].shown is False
    assert by_camp[2].shown is True
    assert by_camp[2].withheld is False
    assert by_camp[3].shown is True
    assert by_camp[3].withheld is False


def test_gate_does_not_run_npm(monkeypatch):
    def fail_run(*_args, **_kwargs):
        raise AssertionError("npm was started")

    monkeypatch.setattr(subprocess, "run", fail_run)
    result = gate_version(
        camp=1,
        published=_MATCHING,
        ledger=_LEDGER,
        built=True,
    )
    assert result.shown is True


def test_unbuilt_version_is_withheld_without_npm():
    result = gate_version(
        camp=1,
        published=_MATCHING,
        ledger=_LEDGER,
        built=False,
    )
    assert result.withheld is True
    assert result.shown is False
    assert result.reason == "build"
