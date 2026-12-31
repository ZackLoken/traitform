"""The commit the loaded Traitform code is from, read once for the life of the process.

Installed packages each carry :data:`SOURCE_FILE`, which their build wrote with the repository and
the commit. Packages loaded from a checkout are asked of git: the commit, the checkout's remote,
and a digest of the files under ``packages/`` that differ from the commit.
"""

from __future__ import annotations

import hashlib
import importlib.util
import json
import os
import re
import subprocess
from dataclasses import dataclass
from pathlib import Path
from urllib.parse import urlsplit, urlunsplit

SOURCE_FILE = "_source.json"
"""The file beside an installed package's ``__init__.py`` holding its repository and commit."""

REQUIRED = ("traitform_store", "traitform_annotation", "traitform_mcp")
"""The packages whose source is stated, each of which is loaded."""

PACKAGES = (*REQUIRED, "traitform_web")
"""The packages whose source is stated, the last where it is installed."""

_COMMIT = re.compile(r"[0-9a-f]{40}|[0-9a-f]{64}")
_SCP_FORM = re.compile(r"(?:[^@/:]+@)?(?P<host>[^/:]+):(?P<path>.+)")


class SourceUnknownError(Exception):
    """The loaded code's commit cannot be stated, for the reason the message gives."""


@dataclass(frozen=True)
class Source:
    """Where the loaded code is from.

    ``repository`` is the checkout's remote, or nothing where it has none; ``commit`` its whole
    object name; ``changes`` a sha256 of what differs from it under ``packages/``, or nothing for
    clean code.
    """

    repository: str | None
    commit: str
    changes: str | None


def clean_repository(address: str) -> str:
    """Return ``address``, a URL or ``user@host:path``, without its sign-in, query and fragment.

    Refuses (``SourceUnknownError``) an empty one.
    """
    if not address.strip():
        raise SourceUnknownError("the repository's address is empty")
    parts = urlsplit(address)
    if parts.scheme and parts.netloc:
        host = parts.netloc.rpartition("@")[2]
        return urlunsplit((parts.scheme, host, parts.path, "", ""))
    scp = _SCP_FORM.fullmatch(address)
    if scp is not None:
        return f"{scp['host']}:{scp['path']}"
    return address


def checked_commit(commit: str) -> str:
    """Return ``commit``, refusing (``SourceUnknownError``) one that is not a whole object name."""
    if _COMMIT.fullmatch(commit) is None:
        raise SourceUnknownError(
            f"the commit {commit!r} is not a whole object name of 40 or 64 lowercase "
            "hexadecimal digits"
        )
    return commit


def write_source_file(package: Path, repository: str, commit: str) -> Path:
    """Write :data:`SOURCE_FILE` into the folder ``package`` and return it.

    The repository is written cleaned. Refuses (``SourceUnknownError``) a missing or malformed
    value, writing nothing.
    """
    written = {
        "repository": clean_repository(repository),
        "commit": checked_commit(commit),
    }
    file = package / SOURCE_FILE
    file.write_text(
        json.dumps(written, indent=2) + "\n", encoding="utf-8", newline="\n"
    )
    return file


def read_source_file(file: Path) -> tuple[str, str]:
    """Return the repository and the commit ``file`` holds.

    Refuses (``SourceUnknownError``) a file that does not read as one :func:`write_source_file`
    writes.
    """
    try:
        held = json.loads(file.read_text(encoding="utf-8"))
        repository, commit = held["repository"], held["commit"]
    except (OSError, ValueError, KeyError, TypeError) as exc:
        raise SourceUnknownError(f"{file} does not read: {exc!r}") from exc
    if (
        set(held) != {"repository", "commit"}
        or clean_repository(repository) != repository
    ):
        raise SourceUnknownError(
            f"{file} holds more or other than a clean repository and a commit"
        )
    try:
        return repository, checked_commit(commit)
    except SourceUnknownError as exc:
        raise SourceUnknownError(f"{file}: {exc}") from exc


