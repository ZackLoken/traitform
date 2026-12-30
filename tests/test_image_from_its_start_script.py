"""The CPU image, built by ``tools/build_image.py`` and opened from ``start.sh``, on this computer.

The image is built from the commit checked out, so what is not committed is not in it. Each start
is a Compose project, an image name, a store volume and a port of its own, removed afterwards, so
that a person's Traitform on the same computer is left as it was.
"""

from __future__ import annotations

import os
import shutil
import socket
import subprocess
import sys
import uuid
from contextlib import contextmanager
from dataclasses import dataclass
from pathlib import Path
from typing import TYPE_CHECKING

import httpx
import pytest
import yaml
from traitform_web import container
from traitform_web.trust_boundary import ENTER_PATH, own_origin

from tests import REPO_ROOT
from tests._web_fixtures import code_in
from tools import build_image

if TYPE_CHECKING:
    from collections.abc import Iterator

_FIRST_BUILD_S = 1200
"""How long a test here may take, a first build of the image included. Provisional: a first build
took 232 s on one laptop, and five times that is left for a slower connection."""

pytestmark = [pytest.mark.full_checkout, pytest.mark.timeout(_FIRST_BUILD_S)]

_COMPOSE = REPO_ROOT / build_image.COMPOSE_FILE
_START = _COMPOSE.parent / "start.sh"
(_SERVICE,) = yaml.safe_load(_COMPOSE.read_text(encoding="utf-8"))["services"]
_BUILD = "cpu"
_WINDOW_PATH = "/api/window"


def _ran(
    *command: str, env: dict[str, str] | None = None
) -> subprocess.CompletedProcess[str]:
    """Run ``command`` under ``env``, this process's unless given, and return how it ended."""
    return subprocess.run(
        command,
        capture_output=True,
        text=True,
        encoding="utf-8",
        errors="replace",
        env=env,
    )


def _said(ended: subprocess.CompletedProcess[str]) -> str:
    return f"exit {ended.returncode}\n{ended.stdout}\n{ended.stderr}"


def _compose(
    env: dict[str, str], *args: str
) -> subprocess.CompletedProcess[str]:
    """Run ``docker compose`` over the start folder's compose file with ``args``, under ``env``."""
    return _ran("docker", "compose", "--file", str(_COMPOSE), *args, env=env)


def _sh() -> str:
    """Return the shell that runs ``start.sh``: the one on ``PATH``, or the one beside git.

    Fails the test where there is neither.
    """
    found = shutil.which("sh")
    git = shutil.which("git")
    if found is None and git is not None:
        beside = Path(git).parents[1] / "bin" / "sh.exe"
        found = str(beside) if beside.is_file() else None
    if found is None:
        pytest.fail(
            "no sh is on PATH and none lies beside git, and start.sh runs under one"
        )
    return found


def _start(
    env: dict[str, str], *args: str
) -> subprocess.CompletedProcess[str]:
    """Run ``start.sh`` with ``args`` and no browser, under ``env``.

    Each argument reaches sh in a variable of its own, since a Windows command line ends an
    argument to Git's sh at a line break.
    """
    handed = {
        f"TRAITFORM_TEST_ARGUMENT_{at}": arg for at, arg in enumerate(args)
    }
    words = " ".join(f'"${name}"' for name in handed)
    return _ran(
        _sh(),
        "-c",
        f'exec sh "$0" --no-browser {words}',
        _START.as_posix(),
        env={**env, **handed},
    )


@contextmanager
def _apart(image: str) -> Iterator[dict[str, str]]:
    """Yield the environment of one start of ``image`` that is apart from every other.

    It names a Compose project, a store volume and a free port of the start's own. Whatever a
    start under it made is removed on the way out.
    """
    name = f"traitform-test-{uuid.uuid4().hex[:12]}"
    with socket.socket() as free:
        free.bind(("127.0.0.1", 0))
        port = free.getsockname()[1]
    env = {
        **os.environ,
        "COMPOSE_PROJECT_NAME": name,
        "TRAITFORM_IMAGE": image,
        build_image.BUILD_VARIABLE: _BUILD,
        "TRAITFORM_STORE_VOLUME": f"{name}-store",
        "TRAITFORM_PORT": str(port),
    }
    try:
        yield env
    finally:
        removed = _compose(env, "down", "--volumes")
        assert removed.returncode == 0, _said(removed)


