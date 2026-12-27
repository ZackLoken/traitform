"""Code outside traitform-store imports the package's public names, never one of its modules."""

from __future__ import annotations

import ast
import pkgutil

import pytest

from tests import REPO_ROOT, tracked

STORE = "packages/traitform-store/"
SUBMODULES = frozenset(
    module.name
    for module in pkgutil.iter_modules(
        [str(REPO_ROOT / STORE / "src" / "traitform_store")]
    )
)
"""Every module and subpackage of ``traitform_store``, read off its source folder."""

EXEMPT = {
    "tests/_record_damage_fixtures.py": "writes damaged bytes under a stored record's own key "
    "and over the database's files, whose encoding and names are the backend's own",
    "tests/_store_worker.py": "subclasses the database backend into the weakened ones the "
    "storage contract runs against",
    "tests/test_a_lost_store_is_refused_until_restart.py": "removes each file of a held "
    "database, whose names are the backend's own",
    "tests/test_store_contract.py": "holds the database backend to the storage contract "
    "through its own connections and files",
}
"""Each file outside the package that may import one of its modules, and why it does."""


def store_modules_imported(source: str) -> list[str]:
    """Return ``line: name`` for each module of ``traitform_store`` that ``source`` imports."""
    found: list[tuple[int, str]] = []
    for node in ast.walk(ast.parse(source)):
        if isinstance(node, ast.Import):
            names = [alias.name for alias in node.names]
        elif isinstance(node, ast.ImportFrom) and node.level == 0:
            names = [f"{node.module}.{alias.name}" for alias in node.names]
        else:
            continue
        found += [
            (node.lineno, name)
            for name in names
            if name.startswith("traitform_store.")
            and name.split(".")[1] in SUBMODULES
        ]
    return [f"{line}: {name}" for line, name in sorted(found)]


@pytest.mark.parametrize(
    "statement",
    [
        "import traitform_store.model",
        "import traitform_store.model as model",
        "from traitform_store.model import Key",
        "from traitform_store import Key, model",
        "def late():\n    from traitform_store.model import Key",
    ],
)
def test_each_form_of_an_import_of_a_store_module_is_found(
    statement: str,
) -> None:
    (found,) = store_modules_imported(statement)
    assert "traitform_store.model" in found


@pytest.mark.parametrize(
    "statement",
    [
        "import traitform_store",
        "import traitform_store as ts",
        "from traitform_store import Key, Version",
        "from .model import Key",
    ],
)
def test_an_import_of_the_stores_public_names_is_not_one(
    statement: str,
) -> None:
    assert store_modules_imported(statement) == []


@pytest.mark.full_checkout
def test_only_the_exempt_files_outside_the_store_import_its_modules() -> None:
    imported = {
        path: found
        for path in tracked(REPO_ROOT, ["*.py"])
        if not path.startswith(STORE)
        and (
            found := store_modules_imported(
                (REPO_ROOT / path).read_text(encoding="utf-8")
            )
        )
    }
    assert {p: found for p, found in imported.items() if p not in EXEMPT} == {}
    assert sorted(imported) == sorted(EXEMPT), (
        "an exempt file that imports no store module any more"
    )