def git_environment() -> dict[str, str]:
    """Return this process's environment without the variables that name a repository for git."""
    try:
        local = subprocess.run(
            ["git", "rev-parse", "--local-env-vars"],
            capture_output=True,
            text=True,
            check=True,
        ).stdout.split()
    except FileNotFoundError as exc:
        raise SourceUnknownError(
            "git is not installed, and the code is not installed"
        ) from exc
    return {
        name: value for name, value in os.environ.items() if name not in local
    }


def git(checkout: Path, *args: str, env: dict[str, str]) -> bytes:
    """Return what git prints for ``args`` in ``checkout``, refusing with git's own words."""
    done = subprocess.run(
        ["git", "-C", str(checkout), "-c", "core.fileMode=false", *args],
        capture_output=True,
        env=env,
    )
    if done.returncode != 0:
        words = done.stderr.decode("utf-8", "replace").strip()
        raise SourceUnknownError(
            f"git refused {' '.join(args)!r} in {checkout}: {words}"
        )
    return done.stdout


def decoded(raw: bytes) -> str:
    """Return what git printed, ``raw``, as text, a byte that is no UTF-8 kept, ends stripped."""
    return raw.decode("utf-8", "surrogateescape").strip()


def _checkout_of(package: Path) -> Path | None:
    """Return the folder holding a ``.git`` above ``package``, or nothing where none does."""
    return next(
        (folder for folder in package.parents if (folder / ".git").exists()),
        None,
    )


def remote_repository(checkout: Path, env: dict[str, str]) -> str | None:
    """Return the cleaned address of the remote ``origin``, or of the only remote there is."""
    remotes = decoded(git(checkout, "remote", env=env)).split()
    if not remotes:
        return None
    if "origin" in remotes:
        name = "origin"
    elif len(remotes) == 1:
        (name,) = remotes
    else:
        raise SourceUnknownError(
            f"the checkout {checkout} has no remote named origin and several others: "
            f"{', '.join(remotes)}"
        )
    return clean_repository(
        decoded(
            git(checkout, "config", "--get", f"remote.{name}.url", env=env)
        )
    )


def _changes(checkout: Path, env: dict[str, str]) -> str | None:
    """Return a sha256 of what differs from the commit under ``packages/``, or nothing.

    It is over a JSON list, in path order, of each changed file and each untracked one the
    repository's own ``.gitignore`` files leave in, with the sha256 of its bytes, or nothing for
    one deleted.
    """
    changed = git(
        checkout,
        "diff",
        "--name-only",
        "--no-renames",
        "--no-ext-diff",
        "--no-textconv",
        "-z",
        "HEAD",
        "--",
        "packages/",
        env=env,
    )
    untracked = git(
        checkout,
        "ls-files",
        "--others",
        "--exclude-per-directory=.gitignore",
        "-z",
        "--",
        "packages/",
        env=env,
    )
    paths = sorted(
        {decoded(path) for path in (changed + untracked).split(b"\0") if path}
    )
    if not paths:
        return None
    listed = [
        [
            path,
            hashlib.sha256((checkout / path).read_bytes()).hexdigest()
            if (checkout / path).is_file()
            else None,
        ]
        for path in paths
    ]
    return hashlib.sha256(json.dumps(listed).encode()).hexdigest()


