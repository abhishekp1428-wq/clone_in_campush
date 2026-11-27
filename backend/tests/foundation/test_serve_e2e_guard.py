"""The browser tests' API empties its Redis database and removes every account when
it starts, so it refuses to run anywhere but an end-to-end store. A second lane
(``E2E_LANE``) lets two worktrees run browser tests at once without wiping each
other's run; it is held to the same rule, with its own database, Redis database
and bucket."""

from __future__ import annotations

import importlib.util
from pathlib import Path
from types import ModuleType

import pytest

SCRIPT = Path(__file__).resolve().parents[2] / "scripts" / "serve_e2e.py"


def _script() -> ModuleType:
    spec = importlib.util.spec_from_file_location("serve_e2e_under_test", SCRIPT)
    assert spec is not None
    assert spec.loader is not None
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


serve_e2e = _script()


def test_no_lane_keeps_the_defaults() -> None:
    assert serve_e2e.e2e_stores({}) == ("campus_crush_e2e", "/14", "campus-crush-media-e2e")


def test_a_lane_needs_its_own_database_redis_and_bucket() -> None:
    stores = serve_e2e.e2e_stores({"E2E_LANE": "w4", "E2E_LANE_REDIS_DB": "12"})
    assert stores == ("campus_crush_e2e_w4", "/12", "campus-crush-media-e2e-w4")


@pytest.mark.parametrize("redis_db", ["0", "14", "15", "16", "-1", "", "twelve", None])
def test_a_lane_can_never_use_redis_0_14_or_15(redis_db: str | None) -> None:
    env = {"E2E_LANE": "w4"}
    if redis_db is not None:
        env["E2E_LANE_REDIS_DB"] = redis_db
    with pytest.raises(SystemExit):
        serve_e2e.e2e_stores(env)


@pytest.mark.parametrize("lane", ["", "W4", "w-4", "w4;drop", "../x", "abcdefghi"])
def test_a_bad_lane_name_is_refused(lane: str) -> None:
    with pytest.raises(SystemExit):
        serve_e2e.e2e_stores({"E2E_LANE": lane, "E2E_LANE_REDIS_DB": "12"})
