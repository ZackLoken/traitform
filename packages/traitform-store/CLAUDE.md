# packages/traitform-store

- The institution's records, the models of `records.py`, and their History lie in one database,
  `institution.db` in the institution's folder, reached through `InstitutionStore`.
- The records and logs of a project or a dataset lie in that root's own database,
  `<root>/.traitform/store.db`, reached through `bind()` and a `Key`. No record is copied from
  either database to the other.
- A field of an institution's record is a field of its model and lies in `tables.py`: in a column,
  in a column for each part of a value that holds several (`GROUPS`), or in the table of a list's
  entries (`ENTRIES`). A column that names a record says whether its own record goes along with it.
- `writing.py` alone writes rows to the institution's tables, each record with its line of History.
  `put_copy_back` installs a backup's database whole and adds one event. `InstitutionStore.make`
  writes the first records, with no tier to check. Every later change of a record goes through
  `InstitutionStore.write`, whose methods check the maker's tiers, the revision and the removals.
- A place of the institution's is turned into a path by `located`, and a path into a place by
  `address_of`.
- This package depends on no other Traitform package: not `traitform-annotation`, `traitform-mcp` or
  `traitform-web`.
