"""College tests sign students in through the same harness as the auth tests."""

from tests.auth.conftest import auth  # noqa: F401 (re-exported pytest fixture)
