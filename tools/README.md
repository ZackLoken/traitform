# tools/

Not a Python package (no `__init__.py`); each file but `cold_reader.py` and `fixture_session.py`,
which other tools import, is an entry point run with `python tools/<name>.py`, or from the
repository root as `python -m tools.<name>` when it imports the test suite's helpers or another
tool. Read a script's own module docstring and `--help` for exact usage; this index says what each
does. Development tooling only; the operator commands a breeder or an operator runs against
a project are documented in `README.md`'s Running section instead.

- `build_image.py` - builds the application's image, `cpu` or `cu132`, from one commit of the
  checkout it lies in, for CI and for a person alike; its module docstring says what it checks.
- `cold_reader.py` - launches one Claude Code reader with a browser alone and records its run; its
  module docstring says what the launch withholds and what each run records. A `meta.json`'s
  `exit_code` is the harness's, or -1 or -2 for a timeout or a failed launch.
- `cold_walkthrough.py` - walks the served web app over made-up programs, run as
  `python -m tools.cold_walkthrough`. `person` is a scripted person in a headless browser, who
  holds one build to its rows of the design's `program.yaml`, its lines of `refusals.md` and its
  tasks, over each made-up program at three widths, and counts and presses every control of its
  pages; `mockup` counts the mockup's pages the same way, beside the window's; `reader` runs one
  cold reader through `cold_reader.py`'s `browser-only` condition toward a goal. Its module
  docstring says what each walk records.
- `list_tools.py` - prints the live MCP tool registry (count + names); the single source of truth
  for "how many domain tools exist," since the count drifts as tools are added/renamed.
- `generate_frontend_routes.py` - generates the browser's route-path module, over FastAPI's
  effective route contexts whose names the frontend's non-test sources read as `ROUTES.<name>` (the
  reads `tests.READS_SCRIPT` finds through the TypeScript compiler, run under `node`
  over the frontend's installed packages; a read naming no registered route is refused), and the
  dev server's proxy config over every registered route, both formatted by the frontend's
  installed Prettier, so the frontend references a path by name instead of restating the string a
  second time.
- `generate_frontend_types.py` - renders the browser's types module at its `GENERATED_PATH` from
  the pydantic models its `declared_models` lists, so the browser's types are a projection of the
  backend's rather than hand-transcribed. Run after changing a declared model;
  `tests/test_generated_frontend_types.py` fails when the checked-in module is stale.
- `generate_record_schemas.py` - renders the validation-mode JSON schema of every stored record
  model its `STORED_RECORDS` lists (what a reader validates a record the platform wrote against)
  into `tests/stored_record_schemas.json`. Run after changing a stored record model;
  `tests/test_stored_record_schemas.py` fails when the checked-in snapshot is stale, and the pull
  request template then asks how the records already written are conformed.
- `generate_harness_discovery.py` - writes the Claude row's settings file: its `Edit` denials,
  from each provider row's harness files and the store's state directory, and its `WebFetch`
  grants, from the `cv-research` document's source list. Run after changing a row's harness files,
  the state directory or that source list; `tests/test_harness_discovery_generated.py` fails when
  the checked-in file is stale, and when the repository tracks a skill or the operating contract's
  block, which a terminal launch alone writes, into the workspace.
- `verify_skill_tools.py` - guardrail holding every tool name in agent-facing prose to the MCP tool
  registry: a fabrication check over every table whose header's first column is "Tool", and an
  orphan check for a registered tool no surface names anywhere.
- `verify_skill_traits.py` - flags any trait-like token in a crop/domain `SKILL.md` that isn't a
  real name in `crops.yml`, to catch fabricated trait names in skill prose.
- `serve_capture_app.py` - starts and stops `python -m traitform_web` over a caller-named harness
  root holding a program `traitform institution make-program` made there, with the settings the
  console printed; its module docstring and `--help` say what it refuses, when a server counts as
  ready, and what it records.
- `generate_favicon.ps1` - renders the browser-tab favicon from the source logo: crops its
  transparent margins, resizes the result to 512x512, and writes it plus a 32x32 copy to the
  frontend's public assets.
- `smoke_terminal_e2e.py` - live smoke exercising the in-app agent terminal against one provider
  row's real harness end to end (spawn, websocket attach, prompt, response), named by its id. Costs
  one model turn for each request it submits, which its module docstring lists.
