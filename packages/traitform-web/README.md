# traitform-web

Browser-based window for Traitform: a FastAPI backend and a React frontend. The window reads and
changes the institution's store; the routes of `alpha-0`'s window still serve the project and
dataset records the agent's tools write, and no page of the window calls them.

## Layout

```text
packages/traitform-web/
  src/traitform_web/
    app.py              # FastAPI app
    state.py            # the open project, its GuiState (written to the project's GUI snapshot record on change)
    paths.py            # safe_join + the always-on path guard (derived allow-set, identity containment)
    jobstore.py         # background job tracking (inference, the review queue, image overviews)
    terminal.py         # in-app agent terminal (spawns a provider table row's harness)
    routes/
      annotate.py       # the editor: label document load/save with gestures, proposals, review queue
      audit_gap.py      # the 409 a call whose audit line was lost answers, saying whether it committed
      canvas.py         # live canvas capture for the agent's own image-capable read tool
      dataset.py        # tree + select + nav position
      images.py         # EXIF-oriented serving: display reads, native regions, a view's reads
      inference.py      # SAHI-tiled background jobs + progress WS
      meta.py           # crop/project metadata
      projects.py       # project open/create/list
      results.py        # plant mapping + per-plant curves + onset dates + CSV
      sessions.py       # GUI session state
      subjects.py       # subject registry load/save
      terminal.py       # in-app agent terminal endpoints
      training.py       # run and sweep relaunch / list / cancel / TensorBoard / metrics WS stream
      window.py         # the window: first run, who is working, the view, problems, what completed, Files
  frontend/             # Vite + React + TS + Zustand + Radix + flexlayout
```

## Run

The repository README's Setup and Running sections install the frontend, build the bundle the
backend serves from `/` (`page.STATIC_DIR`), and start the backend and Vite's dev server, which
proxies the API routes to the backend. On startup, the backend:

- Resolves the folder `TRAITFORM_WORKSPACE` names, once, and refuses to start when it is unset.
- Holds that folder as the one running application's (`traitform_store.application_lock`) before
  anything else, and refuses to start where another application holds it.
- Holds the page, when `frontend/` sits beside the package (`page.serving`): it takes
  `page.SERVING_LOCK` exclusively without waiting and, holding it, rebuilds a stale page with
  `npm run build`; then it waits for the lock shared and holds it until it stops, so no later start
  rebuilds the page it serves and a start beside one that is rebuilding serves the rebuilt page. It
  logs the rebuild, a failed build's output, and that no Node could be started. npm is looked for
  beside the backend's Python, then on the `PATH`, which the build runs with in that order.
  Why a stale page was not rebuilt (no npm found, the frontend's packages not installed, a build that
  failed, a package folder whose lock it cannot write, or another backend holding the lock) goes
  to the app as `app.state.page_not_rebuilt`.
- Binds the loopback address at `TRAITFORM_WEB_PORT`, or at its default port.
- Records the port it bound in the workspace root's store so MCP tools can discover it, the one
  location every process on the machine resolves the same way regardless of which project each has
  open.
- Opens the institution in that folder (`window.opened`) as `app.state.window`: its store, or none
  before the institution is named, when the window serves the first run alone. It refuses to start
  where a backup was not all put back. It asks once where the running code is from, and keeps a
  refusal as the answer. Once it serves, it says in History each backup no line names and looks
  for problems, and looks again every `window.LOOK_EVERY_S` while a page is open, telling each
  page over `/ws/window` when the list changed.
- Opens no project.
- Checks the bundle, when `frontend/` sits beside the package and `page.STATIC_DIR` holds a page:
  it runs the frontend's `bundleSource.mjs` over the source under `node` (`page.bundle_record`),
  found as the system finds a program, which on Windows looks in the interpreter's own folder
  before the `PATH`, compares its record with the `build.json` the build wrote beside the
  bundle, logs one warning when the record is missing or differs, and holds that sentence as the
  `bundle` of every state snapshot until it stops. The sentence (`page.stale_bundle`) ends with why
  the start did not rebuild the page and what to do instead, or, where the start tried nothing,
  with the build command. Where no Node can be started it says nothing.

## Agent ↔ GUI integration

MCP tools HTTP POST to `POST /api/events/{panel}` on the backend, which broadcasts those events to
any browser subscribed to `/ws/panel/{panel}`; no page of the window subscribes.

Port discovery inside MCP tools is `traitform_mcp.web_client.backend_url`'s.

## Keyboard map

Escape closes a menu, and a dialog that may be left. Enter submits a dialog. The keyboard reaches
a disabled command, and its reason shows as it does.

## Design & deployment decisions

Calls made for this single-operator desktop GUI:

- Dark-only theme. No light mode or theme toggle: the palette is the SI dark tokens plus
  `color-scheme: dark`.
- Accessibility bar. The core flows are keyboard-navigable (keyboard map above; focusable native
  controls). Full ARIA/screen-reader support is not targeted for this local single-user tool.
- Touch / pen: not supported.
- Trust boundary: the repository's `SECURITY.md`, "The trust boundary today, and where it stops
  holding".
