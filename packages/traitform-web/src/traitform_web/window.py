"""The institution the backend serves the window over: its store, its folders and its problems.

The backend opens it once as it starts (:func:`opened`). Before the institution is named its store
is nothing, and the window serves the first run alone, until a request finds the folder named.
Problems are looked for when it starts, when a person says Retry, and every :data:`LOOK_EVERY_S`
while a page is open, and each open page is told over its socket when the list changed.
"""

from __future__ import annotations

import asyncio
import functools
from contextlib import suppress
from dataclasses import dataclass, field
from typing import TYPE_CHECKING, Literal

from fastapi import WebSocket, WebSocketDisconnect
from fastapi.websockets import WebSocketState
from pydantic import BaseModel

import traitform_store as ts
from traitform_mcp.institution import backup, problems
from traitform_mcp.source import Source, SourceUnknownError, loaded_source
from traitform_web import page

if TYPE_CHECKING:
    from collections.abc import Mapping
    from pathlib import Path

LOOK_EVERY_S = 10.0
"""How often problems are looked for while a page is open: provisional, as the design of the
institution's store's tables states it, to be set by the time a look takes on the large program."""

INSTITUTION_VOLUME_VARIABLE = "TRAITFORM_INSTITUTION_VOLUME"
"""The variable naming the Docker volume the institution's folder lies in, set where it does."""

PAGE_NOT_BUILT = "page not built"
"""The kind of problem of a checkout whose page is missing or not built from its source."""


class WindowChange(BaseModel):
    """What a page is told over its socket: that the list of problems changed."""

    changed: Literal["problems"]


def page_not_built(
    not_rebuilt: str | None,
    _store: ts.InstitutionStore,
    _folders: ts.ComputerFolders,
) -> list[problems.Problem]:
    """Answer the page of this checkout when it is missing or not built from its source.

    ``not_rebuilt`` is why the start did not rebuild it, as :func:`page.serving` yields it. An
    installed package, which carries no source, has no such problem.
    """
    if not page.FRONTEND_DIR.is_dir():
        return []
    missing = not (page.STATIC_DIR / "index.html").exists()
    says = (
        f"The page is not built. Run `npm --prefix {page.FRONTEND_DIR} run build`."
        if missing
        else page.stale_bundle(not_rebuilt)
    )
    if says is None:
        return []
    return [
        problems.Problem(
            cause=problems.Cause(
                kind=PAGE_NOT_BUILT, thing=None, folder=page.STATIC_DIR.name
            ),
            holds_up={},
            says=says,
            step="Retry",
            order=problems.WORST_FIRST.index(
                "is missing" if missing else "is out of date"
            ),
        )
    ]


@dataclass
class Window:
    """The institution the backend serves: its folders, its store or nothing, and what it found.

    ``where`` says where the institution's folder is, in words a person can find it by.
    ``source`` is where the running code is from, or the refusal saying why that cannot be told.
    ``look`` is the last look's answer, nothing before the first.
    """

    folders: ts.ComputerFolders
    where: str
    kinds: Mapping[str, problems.Kind]
    source: Source | SourceUnknownError
    store: ts.InstitutionStore | None
    look: problems.Look | None = None
    sockets: set[WebSocket] = field(default_factory=set)
    opening: asyncio.Lock = field(default_factory=asyncio.Lock)

    async def named_store(self) -> ts.InstitutionStore | None:
        """Answer the store, opening and starting it where the folder was named in since.

        A store opened here is started as :meth:`started` starts one. Answers nothing while the
        folder holds no database.
        """
        async with self.opening:
            if self.store is None:
                with suppress(ts.InstitutionNotNamedError):
                    self.store = await asyncio.to_thread(
                        ts.InstitutionStore, self.folders.institution
                    )
                    await self.started()
        return self.store

    async def look_again(self) -> problems.Look:
        """Look for problems off the event loop, keep the answer, and tell each page if it changed.

        Refuses (``InstitutionNotNamedError``) before the institution is named.
        """
        if self.store is None:
            raise ts.InstitutionNotNamedError(self.folders.institution)
        found = await asyncio.to_thread(
            problems.look, self.store, self.folders, self.kinds
        )
        changed = self.look != found
        self.look = found
        if changed:
            await self.tell(WindowChange(changed="problems"))
        return found

    async def tell(self, change: WindowChange) -> None:
        """Send ``change`` to each open page; a page gone by then is forgotten."""
        text = change.model_dump_json()
        for socket in list(self.sockets):
            if socket.application_state is WebSocketState.CONNECTED:
                with suppress(WebSocketDisconnect):
                    await socket.send_text(text)
            if socket.application_state is WebSocketState.DISCONNECTED:
                self.sockets.discard(socket)

    async def started(self) -> None:
        """Say in History each backup no line names yet, then look, for a named institution."""
        if self.store is None:
            return
        await asyncio.to_thread(
            backup.note_backups_with_no_line, self.store, self.folders
        )
        await self.look_again()

    async def keep_looking(self) -> None:
        """Look again every :data:`LOOK_EVERY_S` while a page is open, until cancelled."""
        while True:
            await asyncio.sleep(LOOK_EVERY_S)
            if self.sockets and await self.named_store() is not None:
                await self.look_again()


def opened(
    folder: Path, environ: Mapping[str, str], not_rebuilt: str | None
) -> Window:
    """Open the institution of ``folder`` with the outside folders ``environ`` names.

    The folder is said to lie in the Docker volume :data:`INSTITUTION_VOLUME_VARIABLE` names, where
    ``environ`` names one, and at its path otherwise. A folder with no database opens with no
    store, for the first run. Where the running code is from is asked once here, and a refusal
    kept as the answer. Refuses a folder a backup was not
    all put back in (``BackupNotPutBackError``), and what ``InstitutionStore`` refuses.
    """
    try:
        store: ts.InstitutionStore | None = ts.InstitutionStore(folder)
    except ts.InstitutionNotNamedError:
        store = None
    try:
        source: Source | SourceUnknownError = loaded_source()
    except SourceUnknownError as exc:
        source = exc
    volume = environ.get(INSTITUTION_VOLUME_VARIABLE)
    return Window(
        folders=ts.folders_of(folder, environ),
        where=str(folder) if volume is None else f"Docker volume {volume}",
        kinds={
            **problems.KINDS,
            PAGE_NOT_BUILT: functools.partial(page_not_built, not_rebuilt),
        },
        source=source,
        store=store,
    )
