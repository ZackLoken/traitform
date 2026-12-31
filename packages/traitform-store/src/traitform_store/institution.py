"""The institution's store: one database in the institution's folder, opened once and passed on.

Beside the database lie the two files SQLite keeps with it, the lock the running application
holds, and, while a backup is being put back, the mark that says it is not all there yet.
"""

from __future__ import annotations

import functools
import sqlite3
import time
from collections.abc import Callable, Generator, Mapping
from contextlib import contextmanager
from datetime import UTC, datetime
from pathlib import Path
from typing import TYPE_CHECKING, Self

import sqlalchemy as sa
from filelock import FileLock, Timeout

from traitform_store.errors import (
    AlreadyRunningError,
    BackendUnavailableError,
    BackupNotPutBackError,
    DatabaseRefusedError,
    InstitutionNamedError,
    InstitutionNotNamedError,
    SavingElsewhereError,
    StoreBusyError,
)
from traitform_store.file_backend import DEFAULT_LOCK_TIMEOUT_S, sidecars
from traitform_store.model import canonical_path, held_transaction
from traitform_store.reading import Reading
from traitform_store.records import (
    APPLICATION,
    Institution,
    Maker,
    Person,
    Tier,
)
from traitform_store.sqlite_backend import (
    OpenedDatabases,
    Schema,
    contended,
    copy_database,
    copy_into,
    database_uri,
    driver_error,
    install_database,
    open_verified,
    refuse_left_behind,
    schema_built_by,
    verify_identity,
)
from traitform_store.tables import METADATA
from traitform_store.writing import Writing, one_write, write_first

if TYPE_CHECKING:
    from pydantic import JsonValue

_DATABASE = "institution.db"
_LOCK = "institution.lock"
_MARK = ".institution.putting-back"

_OPENED = OpenedDatabases()
"""The institutions' stores this process opened, closed since or not."""


def institution_database(folder: Path) -> Path:
    """Return where the store of the institution whose folder is ``folder`` lies."""
    return folder / _DATABASE


def putting_back_mark(folder: Path) -> Path:
    """Return the file that, while it is there, says a backup is not all put back in ``folder``.

    A store under it is neither opened nor made.
    """
    return folder / _MARK


def store_files(folder: Path) -> frozenset[Path]:
    """Return every path in ``folder`` that is the store's own, whether or not a file is there."""
    names = (_DATABASE, *sidecars(_DATABASE), _LOCK, _MARK)
    return frozenset(folder / name for name in names)


@contextmanager
def application_lock(folder: Path) -> Generator[None]:
    """Hold ``folder`` as the one running application's until the block ends or the process dies.

    Refuses at once (``AlreadyRunningError``) a folder another holds.
    """
    lock = FileLock(folder / _LOCK, timeout=0, thread_local=False)
    try:
        lock.acquire()
    except Timeout as exc:
        raise AlreadyRunningError(folder) from exc
    try:
        yield
    finally:
        lock.release()


def _keep_references(conn: sqlite3.Connection) -> None:
    """Turn on SQLite's check of foreign keys, refusing a connection it stays off on."""
    conn.execute("pragma foreign_keys = on")
    if conn.execute("pragma foreign_keys").fetchone() != (1,):
        raise BackendUnavailableError(
            "SQLite would not check foreign keys on a connection of the store"
        )


def _engine(
    connect: Callable[[], sqlite3.Connection],
    pool: type[sa.Pool],
    **options: int,
) -> sa.Engine:
    """Return an engine over the connections ``connect`` opens, kept in a ``pool`` of ``options``.

    A transaction that writes takes the database's lock as it begins, and one that reads holds
    one moment.
    """
    engine = sa.create_engine(
        "sqlite://", creator=connect, poolclass=pool, **options
    )

    @sa.event.listens_for(engine, "begin")
    def begin(conn: sa.Connection) -> None:
        write = conn.get_execution_options().get("write", False)
        conn.exec_driver_sql("begin immediate" if write else "begin")

    return engine


@contextmanager
def _over(conn: sqlite3.Connection) -> Generator[sa.Connection]:
    """Yield one transaction over an open connection, which stays open after it."""
    with _engine(lambda: conn, sa.StaticPool).begin() as over:
        yield over


def _build_tables(conn: sqlite3.Connection) -> None:
    with _over(conn) as over:
        METADATA.create_all(over)


@functools.cache
def _schema() -> Schema:
    """Return the schema the institution's tables make."""
    return schema_built_by(_build_tables)


