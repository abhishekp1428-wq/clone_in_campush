"""Foundation tests: the app's shared machinery. Most need only ``client``; the
housekeeping ones need real students, through the auth harness."""

from tests.auth.conftest import auth  # noqa: F401 (re-exported pytest fixture)
