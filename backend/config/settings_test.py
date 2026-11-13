"""Settings for the automated test suite."""

import os

os.environ["DJANGO_TESTING"] = "true"
os.environ["DJANGO_DEBUG"] = "false"
os.environ["DEFAULT_TENANT_SLUG"] = ""
os.environ["PLATFORM_ROOT_DOMAIN"] = "salons.test"

from .settings import *  # noqa: E402,F401,F403
