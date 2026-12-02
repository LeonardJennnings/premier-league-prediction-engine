"""Camp branches: fifty agents, off the live branch, re-grade after a keep."""

from __future__ import annotations

from loop.camps import AGENT_COUNT, BUILD, REGRADE, assign_after_keep, assign_camps


def test_fifty_agents_split_17_17_and_16():
    camps = assign_camps("main")
    assert sum(camp.size for camp in camps) == AGENT_COUNT
    assert [camp.size for camp in camps] == [17, 17, 16]
    agents = [agent for camp in camps for agent in camp.agents]
    assert len(agents) == 50
    assert len(set(agents)) == 50
    assert agents == list(range(1, 51))
    for camp in camps:
        assert camp.pages == ("weekend", "past", "how it works")
        assert camp.mode == BUILD


def test_camp_branches_are_not_the_live_branch():
    for live in ("main", "cursor/agent-loop", "loop/camp-1"):
        camps = assign_camps(live)
        branches = [camp.branch for camp in camps]
        assert live not in branches
        assert len(set(branches)) == 3


def test_after_a_keep_the_highest_camp_is_regrade_only():
    camps = assign_camps("main")
    kept = assign_after_keep(camps, highest_camp=2)
    by_number = {camp.number: camp for camp in kept}
    assert by_number[2].mode == REGRADE
    assert by_number[1].mode == BUILD
    assert by_number[3].mode == BUILD
    assert [camp.size for camp in kept] == [17, 17, 16]
    assert [camp.branch for camp in kept] == [camp.branch for camp in camps]
    assert sum(len(camp.agents) for camp in kept) == 50
