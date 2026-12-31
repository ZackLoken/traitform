# Security and data egress

This document is for an adopter deciding whether Traitform is safe for commercially sensitive
breeding data. Local-first storage answers where data rests. It does not answer what leaves the
machine when an agent drives the platform, which is what this document covers. Read the first
channel first: it is the largest and the least bounded.

## Channel 1: the in-app agent, to the model provider

The platform's central design is an agent driving the pipeline. The in-app terminal spawns one of
three harnesses, Claude Code, Codex or Antigravity, with the workspace of breeding projects as its
working directory. Each row's
enforcement is the `confinement` its definition in `terminal.py`'s `PROVIDERS` states, recorded on
every launch. Every prompt, every file the agent reads, and every image it views becomes
model-provider context. Nothing in Traitform bounds, filters, or redacts what enters that context.

Some of this leaves without the agent choosing to read anything. The session-start hook injects the
active project's name into the first model turn of a new conversation (a resumed one is told
nothing), so project identity reaches the provider on that turn by construction.

This is the largest egress channel and the platform does not control it. When you let the agent
work, the breeding data it reads goes to the model provider, the same as if you pasted that data
into a chat. The provider is whoever the operator authenticated the launched harness against; the
platform holds no provider key of its own, so it inherits the operator's authentication.

Two adjacent channels widen this on the Claude Code row. Its agent is allow-listed for `WebSearch`
with no query constraint, so an agent-composed query can carry a crop, site, cultivar, or trait name
to a search provider. And neither of its shell guards carries a network rule, so the same agent can
`curl` or `wget` breeding data to any host. The fence's per-domain `WebFetch` scoping to academic
sources is real for the `WebFetch` tool and does not constrain an agent that reaches the shell.

## Channel 2: the cold reader, to its provider

`tools/cold_walkthrough.py` serves the app over a scratch workspace and, through
`tools/cold_reader.py`, has one Claude Code reader walk it in a browser. It is developer tooling
rather than a platform feature, and the platform never invokes it. But an adopter who runs a walk
ships the goal file's text, and whatever the pages the reader opens show, to that harness's
provider.

## Channel 3: Ray usage statistics

`run_hyperparameter_search` starts a local Ray cluster through `ray.init()` (`hpo._ray_session`).
Ray's usage-statistics page (`https://docs.ray.io/en/latest/cluster/usage-stats.html`) states that
collection "is not enabled when using local dev clusters started via `ray.init()` unless it's a
nightly wheel"; a cluster that does collect reports to `https://usage-stats.ray.io/` every hour.
The `hpo` extra installs Ray from PyPI (`ray[tune]`).

## Channel 4: inbound fetches a firewalled adopter must allow

The platform reaches out at install and first use: conda-forge, PyPI and PyTorch's wheel index
(`download.pytorch.org`) at environment creation, pretrained backbone weights from the timm and
Hugging Face hosts on first backbone build, and the two proposal engines' checkpoints (`sam` and
`grounding_dino`) from the Hugging Face host into the user-profile cache on each engine's first
call. An adopter behind a restrictive firewall needs these hosts allow-listed, or the platform will
fail at install, at first model build and at first proposal.

Building the image (`tools/build_image.py`) fetches the two base images from Docker Hub, Debian's
packages from `snapshot.debian.org`, the Python packages of its lock
(`packages/traitform-web/image/`) from PyPI and PyTorch's wheel index, and the page's packages from
the npm registry. Every Python package is checked against the hash its lock holds. Debian's
packages are those of one moment of its archive, whose signatures apt checks; it is told to take
that moment's Release files although they are past the date Debian set on them. The image's checks
(`compose.check.yaml`) also fetch the images of two linters, shellcheck and hadolint, from Docker
Hub, each named by its digest.

## What does not phone home

- The platform's own code carries no telemetry vendor, analytics, crash reporter, or update check,
  and connects outward only as Channels 3 and 4 state.
- Three HTTP clients run between platform components. The panel push from the MCP tools posts to
  the URL `web_client.backend_url` builds, the loopback address (`127.0.0.1`) at the port the
  backend recorded in the workspace's store. The session hook posts to the URL it is given, which
  every launch builds through that same function or leaves the hook to build so. Both post under
  their session's key, and post nothing where their process holds none. The backend's TensorBoard
  proxy forwards to the loopback address (`routes/training.py`).
- The frontend contacts no external host; each request and its socket go to the backend that
  served it.
- TensorBoard binds loopback, and a sweep's Ray cluster listens on the loopback alone and joins no
  other (`hpo._ray_session`); MCP is stdio with no socket.
- The web package holds no provider SDK, so the web application runs no direct provider API loop
  of its own; all provider contact is through the harness process the operator's terminal row
  launches.

## Agent transcripts sit outside Traitform retention

