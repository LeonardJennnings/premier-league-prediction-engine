"""Open a pull request only for Leonard's pick of a cleared version.

The diff may replace the three pages and the styles and components they use.
It may not touch data/ledger/, src/jobs/, or model files. A missed run opens
nothing. This step does not push.
"""

from __future__ import annotations

from dataclasses import dataclass

from loop.grade import GRADE_WORDS, clears
from loop.run_state import RunRecord, mark_shipped, open_pull_request

_ALLOWED_PREFIXES = (
    "web/src/pages/",
    "web/src/components/",
    "web/src/styles/",
)


class PromoteRefused(ValueError):
    """This run must not open a pull request."""


@dataclass(frozen=True)
class PromoteResult:
    opened: bool
    pushed: bool
    reason: str | None = None


def git_push(*_args: object, **_kwargs: object) -> None:
    """Present so a test can see that promote never pushes."""
    raise PromoteRefused("promote does not push")


def promote(record: RunRecord, paths: list[str]) -> PromoteResult:
    """Decide whether a fixture diff may open a pull request. Never pushes."""
    refused = _refuse(record, paths)
    if refused is not None:
        return PromoteResult(opened=False, pushed=False, reason=refused)
    mark_shipped(record)
    open_pull_request(record)
    return PromoteResult(opened=True, pushed=False, reason=None)


def _refuse(record: RunRecord, paths: list[str]) -> str | None:
    if record.state == "missed":
        return "missed"
    if record.state != "awaiting_pick":
        return "state"
    if record.pick is None:
        return "missing pick"
    if not _pick_cleared(record):
        return "pick"
    if not paths:
        return "empty"
    for path in paths:
        blocked = _blocked(path)
        if blocked is not None:
            return blocked
    return None


def _pick_cleared(record: RunRecord) -> bool:
    for version in record.versions:
        if version.get("camp") != record.pick:
            continue
        if version.get("withheld"):
            return False
        word = version.get("grade")
        if word not in GRADE_WORDS:
            return False
        return clears(str(word), record.bar)
    return False


def _blocked(path: str) -> str | None:
    normal = _normal(path)
    if normal.startswith("data/ledger/") or "/data/ledger/" in f"/{normal}":
        return "ledger"
    if normal.startswith("src/jobs/") or "/src/jobs/" in f"/{normal}":
        return "jobs"
    if _is_model(normal):
        return "model"
    if not any(normal.startswith(prefix) for prefix in _ALLOWED_PREFIXES):
        return "path"
    return None


def _is_model(path: str) -> bool:
    if path.startswith("models/") or path.startswith("src/models/"):
        return True
    return "/models/" in f"/{path}" or "/src/models/" in f"/{path}"


def _normal(path: str) -> str:
    parts: list[str] = []
    for part in path.replace("\\", "/").split("/"):
        if part in ("", "."):
            continue
        if part == "..":
            if parts:
                parts.pop()
            continue
        parts.append(part)
    return "/".join(parts)
