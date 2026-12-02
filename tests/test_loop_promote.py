"""Promote opens a page diff for a cleared pick, and does not push."""

from __future__ import annotations

import loop.promote as promote_module
from loop.promote import promote
from loop.run_state import close_without_clear, mark_cleared, new_run

_PAGES = [
    "web/src/pages/index.astro",
    "web/src/pages/past.astro",
    "web/src/pages/how-it-works.astro",
]


def _awaiting_pick():
    record = new_run()
    mark_cleared(record)
    record.versions = [
        {"camp": 1, "grade": "strong pass", "withheld": False, "cleared": True},
    ]
    record.pick = 1
    return record


def test_missing_pick_opens_nothing():
    record = new_run()
    mark_cleared(record)
    assert record.pick is None
    result = promote(record, _PAGES)
    assert result.opened is False
    assert result.pushed is False
    assert result.reason == "missing pick"
    assert record.state == "awaiting_pick"
    assert record.pull_request_opened is False


def test_refuses_when_state_is_not_awaiting_pick():
    record = new_run()
    result = promote(record, _PAGES)
    assert result.opened is False
    assert result.pushed is False
    assert result.reason == "state"
    assert record.pull_request_opened is False


def test_a_page_only_diff_is_allowed(monkeypatch):
    pushed: list[object] = []
    monkeypatch.setattr(promote_module, "git_push", lambda *args, **kwargs: pushed.append(args))
    record = _awaiting_pick()
    result = promote(record, _PAGES)
    assert result.opened is True
    assert result.pushed is False
    assert pushed == []
    assert record.state == "shipped"
    assert record.pull_request_opened is True


def test_a_ledger_diff_is_refused():
    record = _awaiting_pick()
    result = promote(record, [*_PAGES, "data/ledger/predictions.jsonl"])
    assert result.opened is False
    assert result.pushed is False
    assert result.reason == "ledger"
    assert record.state == "awaiting_pick"
    assert record.pull_request_opened is False


def test_a_jobs_diff_is_refused():
    record = _awaiting_pick()
    result = promote(record, ["web/src/pages/index.astro", "src/jobs/publish.py"])
    assert result.opened is False
    assert result.reason == "jobs"
    assert record.pull_request_opened is False


def test_a_model_diff_is_refused():
    record = _awaiting_pick()
    result = promote(
        record,
        [
            "web/src/pages/index.astro",
            "src/models/dixon_coles.py",
            "models/dc-20261123-e6a133cc/model.json",
        ],
    )
    assert result.opened is False
    assert result.reason == "model"
    assert record.state == "awaiting_pick"


def test_a_missed_run_opens_nothing():
    record = new_run()
    record.round = 3
    close_without_clear(record)
    record.pick = 1
    result = promote(record, _PAGES)
    assert record.state == "missed"
    assert result.opened is False
    assert result.pushed is False
    assert result.reason == "missed"
    assert record.pull_request_opened is False
