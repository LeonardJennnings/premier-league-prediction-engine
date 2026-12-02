"""Leonard picks a cleared version. Agents do not write the bar or the pick."""

from __future__ import annotations

import inspect

import pytest

from loop.pick import (
    PickRefused,
    agent_may_write,
    agent_modules,
    pick_version,
    reject_version,
    set_bar,
)
from loop.run_state import RunRecord, mark_cleared, new_run


def _awaiting() -> RunRecord:
    record = new_run()
    mark_cleared(record)
    record.versions = [
        {"camp": 1, "grade": "pass", "withheld": False, "cleared": True},
        {"camp": 2, "grade": "strong pass", "withheld": False, "cleared": True},
        {"camp": 3, "grade": "strong pass", "withheld": True, "cleared": False},
    ]
    return record


def test_a_pick_of_a_version_that_did_not_clear_is_refused():
    record = _awaiting()
    with pytest.raises(PickRefused):
        pick_version(record, 1, actor="leonard")
    assert record.pick is None


def test_a_pick_of_a_withheld_version_is_refused():
    record = _awaiting()
    with pytest.raises(PickRefused):
        pick_version(record, 3, actor="leonard")
    assert record.pick is None


def test_a_pick_of_a_strong_pass_is_stored():
    record = _awaiting()
    pick_version(record, 2, actor="leonard")
    assert record.pick == 2
    assert record.state == "awaiting_pick"


def test_a_reject_stores_no_pick():
    record = _awaiting()
    pick_version(record, 2, actor="leonard")
    reject_version(record, actor="leonard")
    assert record.pick is None
    assert record.state == "advancing"


def test_no_agent_path_writes_the_bar_or_the_pick():
    assert agent_may_write("bar") is False
    assert agent_may_write("pick") is False
    record = _awaiting()
    for actor in ("camp", "gate", "grade", "orchestrate", "agent"):
        with pytest.raises(PickRefused):
            set_bar(record, "pass", actor=actor)
        with pytest.raises(PickRefused):
            pick_version(record, 2, actor=actor)
        with pytest.raises(PickRefused):
            reject_version(record, actor=actor)
    assert record.bar == "strong pass"
    assert record.pick is None
    for module in agent_modules():
        source = inspect.getsource(module)
        assert ".bar =" not in source
        assert ".bar=" not in source
        assert ".pick =" not in source
        assert ".pick=" not in source


def test_leonard_sets_the_bar_before_the_run():
    record = new_run()
    set_bar(record, "pass", actor="leonard")
    assert record.bar == "pass"
