# packages/traitform-mcp/src/traitform_mcp/institution

- A door is a function declared with `doors.door`, which runs its body in one write of the store
  under the act of the door's own name. The declarations are the list of the acts a tier can list,
  `doors.ACTS`, and of the doors that write lines of History alone, `doors.UNLISTED`, and
  `__init__.py` imports each module that declares one, so that the lists are whole. Naming the
  institution, `doors.name_institution`, makes the store and is in neither.
- A door takes the store and its maker before its own arguments, and gives neither a default.
  Platform code outside this folder and `traitform-store` changes an institution's record through a
  door, never through `InstitutionStore.write`.
- A person, a tier and an assignment are added and changed by `doors.set_tiers` alone.
- No door is registered as an MCP tool. The console command `traitform institution`
  (`packages/traitform-mcp/src/traitform_mcp/cli/institution.py`) calls the same functions.
- What Files can show is `files.shown`'s answer. Listing a folder, reading a file, making a
  backup and adding a dataset or an item in the institution's folder all ask it.
- A problem is calculated by the function of its kind and never stored. Only its beginning and
  its end are lines of History, written by `problems.look` through `problems.note_problems`.
- A backup is made, read back and put back by `backup.py` alone, and the mark of a putting back
  is written and taken away there alone.
- The made-up programs are made by `programs.make_program` through the doors, into a folder it is
  given. Their data is invented.