@pytest.fixture(scope="module")
def image() -> Iterator[str]:
    """Build the CPU image under a name of this run's own, yield the name and remove the image.

    Fails the test where Docker does not answer, the build fails or the image is not removed,
    with what was said.
    """
    if shutil.which("docker") is None or _ran("docker", "version").returncode:
        pytest.fail(
            "Docker does not answer, and these tests build and start the image; start Docker "
            "and run them again"
        )
    name = f"traitform-test-{uuid.uuid4().hex[:12]}"
    env = {**os.environ, "TRAITFORM_IMAGE": name}
    built = _ran(
        sys.executable,
        str(REPO_ROOT / "tools" / "build_image.py"),
        _BUILD,
        env=env,
    )
    assert built.returncode == 0, _said(built)
    yield name
    removed = _ran("docker", "image", "rm", _tag(name))
    assert removed.returncode == 0, _said(removed)


def _tag(image: str) -> str:
    """Return the tag the start folder's compose file gives the CPU build named ``image``."""
    named = _compose(
        {
            **os.environ,
            "TRAITFORM_IMAGE": image,
            build_image.BUILD_VARIABLE: _BUILD,
        },
        "config",
        "--images",
    )
    assert named.returncode == 0, _said(named)
    return named.stdout.strip()


@pytest.fixture(scope="module")
def folders(image: str) -> Iterator[Path]:
    """Yield a new folder for the folders a start is given, and remove it.

    It lies in the checkout's ignored ``.traitform``: Git Bash names a folder under the temporary
    folder ``/tmp/...``, which Docker Desktop on Windows does not find.
    """
    made = REPO_ROOT / ".traitform" / image
    made.mkdir(parents=True)
    try:
        yield made
    finally:
        shutil.rmtree(made)


@dataclass(frozen=True)
class _Started:
    """One running start: its environment and the two photograph folders it was given."""

    env: dict[str, str]
    photographs: Path
    odd: Path

    @property
    def origin(self) -> str:
        """The origin a browser reaches this start at."""
        return own_origin(int(self.env["TRAITFORM_PORT"]))

    def inside(
        self, user: str, *command: str
    ) -> subprocess.CompletedProcess[str]:
        """Run ``command`` in the application's container as ``user``."""
        return _compose(
            self.env, "exec", "-T", "--user", user, _SERVICE, *command
        )


@pytest.fixture(scope="module")
def started(image: str, folders: Path) -> Iterator[_Started]:
    """Start the image from ``start.sh`` over two photograph folders and an outputs' folder.

    One photograph folder's name holds what Compose reads as a variable. Each holds one file.
    """
    photographs = folders / "photographs"
    odd = folders / "dollar$x ${y}"
    outputs = folders / "outputs"
    for folder in (photographs, odd, outputs):
        folder.mkdir()
    for folder in (photographs, odd):
        (folder / "seen.txt").write_text(folder.name, encoding="utf-8")
    with _apart(image) as env:
        began = _start(
            env,
            "--photos",
            f"photographs={photographs.as_posix()}",
            "--photos",
            f"odd={odd.as_posix()}",
            "--outputs",
            outputs.as_posix(),
        )
        assert began.returncode == 0, _said(began)
        yield _Started(env, photographs, odd)


def _head_commit() -> str:
    return _ran(
        "git", "-C", str(REPO_ROOT), "rev-parse", "HEAD"
    ).stdout.strip()


@pytest.mark.parametrize(
    "stated",
    [
        (),
        (
            "--build-arg",
            "REPOSITORY=https://example.org/a.git",
            "--build-arg",
            "COMMIT=abc123",
        ),
    ],
    ids=["no commit", "a malformed commit"],
)
@pytest.mark.usefixtures("image")
def test_a_build_that_states_no_whole_commit_is_refused(
    stated: tuple[str, ...],
) -> None:
    refused = _ran(
        "docker",
        "build",
        "--progress=plain",
        # Nothing is kept of a build that is not refused.
        "--output=type=cacheonly",
        "--build-arg",
        f"BUILD={_BUILD}",
        *stated,
        "--file",
        str(REPO_ROOT / build_image.DOCKERFILE),
        str(REPO_ROOT),
    )

    assert refused.returncode != 0
    assert "SourceUnknownError" in refused.stderr, _said(refused)


