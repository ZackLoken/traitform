# packages/traitform-store

- The institution's records, the models of `records.py`, and their History lie in one database,
  `institution.db` in the institution's folder, reached through `InstitutionStore`.
- The records and logs of a project or a dataset lie in that root's own database,
  `<root>/.traitform/store.db`, reached through `bind()` and a `Key`. No fact lies in both.
- A field of an institution's record is a field of its model and a column of its table in
  `tables.py`, which says what a reference names and whether the record goes along with it.
- Every change of an institution's record goes through `InstitutionStore.write`, whose methods check
  the maker's tiers, the revision and the removals and add the line of History. No other code
  writes its tables.
- A place or a file is turned into a path by `located` and a path into a place by `address_of`.
- This package depends on no other Traitform package: not `traitform-annotation`, `traitform-mcp` or
  `traitform-web`.
