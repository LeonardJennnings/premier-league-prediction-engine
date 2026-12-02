"""Run record: states, round 3 endings, and a resume that opens nothing."""

from __future__ import annotations

import loop.run_state as run_state
from loop.run_state import (
    close_without_clear,
    mark_cleared,
    new_run,
    reject,
    resume,
    save_run,
    start_next_round,
)


def test_new_run_starts_building_at_round_1():
    record = new_run()
    assert record.state == "building"
    assert record.round == 1
    assert record.bar == "strong pass"
    assert record.pick is None
    assert record.pull_request_opened is False


def test_a_clear_moves_the_run_to_awaiting_pick():
    record = new_run()
    mark_cleared(record)
    assert record.state == "awaiting_pick"
    assert record.round == 1


def test_reject_with_rounds_left_advances_then_builds_the_next_round():
    record = new_run()
    mark_cleared(record)
    reject(record)
    assert record.state == "advancing"
    assert record.pick is None
    assert record.round == 1
    start_next_round(record)
    assert record.state == "building"
    assert record.round == 2
    assert record.pick is None


def test_reject_on_round_3_ends_missed():
    record = new_run()
    record.round = 3
    mark_cleared(record)
    reject(record)
    assert record.state == "missed"
    assert record.pick is None
    assert record.pull_request_opened is False


def test_three_round_miss_ends_missed():
    record = new_run()
    record.round = 3
    close_without_clear(record)
    assert record.state == "missed"
    assert record.pick is None
    assert record.pull_request_opened is False


def test_resume_loads_the_same_state_and_does_not_open_a_pull_request(tmp_path, monkeypatch):
    path = tmp_path / "run.json"
    record = new_run()
    record.round = 2
    mark_cleared(record)
    record.versions = [
        {
            "camp": 1,
            "grade": "strong pass",
            "withheld": False,
            "diff_target": "camp-2",
        }
    ]
    record.kept_camp = 2
    save_run(record, path)

    opened: list[str] = []
    monkeypatch.setattr(
        run_state,
        "open_pull_request",
        lambda rec: opened.append(rec.state),
    )

    loaded = resume(path)
    assert loaded.state == "awaiting_pick"
    assert loaded.round == 2
    assert loaded.bar == record.bar
    assert loaded.versions == record.versions
    assert loaded.kept_camp == 2
    assert loaded.pick is None
    assert loaded.pull_request_opened is False
    assert opened == []
