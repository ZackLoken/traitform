"""Each refusal the storage seam raises, a refused read's apart (:mod:`traitform_store.refusal`)."""

from __future__ import annotations

from typing import TYPE_CHECKING

if TYPE_CHECKING:
    from collections.abc import Mapping
    from pathlib import Path

    from traitform_store.model import Key, Version
    from traitform_store.records import Change, RemovalList, Thing


class StoreError(Exception):
    """Base for every refusal this layer raises."""


class StoreNotBoundError(StoreError):
    """No backend is bound in this process."""


class BadKeyError(StoreError):
    """The key names no root or carries an empty part."""


class NotFoundError(StoreError):
    """A required read found no entry."""


class DecodeError(StoreError):
    """The entry exists but its bytes do not decode. Distinct from ``NotFoundError``."""


class DatabaseRefusedError(StoreError):
    """A root's database will not open or answer.

    It is a file that could not complete this store's identity check, one whose schema is not
    this store's, a root where a file a database keeps beside it was left without the database,
    or an operation the driver or the file system refused.
    """


class StoreLostError(StoreError):
    """A store this process opened failed as a lost drive leaves it, so the process refuses it.

    ``database`` is the failed store's database path and ``seen`` what was seen there: the
    driver's text, that the database file is gone, or the error a look for the file raised. The
    sentence tells the person to reconnect the drive and restart the program that reported it.
    """

    def __init__(self, database: Path, seen: str) -> None:
        """Take the failed store's database path and what was seen there."""
        super().__init__(
            f"{database} failed after this program opened it ({seen}); reconnect its drive "
            "if it was removed, then restart the Traitform program that reported this."
        )
        self.database = database
        self.seen = seen


class BackendUnavailableError(StoreError):
    """The backend cannot provide a guarantee it must declare, so it refuses to exist."""


class TransactionMisuseError(StoreError):
    """A transaction was misused.

    It was nested, named no key, spanned two roots, was bypassed by a write inside it, or was asked
    for a change that is not made that way.
    """


class VersionConflictError(StoreError):
    """The stored version is not the one the caller expected, so nothing was written."""

    def __init__(
        self, entry: Key | str, expected: Version, actual: Version
    ) -> None:
        """Take the entry, a key or a file path, and the expected and found versions."""
        named = (
            entry
            if isinstance(entry, str)
            else f"{entry.store}{list(entry.parts)}"
        )
        super().__init__(
            f"{named} changed since it was read: expected version "
            f"{expected.token or '(absent)'}, found {actual.token or '(absent)'}. "
            "Re-read it and reapply the change; nothing was written."
        )
        self.entry = entry
        self.expected = expected
        self.actual = actual


class StoreBusyError(StoreError):
    """Another holder kept a lock the operation needed, and the operation gave up.

    ``blocked_on`` names the first key, the root or the file the refused call named;
    ``waited_s`` is how long the operation ran before it gave up, its lock wait included.
    """

    def __init__(self, blocked_on: Key | str, waited_s: float) -> None:
        """Take the key, root or file the call named and the seconds it ran before giving up."""
        named = (
            blocked_on
            if isinstance(blocked_on, str)
            else f"{blocked_on.store}{list(blocked_on.parts)}"
        )
        super().__init__(
            f"{named} was busy: another holder kept its lock, and the operation gave up "
            f"after {waited_s:.1f}s."
        )
        self.blocked_on = blocked_on
        self.waited_s = waited_s


class PlaceRefusedError(StoreError):
    """A path and the place a record states for it do not lead to each other on this computer."""


class RootNotSetUpError(PlaceRefusedError):
    """A place names an outside folder this computer is not set up with."""

    def __init__(self, root: str, known: list[str]) -> None:
        """Take the root's name and the names of the outside folders that are set up."""
        super().__init__(
            f"this computer is not set up with the folder {root!r}; the outside folders it is "
            f"set up with: {', '.join(known) or 'none'}"
        )
        self.root = root


class RootNotConnectedError(PlaceRefusedError):
    """A place names a folder this computer is set up with, and that folder is not there."""

    def __init__(self, root: str, folder: Path) -> None:
        """Take the root's name and the path its folder should be at."""
        super().__init__(f"the folder {root!r} is not connected: {folder}")
        self.root = root
        self.folder = folder


class InstitutionNotNamedError(StoreError):
    """A folder holds no institution's store yet, so there is nothing to open."""

    def __init__(self, folder: Path) -> None:
        """Take the folder that was looked in."""
        super().__init__(f"no institution is named yet in {folder}")
        self.folder = folder


class InstitutionNamedError(StoreError):
    """A folder holds an institution's store already, so none is made there."""

    def __init__(self, folder: Path) -> None:
        """Take the folder that holds the store."""
        super().__init__(f"an institution is named already in {folder}")
        self.folder = folder


class BackupNotPutBackError(StoreError):
    """A folder holds what a backup's putting back left when it stopped."""

    def __init__(self, folder: Path) -> None:
        """Take the folder the backup was being put back into."""
        super().__init__(
            f"a backup was being put back into {folder} and not all of it was. Put the backup "
            "back again"
        )
        self.folder = folder


class AlreadyRunningError(StoreError):
    """Another program holds the institution's folder as its own."""

    def __init__(self, folder: Path) -> None:
        """Take the folder that is held."""
        super().__init__(
            f"Traitform is already running over {folder}, or a backup is being put back there"
        )
        self.folder = folder


class SavingElsewhereError(StoreBusyError):
    """A write waited for another one past its limit and changed nothing."""

    def __str__(self) -> str:
        """Return what a person is told."""
        return "Something else is saving. Nothing was changed. Try again."


class NotAllowedError(StoreError):
    """The maker of a write may not do its act on one of the things it changes."""


class LastTierSetterError(StoreError):
    """A write would leave no active person who may set tiers."""

    def __init__(self) -> None:
        """State what would be left."""
        super().__init__(
            "this would leave no active person who may set tiers. Give someone else that first"
        )


class SavedSinceError(StoreError):
    """A record was saved after the revision a write names, so nothing was written over it.

    ``last`` is the line of History that says who saved it last, and when.
    """

    def __init__(self, sentence: str, last: Change) -> None:
        """Take the sentence a person reads, and the line of the save it names."""
        super().__init__(sentence)
        self.last = last


class RemovedError(StoreError):
    """A thing a write needs in use is removed. ``thing`` is which, and may be put back."""

    def __init__(self, thing: Thing, called: str) -> None:
        """Take the removed thing and the words that name it."""
        super().__init__(f"{called} is removed. Put it back first")
        self.thing = thing


class ClaimedError(StoreError):
    """Another record holds what only one may.

    ``holder`` is that record, ``claim`` the fields and their values, and ``removed`` whether the
    holder is removed, which keeps its claims and may be put back.
    """

    def __init__(
        self,
        holder: Thing,
        called: str,
        claim: Mapping[str, object],
        *,
        removed: bool,
    ) -> None:
        """Take the holder, the words that name it, the claim, and whether it is removed."""
        fields = ", ".join(f"{name} {value}" for name, value in claim.items())
        super().__init__(
            f"{called} already holds {fields}"
            + (". It is removed, and can be put back" if removed else "")
        )
        self.holder = holder
        self.claim = dict(claim)
        self.removed = removed


class ConfirmationChangedError(StoreError):
    """What a removal would take is not what the person confirmed, so nothing was removed.

    ``now`` is what it would take.
    """

    def __init__(self, now: RemovalList) -> None:
        """Take what the removal would take now."""
        super().__init__(
            "what goes along or what uses it has changed since it was shown. Nothing was removed"
        )
        self.now = now