def time_text(moment: datetime) -> str:
    """Return ``moment``, which states its zone, as the text of every time the store holds.

    The text is the time in UTC to the microsecond, and sorts as the times do.
    """
    return moment.astimezone(UTC).strftime("%Y-%m-%dT%H:%M:%S.%fZ")


def _now() -> str:
    """Return the time now as :func:`time_text` writes it."""
    return time_text(datetime.now(UTC))


def _refuse_lost(root: str) -> None:
    """Refuse (``StoreLostError``) the canonical ``root`` of a store that went away.

    It is one this process opened.
    """
    _OPENED.look_for(root)
    _OPENED.refuse_if_lost(root)


def _refuse_mark(folder: Path) -> None:
    if putting_back_mark(folder).exists():
        raise BackupNotPutBackError(folder)


class InstitutionStore:
    """The institution's store, open in one process for all its threads.

    Once its database file went away, closed or not, the store in that folder is refused
    (``StoreLostError``) until the process starts again: it is neither read, written, copied, opened
    nor made.
    """

    def __init__(
        self, folder: Path, *, lock_timeout_s: float = DEFAULT_LOCK_TIMEOUT_S
    ) -> None:
        """Open the store of the institution whose folder is the absolute ``folder``.

        A write waits up to ``lock_timeout_s`` for another to end. Refuses a folder with no store
        (``InstitutionNotNamedError``), one a backup is not all put back in
        (``BackupNotPutBackError``), one whose store went away in this process
        (``StoreLostError``), and a database whose tables are not these, that is not in write-ahead
        mode, or beside whose place a log was left (``DatabaseRefusedError``).
        """
        self._root = canonical_path(folder)
        _refuse_lost(self._root)
        _refuse_mark(folder)
        database = institution_database(folder)
        if not database.exists():
            refuse_left_behind(database)
            raise InstitutionNotNamedError(folder)
        self._database = database
        self._lock_timeout_s = lock_timeout_s
        # SQLAlchemy's pool puts no limit on its connections at a size of 0.
        self._engine = _engine(self._connect, sa.QueuePool, pool_size=0)
        with self.read():
            _OPENED.remember(self._root, database)

    @classmethod
    def make(
        cls,
        folder: Path,
        *,
        institution: Institution,
        person: Person,
        tier: Tier,
        act: str,
    ) -> Self:
        """Make the store of a new institution in ``folder``, and return it open.

        It holds the institution, its first person with their window, and their ``tier`` assigned
        everywhere, all made by that person through ``act``. The database is there with all of
        them or not at all. Refuses a folder that has one (``InstitutionNamedError``) or is not
        there (``DatabaseRefusedError``), one a backup is not all put back in
        (``BackupNotPutBackError``), one whose store went away in this process
        (``StoreLostError``), and a person who may not set tiers (``LastTierSetterError``).
        """
        _refuse_mark(folder)

        def build(conn: sqlite3.Connection) -> None:
            _build_tables(conn)
            _keep_references(conn)
            with _over(conn) as over:
                write_first(
                    over,
                    institution=institution,
                    person=person,
                    tier=tier,
                    act=act,
                    at=_now(),
                )

        _install(folder, build)
        return cls(folder)

    def _connect(self) -> sqlite3.Connection:
        conn = open_verified(self._database, self._lock_timeout_s, _schema)
        try:
            mode = conn.execute("pragma journal_mode").fetchone()[0]
            if str(mode).lower() != "wal":
                raise DatabaseRefusedError(
                    f"{self._database} is in the journal mode {mode!r}, in which a reader and a "
                    "writer block each other, and not in write-ahead mode"
                )
            _keep_references(conn)
        except BaseException:
            conn.close()
            raise
        return conn

    def close(self) -> None:
        """Close every connection no transaction is using."""
        self._engine.dispose()

    @contextmanager
    def _transaction(self, *, write: bool) -> Generator[sa.Connection]:
        """Yield one transaction, committed when the block ends and undone when it raises.

        A driver's error is raised as this package's: a database that went away once it was open as
        ``StoreLostError``, another's lock kept past the wait as ``StoreBusyError``, for a write
        its ``SavingElsewhereError``, and any other as ``DatabaseRefusedError``.
        """
        _refuse_lost(self._root)
        started = time.monotonic()
        engine = self._engine.execution_options(write=write)
        try:
            with engine.begin() as conn:
                yield conn
        except (sa.exc.DBAPIError, DatabaseRefusedError) as exc:
            driver = driver_error(exc)
            if driver is None:
                raise
            refusal = _OPENED.classified(self._root, exc)
            if refusal is not None:
                raise refusal from exc
            if contended(driver):
                busy = SavingElsewhereError if write else StoreBusyError
                raise busy(
                    str(self._database), time.monotonic() - started
                ) from exc
            raise DatabaseRefusedError(
                f"the store {self._database} refused the operation: {driver}"
            ) from exc

    @contextmanager
    def read(self) -> Generator[Reading]:
        """Yield one moment of the store, whatever is written meanwhile."""
        with self._transaction(write=False) as conn:
            yield Reading(conn)

    @contextmanager
    def write(self, maker: Maker, act: str) -> Generator[Writing]:
        """Yield one write of ``maker`` by ``act``, stored whole when the block ends, or not at all.

        ``act`` is the name of the act as a tier lists it. Every change the write makes is checked
        against the maker's tiers as they are when it begins, their own window and views apart.
        Refuses a second write on one thread (``TransactionMisuseError``), a maker whose person is
        not there (``NotFoundError``) or not active (``NotAllowedError``), one that waited too long
        (``SavingElsewhereError``), and at its end one that leaves no active person who may set
        tiers (``LastTierSetterError``).
        """
        with (
            held_transaction(),
            self._transaction(write=True) as conn,
            one_write(conn, maker=maker, act=act, at=_now()) as write,
        ):
            yield write

    def copy_to(self, destination: Path) -> None:
        """Write a copy of the database, as it is at one moment, to the new file ``destination``.

        People may write meanwhile. The copy is one file that opens from a folder nothing can
        write to. Refuses a store that went away (``StoreLostError``), a ``destination`` that is
        there (``FileExistsError``) and a lock another connection keeps too long
        (``StoreBusyError``); a copy that fails leaves no file.
        """
        _refuse_lost(self._root)
        copy_database(
            self._database,
            destination,
            timeout_s=self._lock_timeout_s,
            single_file=True,
        )