def test_the_image_states_the_commit_it_was_built_from_on_its_label_and_in_its_source(
    image: str,
) -> None:
    labeled = _ran(
        "docker",
        "image",
        "inspect",
        _tag(image),
        "--format",
        '{{index .Config.Labels "org.opencontainers.image.revision"}}',
    )
    loaded = _ran(
        "docker",
        "run",
        "--rm",
        "--network",
        "none",
        _tag(image),
        "python",
        "-c",
        "from traitform_mcp.source import loaded_source; print(loaded_source().commit)",
    )

    assert labeled.stdout.strip() == _head_commit(), _said(labeled)
    assert loaded.stdout.strip() == _head_commit(), _said(loaded)


def test_the_start_script_refuses_folders_it_cannot_take_and_says_why(
    image: str, folders: Path
) -> None:
    nested = folders / "nested"
    (nested / "inner").mkdir(parents=True)
    held, inner = nested.as_posix(), (nested / "inner").as_posix()
    refusals = {
        "are not apart": ("--photos", f"a={held}", "--photos", f"b={inner}"),
        "is given to two photograph folders": (
            "--photos",
            f"a={held}",
            "--photos",
            f"a={inner}",
        ),
        "does not start over the folders it was given": (
            "--photos",
            f"Upper={held}",
        ),
        "control character": ("--photos", f"a={held}/new\nline"),
        "start.sh takes": ("--photos",),
        "already mounted": ("--photos", f"../institution={held}"),
    }

    for reason, args in refusals.items():
        with _apart(image) as env:
            refused = _start(env, *args)

        assert refused.returncode != 0, reason
        assert reason in refused.stderr, _said(refused)


def test_a_start_mounts_each_photograph_folder_as_it_was_given(
    started: _Started,
) -> None:
    for name, folder in (
        ("photographs", started.photographs),
        ("odd", started.odd),
    ):
        seen = started.inside(
            container.BACKEND_USER, "cat", f"/data/{name}/seen.txt"
        )

        assert seen.stdout == folder.name, _said(seen)
    assert [
        each.name
        for each in started.odd.parent.iterdir()
        if each.name.startswith("dollar")
    ] == [started.odd.name]


def test_the_photographs_cannot_be_written_from_inside(
    started: _Started,
) -> None:
    written = started.inside(
        container.BACKEND_USER,
        "touch",
        "/data/photographs/written-from-inside",
    )

    assert written.returncode != 0
    assert "Read-only file system" in written.stderr, _said(written)
    assert not (started.photographs / "written-from-inside").exists()


_WAY_IN = ("python", "-m", "traitform_web.container", "way-in")


def test_a_way_in_asked_for_as_the_ordinary_user_is_refused_and_names_root(
    started: _Started,
) -> None:
    refused = started.inside(container.BACKEND_USER, *_WAY_IN)

    assert refused.returncode != 0
    assert "asked for as root" in refused.stderr, _said(refused)


def test_a_browser_gets_in_by_a_way_in_once_and_not_without_a_key_or_from_another_origin(
    started: _Started,
) -> None:
    way = started.inside("root", *_WAY_IN)
    assert way.returncode == 0, _said(way)
    entering = {"code": code_in(way.stdout.strip())}
    with httpx.Client(
        base_url=started.origin,
        headers={"Origin": started.origin},
        trust_env=False,
    ) as browser:
        page = browser.get("/")
        keyless = browser.get(_WINDOW_PATH)
        first = browser.post(ENTER_PATH, json=entering)
        second = browser.post(ENTER_PATH, json=entering)
        assert first.status_code == 200, first.text
        keyed = {"Authorization": f"Bearer {first.json()['key']}"}
        window = browser.get(_WINDOW_PATH, headers=keyed)
        foreign = browser.get(
            _WINDOW_PATH,
            headers={**keyed, "Origin": "http://127.0.0.1:9999"},
        )

    assert (page.status_code, keyless.status_code) == (200, 401)
    assert second.status_code == 401
    assert window.status_code == 200, window.text
    assert window.json()["source"]["commit"] == _head_commit()
    assert foreign.status_code == 403
