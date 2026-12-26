"""The frontend's dependency audit excepts advisories only through a static exceptions file.

The audit tool, ``better-npm-audit``, reads the exceptions file ``.nsprc`` beside the frontend's
``package.json``. The test reads the frontend's directory for a script standing in for the file;
the audit itself needs the registry and is not run.
"""

from __future__ import annotations

import pytest

from tests import FRONTEND


@pytest.mark.full_checkout
def test_the_exceptions_are_a_static_file_never_a_script() -> None:
    # The tool prefers a JavaScript exceptions file beside it to the static one and executes it.
    for script in (".nsprc.cjs", ".nsprc.js"):
        assert not (FRONTEND / script).exists(), script
