"""The suite reads no workspace from the shell that starts it.

A child session with ``TRAITFORM_WORKSPACE`` set loads ``tests/conftest.py`` as a plugin and
collects a file written here, whose import records the value it finds.
"""

from __future__ import annotations

import os
import textwrap
from pathlib import Path

from tests import child_pytest

RECORDS_THE_WORKSPACE = textwrap.dedent(
    """
    import os
    from pathlib import Path

    Path(__file__).with_name("at_collection.txt").write_text(
        repr(os.environ.get("TRAITFORM_WORKSPACE")), encoding="utf-8"
    )


    def test_is_collected():
        pass
    """
)


def test_the_shells_workspace_is_gone_when_a_test_module_is_imported(
    tmp_path: Path,
) -> None:
    test_file = tmp_path / "test_records.py"
    test_file.write_text(RECORDS_THE_WORKSPACE, encoding="utf-8")
    proc = child_pytest(
        tmp_path,
        test_file,
        "-p",
        "tests.conftest",
        "--collect-only",
        env={
            **os.environ,
            "TRAITFORM_WORKSPACE": str(tmp_path / "shell-workspace"),
        },
        timeout=120,
    )
    assert proc.returncode == 0, proc.stdout + proc.stderr
    seen = (tmp_path / "at_collection.txt").read_text(encoding="utf-8")
    assert seen == "None"