def _from_checkout(loaded: dict[str, Path]) -> Source:
    """Return the source of packages loaded from one checkout, each at its place in the commit."""
    env = git_environment()
    toplevels = {
        name: Path(
            decoded(git(file.parent, "rev-parse", "--show-toplevel", env=env))
        )
        for name, file in loaded.items()
    }
    if len({folder.resolve() for folder in toplevels.values()}) > 1:
        raise SourceUnknownError(
            "the packages are loaded from more than one checkout: "
            + ", ".join(
                f"{name} from {folder}" for name, folder in toplevels.items()
            )
        )
    checkout = next(iter(toplevels.values()))
    for name, file in loaded.items():
        place = file.resolve().relative_to(checkout.resolve()).as_posix()
        if not place.startswith("packages/") or not git(
            checkout, "ls-tree", "--name-only", "HEAD", "--", place, env=env
        ):
            raise SourceUnknownError(
                f"{name} is loaded from {file}, which is not in the commit of the checkout "
                f"{checkout} at its place under packages/"
            )
    return Source(
        repository=remote_repository(checkout, env),
        commit=checked_commit(
            decoded(git(checkout, "rev-parse", "HEAD", env=env))
        ),
        changes=_changes(checkout, env),
    )


def _from_files(loaded: dict[str, Path]) -> Source:
    """Return the source the installed packages' files state, where they agree in one folder."""
    folders = {file.parent.parent.resolve() for file in loaded.values()}
    if len(folders) > 1:
        raise SourceUnknownError(
            "the packages are installed in more than one folder: "
            + ", ".join(
                f"{name} in {file.parent.parent}"
                for name, file in loaded.items()
            )
        )
    stated = {
        name: read_source_file(file.parent / SOURCE_FILE)
        for name, file in loaded.items()
    }
    if len(set(stated.values())) > 1:
        raise SourceUnknownError(
            "the installed packages do not agree on their source: "
            + ", ".join(
                f"{name} states {commit}"
                for name, (_, commit) in stated.items()
            )
        )
    repository, commit = next(iter(stated.values()))
    return Source(repository=repository, commit=commit, changes=None)


def source_of(loaded: dict[str, Path]) -> Source:
    """Return the source of the packages whose loaded ``__init__.py`` files ``loaded`` names.

    Every package has :data:`SOURCE_FILE` and none is in a checkout, or none has it. Refuses
    (``SourceUnknownError``) a package of :data:`REQUIRED` not named; a package with both, saying to
    delete the file; some with the file
    and some without; installed packages in two folders or that disagree; packages from two
    checkouts; one not in the commit at its place under ``packages/``; a checkout with several
    remotes and no ``origin``; and anything git refuses, in git's words.
    """
    missing = [name for name in REQUIRED if name not in loaded]
    if missing:
        raise SourceUnknownError(
            f"{', '.join(missing)} is not found, so the code is not whole"
        )
    with_file = sorted(
        name
        for name, file in loaded.items()
        if (file.parent / SOURCE_FILE).exists()
    )
    for name in with_file:
        file = loaded[name]
        if _checkout_of(file.parent) is not None and git(
            file.parent, "ls-files", "--", file.name, env=git_environment()
        ):
            raise SourceUnknownError(
                f"{name} has {SOURCE_FILE} and git tracks it too; delete "
                f"{file.parent / SOURCE_FILE}"
            )
    if with_file and len(with_file) < len(loaded):
        raise SourceUnknownError(
            f"{', '.join(with_file)} carry {SOURCE_FILE} and "
            f"{', '.join(sorted(set(loaded) - set(with_file)))} do not"
        )
    return _from_files(loaded) if with_file else _from_checkout(loaded)


def loaded_files() -> dict[str, Path]:
    """Return the ``__init__.py`` each of :data:`PACKAGES` that is installed loads from."""
    found = {}
    for name in PACKAGES:
        spec = importlib.util.find_spec(name)
        if spec is not None and spec.origin is not None:
            found[name] = Path(spec.origin)
    return found


_LOADED: list[Source | SourceUnknownError] = []


def loaded_source() -> Source:
    """Return the source of the loaded code, read at the first call and kept for the process.

    Refuses (``SourceUnknownError``) as :func:`source_of` does, the same refusal at every call.
    """
    if not _LOADED:
        try:
            _LOADED.append(source_of(loaded_files()))
        except SourceUnknownError as exc:
            _LOADED.append(exc)
    found = _LOADED[0]
    if isinstance(found, SourceUnknownError):
        raise found
    return found
