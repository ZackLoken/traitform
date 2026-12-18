#!/usr/bin/env python
"""Build the application's image from one commit of this checkout, for CI and for a person alike.

    python tools/build_image.py <cpu|cu132> [--revision <rev>]

It resolves ``--revision``, ``HEAD`` unless given, to one commit and uses that name from then on.
It writes ``git archive`` of the commit to a temporary folder, checks the commit the archive's
header holds, and builds ``packages/traitform-web/Dockerfile`` from what the archive holds, with
the build, the repository and the commit as build arguments, cleaned and checked by
:mod:`traitform_mcp.source`. The image is tagged with the name the start folder's compose file
gives that build. Refuses (``BuildRefusedError``) a checkout whose git folder holds
``info/attributes``, one with no remote, and an archive whose header names another commit.
"""

from __future__ import annotations

import argparse
import json
import os
import subprocess
import sys
import tarfile
import tempfile
from pathlib import Path

from traitform_mcp import source

REPO_ROOT = Path(__file__).resolve().parents[1]
"""The checkout this tool lies in, which it builds the image of."""

DOCKERFILE = Path("packages/traitform-web/Dockerfile")
"""The image's Dockerfile, relative to the checkout."""

COMPOSE_FILE = Path("packages/traitform-web/start/compose.yaml")
"""The start folder's compose file, relative to the checkout, which names each build's image."""

BUILDS = ("cpu", "cu132")
"""The builds of the image, each named for the PyTorch backend it takes: for a computer with no
NVIDIA GPU, and with CUDA 13.2 for one with."""

BUILD_VARIABLE = "TRAITFORM_BUILD"
"""The variable the compose file reads the build from, to name its image."""


class BuildRefusedError(Exception):
    """The image is not built, for the reason the message gives."""


def _text(raw: bytes) -> str:
    return raw.decode("utf-8", "surrogateescape").strip()


def exported(checkout: Path, revision: str, into: Path) -> tuple[str, str]:
    """Write the commit ``revision`` names in ``checkout`` to ``into``, and return its source.

    ``into`` gets ``git archive`` of the commit, read back into ``into / "context"``; the answer
    is the cleaned address of the checkout's remote and the commit's whole object name. Refuses
    (``BuildRefusedError``) a checkout whose git folder holds ``info/attributes``, which changes
    what an archive holds without being committed, and one with no remote; and
    (``SourceUnknownError``) what git refuses, in its words.
    """
    env = source._git_environment()
    attributes = checkout / _text(
        source._git(
            checkout, "rev-parse", "--git-path", "info/attributes", env=env
        )
    )
    if attributes.exists():
        raise BuildRefusedError(
            f"{attributes} exists, and git archive follows it, so the image would not hold the "
            "commit as it is; move it out of the git folder, then build again"
        )
    commit = source.checked_commit(
        _text(
            source._git(
                checkout,
                "rev-parse",
                "--verify",
                "--end-of-options",
                f"{revision}^{{commit}}",
                env=env,
            )
        )
    )
    repository = source._repository(checkout, env)
    if repository is None:
        raise BuildRefusedError(
            f"the checkout {checkout} has no remote, and an image states the repository it is "
            "built from; add the remote it was cloned from, then build again"
        )
    no_attributes = into / "no-attributes"
    no_attributes.touch()
    archive = into / "source.tar"
    source._git(
        checkout,
        "-c",
        f"core.attributesFile={no_attributes}",
        "archive",
        "--format=tar",
        f"--output={archive}",
        commit,
        env=env,
    )
    unpacked(archive, commit, into / "context")
    return repository, commit


def unpacked(archive: Path, commit: str, context: Path) -> None:
    """Write what the tar file ``archive`` holds into ``context``, a folder not there yet.

    Refuses (``BuildRefusedError``) an archive whose header names a commit other than ``commit``,
    writing nothing.
    """
    with tarfile.open(archive) as tar:
        header = tar.pax_headers.get("comment")
        if header != commit:
            raise BuildRefusedError(
                f"the archive's header names the commit {header!r}, not {commit}, so it "
                "does not hold the commit the image would state"
            )
        context.mkdir()
        tar.extractall(context, filter="data")


def image_name(context: Path, build: str) -> str:
    """Return the name the compose file in ``context`` gives the image of ``build``."""
    stated = subprocess.run(
        [
            "docker",
            "compose",
            "--file",
            str(context / COMPOSE_FILE),
            "config",
            "--format",
            "json",
        ],
        capture_output=True,
        text=True,
        check=True,
        env={**os.environ, BUILD_VARIABLE: build},
    )
    (service,) = json.loads(stated.stdout)["services"].values()
    return str(service["image"])


def main(argv: list[str]) -> int:
    """Build the image ``argv`` asks for, and return docker's exit code, or 1 when refused."""
    parser = argparse.ArgumentParser(
        prog="python tools/build_image.py", description=__doc__.splitlines()[0]
    )
    parser.add_argument("build", choices=BUILDS)
    parser.add_argument(
        "--revision",
        default="HEAD",
        help="the commit to build, or a name git resolves to one (default: HEAD)",
    )
    args = parser.parse_args(argv)
    with tempfile.TemporaryDirectory() as folder:
        try:
            repository, commit = exported(
                REPO_ROOT, args.revision, Path(folder)
            )
        except (BuildRefusedError, source.SourceUnknownError) as refused:
            print(f"error: {refused}", file=sys.stderr)
            return 1
        context = Path(folder) / "context"
        tag = image_name(context, args.build)
        print(f"Building {tag} from {commit} of {repository}", flush=True)
        return subprocess.run(
            [
                "docker",
                "build",
                "--progress=plain",
                "--file",
                str(context / DOCKERFILE),
                "--build-arg",
                f"BUILD={args.build}",
                "--build-arg",
                f"REPOSITORY={repository}",
                "--build-arg",
                f"COMMIT={commit}",
                "--tag",
                tag,
                str(context),
            ]
        ).returncode


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