def _install(
    folder: Path, build: Callable[[sqlite3.Connection], object]
) -> None:
    """Install the database ``build`` fills in ``folder``.

    Refuses a folder whose store went away in this process (``StoreLostError``), one that is not
    there (``DatabaseRefusedError``) and one that has a store (``InstitutionNamedError``).
    """
    _refuse_lost(canonical_path(folder))
    if not folder.is_dir():
        raise DatabaseRefusedError(f"the folder {folder} is not there")
    database = institution_database(folder)
    if database.exists():
        raise InstitutionNamedError(folder)
    try:
        install_database(database, build)
    except FileExistsError as exc:
        raise InstitutionNamedError(folder) from exc


@contextmanager
def checked_copy(copy: Path) -> Generator[Reading]:
    """Yield the records of a database ``copy_to`` wrote, checked whole, writing nothing.

    ``copy`` is absolute. Refuses (``DatabaseRefusedError``) one that is damaged, whose references
    do not hold, or whose tables are not this store's.
    """
    try:
        conn = sqlite3.connect(
            database_uri(copy, "ro"), uri=True, isolation_level=None
        )
    except sqlite3.Error as exc:
        raise DatabaseRefusedError(f"{copy} does not open: {exc}") from exc
    try:
        verify_identity(conn, copy, _schema())
        try:
            damage = conn.execute("pragma integrity_check").fetchall()
            unheld = conn.execute("pragma foreign_key_check").fetchall()
        except sqlite3.Error as exc:
            raise DatabaseRefusedError(
                f"{copy} could not be checked: {exc}"
            ) from exc
        if damage != [("ok",)] or unheld:
            raise DatabaseRefusedError(
                f"{copy} is damaged: {damage[0][0]}, {len(unheld)} references to nothing"
            )
        with _over(conn) as over:
            yield Reading(over)
    finally:
        conn.close()


def put_copy_back(
    copy: Path, folder: Path, *, event: str, carries: Mapping[str, JsonValue]
) -> None:
    """Make ``copy`` the store of ``folder``, which is not opened by it.

    :func:`checked_copy` is what checks ``copy``; it is not checked here. The database is there
    whole or not at all, and its History ends with ``event``, the application's, carrying
    ``carries``. It is made also under the mark of a backup not all put back. Refuses a folder that
    has a store (``InstitutionNamedError``) or is not there (``DatabaseRefusedError``), and one
    whose store went away in this process (``StoreLostError``).
    """

    def build(conn: sqlite3.Connection) -> None:
        copy_into(copy, conn, DEFAULT_LOCK_TIMEOUT_S)
        with (
            _over(conn) as over,
            one_write(over, maker=APPLICATION, act=event, at=_now()) as write,
        ):
            write.event(event, carries=carries)

    _install(folder, build)
