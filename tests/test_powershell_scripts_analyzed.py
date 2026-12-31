"""Every tracked PowerShell script passes PSScriptAnalyzer under its default rules."""

from __future__ import annotations

import shutil
import subprocess

import pytest

from tests import REPO_ROOT, tracked


@pytest.mark.full_checkout
def test_the_script_analyzer_finds_nothing_in_any_tracked_powershell_script() -> (
    None
):
    pwsh = shutil.which("pwsh")
    if pwsh is None:
        pytest.fail(
            "no pwsh is on PATH, and the script analyzer runs under PowerShell with its "
            "PSScriptAnalyzer module installed"
        )
    scripts = tracked(REPO_ROOT, ["*.ps1"])
    assert "packages/traitform-web/start/start.ps1" in scripts

    for script in scripts:
        analyzed = subprocess.run(
            [
                pwsh,
                "-NoProfile",
                "-NonInteractive",
                "-Command",
                f"Invoke-ScriptAnalyzer -Path '{REPO_ROOT / script}' -EnableExit",
            ],
            capture_output=True,
            text=True,
        )

        assert analyzed.returncode == 0, (
            f"{script}\n{analyzed.stdout}\n{analyzed.stderr}"
        )
