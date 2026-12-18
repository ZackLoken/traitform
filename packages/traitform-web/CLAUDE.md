# packages/traitform-web

What binds only the frontend's files is in `frontend/CLAUDE.md`.

## Routes and paths

- A route reaches a client-supplied path through `paths.allowed_path` and uses the resolved path
  it returns, never the client's string. A path of the institution's goes through
  `traitform_store.located` instead.
- Never route around the path guard's 403.
- A path a route reads out of the platform's own records, such as a selection directory a run's
  config names, is trusted for reading and never for writing. The path guard is for a
  client-supplied path.
- A route that acts on a project acts on the one the backend has open (`StateStore.held()`),
  except these, which act whichever project is open: the project routes (open, remove, rename and
  invariances) on the workspace project their id names, a terminal session's routes on the project
  the session was launched for, and a job's cancel and status on the job's own project.
- These requests a page or the agent builds carry the id of the project they were built for, and
  their routes admit it against the open project (`StateStore.admit`): a session end, a
  contribution naming no session, a canvas push, a panel event and a panel event's dismissal. A
  contribution naming a session is admitted by that session instead, in the project its id names.

## The backend's start

- An unset or blank `TRAITFORM_WORKSPACE` refuses the backend's start
  (`traitform_mcp.workspace.workspace_from_environment`).
- A test or a script configures the store itself (`StateStore.configure`) with a scratch
  workspace.
- A backend never starts without a start key: its own, whose one way in it prints, or a starter's
  on its standard input (`--start-key-stdin`). A caller that serves the app in its own process
  begins the keys itself (`trust_boundary.keys.start`).
- Every route and socket asks for a key but those `trust_boundary.OPEN_PATHS` and
  `PAGE_FILES_PREFIX` name, so a new route is closed without a line (`tests/test_start_key.py`).
  A test's client takes its key through `tests/_web_fixtures.py` (`entered`).

## The agent terminal

- A provider row joins `terminal.PROVIDERS` only after its harness's flags are read from the
  installed CLI and the live smoke, `tools/smoke_terminal_e2e.py <id>`, passes for it. The suite
  runs `tests/fake_terminal_app.py` in a harness's place, so only the smoke shows what a real
  harness does.
- A row's `composer_ready` is the output sequence its harness was recorded writing once its
  composer was live (`_STARTUPS` in `tests/test_traitform_web_terminal_routes.py`). No harness
  promises it. No signal free of a timer tells a launch whose sequence never arrives from one
  still starting, and a sequence a harness update moves earlier makes the first paste early.
- Every launch of Claude's row, fresh or resumed, is handed the `CLAUDE_CODE_NO_FLICKER=1` that
  `agent_terminal.settings.json` sets in its `env`, so that it starts in the fullscreen renderer
  whose alternate screen is the row's `composer_ready`. A test holds it for a resumed launch
  (`test_an_end_nobody_chose_then_a_launch_of_its_row_resumes_it_and_delivers_requests_alone`), and
  the live smoke is what shows the pin holds.
- Claude's and Antigravity's rows deny edits of every file a launch writes and of every project's
  store (`tests/test_agent_contract.py`).
- The agent's process inherits no `PYTHONPATH` (`terminal.WITHHELD_ENV_PREFIXES`), so its MCP
  server and its session hook import the packages the backend's interpreter has installed,
  whatever source tree the backend itself imports.
- The agent's process inherits no `CLAUDE`-prefixed variable either, so that a backend started from
  a Claude Code session does not launch its agent as a nested session.

The reasons below shape each row's hook and configuration. Each rests on its harness's behavior as
it was read when the row was added, and the live smoke is what checks it.

- `session_hook_argv` names nothing of any one launch. Codex records its hook trust against the
  hook line's text, so the text stays the same across launches.
- Codex documents neither that a `-c` override registers a hook nor that a hook inherits its
  environment (`TRAITFORM_TERMINAL_SESSION`, `TRAITFORM_SESSION_KEY`, `TRAITFORM_WORKSPACE`). The
  row relies on both.
- Antigravity takes its MCP server, its tool approvals, its deny rules and its hooks only through
  its own configuration, which `prepare_antigravity` writes. Its hook line also names the session's
  start route, since Antigravity documents neither a hook's environment nor its working directory.
  The session's key reaches a hook through its environment alone, so a hook handed none reports
  no start and says so.
- Antigravity's deny rules are `write_file` rules: they bind its file tool and no shell command,
  and they list the projects present at the launch, so a project created during a session is
  covered from the next launch.
- Antigravity documents no hook after a compaction, so its always-on rule names the tools the
  orientation's parts come from, for the agent to call again.

## What a user meets at the screen

These bind every screen and every sentence the backend answers a user with.

- A value the platform already holds is chosen or derived, never typed: a registry, a mapping, a
  plant, a trait, a bucket.
- No fixed cap stands in for a form that works at the size of a real planting, which is thousands
  of plants and thousands of images.
- A control says what it takes and what leaving it blank does, where the user is looking, before
  any error.
- A refusal a user can meet is written to the user at the screen and names the next step they can
  take there.
- An action that cannot lead to a delivery is refused where it is taken, never later at the
  delivery.
- Every message is dismissable. A message that tells the user nothing they would not assume is
  not shown.
- Where several controls with the same visible label are on the screen at once, each one's
  accessible name says what it acts on and begins with that label.
- A user can do everything in the application without the agent.
- The agent makes each computer-vision decision, and the screen shows it as a parameter: its
  value, its reason, the data it came from, and who set it and when. A user may change any of
  them at the screen and is asked to set none.
- Labeling, review, confirming or correcting the model, confirming a trait's definition,
  resolving a disagreement between two people, marking selections and receiving results are a
  user's. The agent proposes and a user accepts. The agent never gives a trait's definition and
  never says whose label is right.
- The application states its own state on the screen. The agent speaks when it is asked
  something, and is never asked to greet anyone or introduce itself.