Your agent's session transcripts are written by its harness, outside every Traitform retention or
deletion control: Claude Code writes them to `~/.claude/projects/`, Codex under its `CODEX_HOME`
(its documentation's example is `~/.codex/history.jsonl`), and Antigravity where it chooses.
Deleting a Traitform project deletes none of its transcripts.

## The trust boundary today, and where it stops holding

The web application binds the loopback address (`127.0.0.1`). Its boundary, `trust_boundary.py`,
checks every request and every WebSocket in one place before a route runs. It judges a connection
first by the address it arrived on: one through anything but the loopback address or a UNIX socket
is refused, always, since the web application serves filesystem reads and writes and an interactive
agent terminal, which is keyboard access to the harness it launches. The Host header must name the
loopback host at the published port where the backend was told one (`TRAITFORM_PUBLISHED_PORT`), and
otherwise at the port the connection arrived on, so a rebinding name is refused. A request of any
method and a WebSocket must carry either no Origin, as a non-browser client such as the MCP tools
does, or the backend's own page's, `http://127.0.0.1` at that port, so a page another server on this
machine serves is refused. The development page's origin is taken only when `TRAITFORM_DEV_ORIGIN`
names it.

Behind those checks every route and WebSocket asks for a key, except `/health`, `/`, the built
page's files and `/api/enter`. Whoever starts the backend makes a start key, new at each start,
which signs a way in: an address holding a code that `/api/enter` exchanges once, within the time
the code states, for a window key. The page keeps the window key in the browser's local storage,
which belongs to its own origin, and sends it as an `Authorization` header on a request and beside
the protocol's name on a WebSocket. No cookie holds it. An agent's session started from the in-app
terminal is given a key of its own in its environment, which opens that session's start and the
panel events of the project it was started in, and nothing else. The backend keeps a digest of
each key in memory and writes no key to a record, a log or a launch argument. A request with no
key is answered 401 with what to do. An answer behind the key is sent `no-cache` and varying on
`Authorization`, and the page is sent with `frame-ancestors 'none'`.

A route that requires a JSON body model refuses any other body before its handler runs
(`routes/_body_common.py`), and the backend answers no CORS preflight. The TensorBoard proxy
(`forward_to_board` in `routes/training.py`, for GET and POST) forwards the body it receives,
leaves `Authorization` out of what it forwards, and drops each header of the answer that sets or
asks for a credential.

What the platform records about who acted is a declaration, not a verification. The MCP server
records which agent harness connected to it (the name and version the client declared in the MCP
handshake, such as `claude-code 2.1.238`), a session id it minted itself, and what the declaring
harness exported about itself to its MCP servers (Claude Code: its own session id and effective
effort; Codex exports nothing), on every audit line and statement record that process writes and as
headers on its pushes to the web application; the model that ran is not recorded, since no harness
forwards it; the in-app terminal records which executable it launched and passes its own session id
down as a correlation any launcher could set. None of it authenticates a person: the person at the
keyboard stays a name the request declared, the breeder's confirmation routes keep taking that name
from the body, and nothing refuses on any of these values.

The Docker image isn't being maintained right now.
In the image, a connection from outside the container cannot arrive on its loopback, so a
forwarder, `socat`, carries the published port from the container's own address to the same port on
its loopback, where the backend listens, and every caller looks local to the backend. Three things
stand in for the arrival check there. The compose file publishes the port on this computer's
`127.0.0.1` alone, which keeps other computers out on Docker's engine 28 or later
(<https://docs.docker.com/engine/network/port-publishing/>). Any other container reaches the page
and the health answer, which hold no data, and is refused everything else for want of a key: one on
the same Docker network through the forwarder, and on Docker Desktop any container through
`host.docker.internal:<port>`, the name a container reaches this computer by
(<https://docs.docker.com/desktop/features/networking/networking-how-tos/>). And the image's first
program, which runs as root, keeps the start key in a file in memory that root alone reads, hands it
to the backend on its standard input, and runs the backend as an ordinary user and the forwarder as
a user of its own, so no program of the backend's user reads the key's file or stops the forwarder
to stand in its place; the backend's own memory holds the key, as it does outside the image. The
start script asks for a way in by one command run in the container as root. Photographs are mounted
read-only. The store lies in a Docker volume, which Docker keeps in a folder of its own, on native
Linux under `/var/lib/docker/volumes/`
(<https://docs.docker.com/engine/storage/volumes/>).

A key sets the window that the backend's starter opened apart from every other page a browser
holds. It tells no person from another, and another program of the same person on this computer
stays trusted. The trust argument rests on the loopback bind and a single trusted machine. None
of the egress above is safe to treat as private-by-default once the platform moves off that machine,
or once the roadmap's centralized or cloud-backed storage lands: the local-first claim that carries
the trust argument stops being true the day data leaves the disk.

## Reporting a vulnerability

Report a vulnerability through GitHub's private vulnerability reporting for this repository (the
Security tab's Report a vulnerability button). If that is not enabled on this repository, open an
issue titled "security" with no details in the issue body; the maintainer will open a private
channel with you from there rather than have the details discussed in public.

Include what you would for any bug report plus what makes this one security-relevant: the affected
component or file, the egress channel or trust boundary involved if one of the above, reproduction
steps, and what you were able to observe or access as a result.

There is no bug bounty. Expect acknowledgement within 7 days of the report landing.
