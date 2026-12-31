# Traitform

Users stay on the pre-release `alpha-0`, a tag of this repository, until the redesigned application
is released. To get it, clone this repository, check out the tag, and follow the README the tag
holds:

```bash
git checkout alpha-0
```

The application on `main` is the redesign as it is built; the roadmap below says what of it is
built.

Traitform is an agentic phenotyping platform for plant breeding, developed by the Tree Crop
Improvement Program (TCIP) of the Savanna Institute's Research Department and entering alpha
testing. An agent (Claude Code, Codex or Antigravity, or any MCP client) does the work of an ML/CV
engineer: it designs the pipeline, trains and evaluates models, and delivers per-plant results
through the platform's MCP tools. A browser window is where the breeder labels examples, confirms
or corrects the model, confirms what each trait means, and receives the result: `alpha-0`'s window
does each of these, and the redesigned window none of them yet.

Plant breeders know their crops and traits, and the agent makes the ML/CV choices. The platform
supplies what the agent cannot otherwise know (the primitives and their interfaces, the trait
definitions, the scientific rails, the data in hand) and leaves the method to the agent's own
reasoning. There are two surfaces: the agent's is the tool, knowledge and code surface it reasons
through, under the operating contract
(`packages/traitform-mcp/src/traitform_mcp/knowledge/operating-contract.md`); a user's is the
window, the only surface they work through.

Scope today: 2D imagery, RGB and N-channel (GeoTIFF, NPZ, grayscale, and multispectral captures
stored one file per band), in two capture shapes: per-plant photos from a phone, DSLR or ground rig,
and a single georeferenced orthomosaic covering many plants, read window by window rather than
loaded whole. Task heads are provided for detection, instance and semantic segmentation,
classification, ordinal and regression; the agent's own model is not limited to them. 3D point
clouds are not built.

Six crops are in scope: hazelnut, chestnut, currant, elderberry, persimmon and black locust. Their
traits are the controlled vocabulary in `packages/traitform-mcp/src/traitform_mcp/knowledge/crops/crops.yml`.
The first pilot, used as the worked example below, is hazelnut catkin phenology.

## How a result is trusted

Every delivered phenotype (a count, a dimensional measurement, a phenology milestone) passes one
delivery gate (`gate` in `delivery.py`):

- The breeder confirms each trait's operationalization; the agent proposes it with
  `propose_trait`, and only a confirmed revision lets a delivery proceed.
- A delivered number rests on an assessment: `assess_checkpoint` (or `assess_reserved_regions` for a
  mosaic, `calibrate_physical_scale` for a physical unit) fits the operating point on a selection's
  calibration side and checks it on the holdout side against the trait's confirmed criterion.
- A bucket that no passing assessment covers, for its producer, execution record and capture date,
  delivers only under an acknowledgment the breeder records for exactly that result. Some refusals
  take no acknowledgment at all: proposals, more than one producer, no positive state, a unit with
  no scale assessment.
- Every mutating door leaves exactly one audit line; experiments are immutable, a relaunch is a new
  run directory.

## Architecture

```text
┌──────────────────────────────┐         ┌──────────────────────────────┐
│  Agent harness               │  MCP    │  Python MCP server           │
│  Claude Code, Codex,         │ ──────▶ │  (packages/traitform-mcp)    │
│  Antigravity, any client     │  stdio  │  tools, pipelines, knowledge │
└──────────────────────────────┘         └──────────────┬───────────────┘
                                                        │ HTTP
                                                        ▼
┌─────────────────────────────────────────────────────────────────────────┐
│  FastAPI backend + React window (packages/traitform-web)                │
│  the window; the routes of alpha-0's window; the traitform console      │
└─────────────────────────────────────────────────────────────────────────┘
```

Supporting libraries: `packages/traitform-annotation` (label documents, matching) and
`packages/traitform-store` (the storage seam: the institution's records and their History in one
SQLite database, `institution.db` in the institution's folder, and a project's or a dataset's records
and append-only logs in that root's own database, `<root>/.traitform/store.db`; imagery stays files).
`traitform-store` depends on nothing here; `traitform-annotation` depends only on it.

## What the agent works with

- MCP tools: run `python tools/list_tools.py` for the current list. They cover project setup and
  ingest, the subject registry and labels, auto-labeling proposals (SAM prompts and Grounding DINO
  text search ship as engines, with a registry for your own), splits, training and sweeps (Ray
  Tune), evaluation and failure renders, inference over photos or a whole mosaic, assessment,
  delivery, project memory (`report_friction`, `write_retrospective`, `load_project_memory`), and
  steering `alpha-0`'s window (`push_panel_event`, `focus_human_attention`, `capture_live_canvas`,
  `view_gui_state`), which the redesigned window does not answer.
- Domain knowledge: the documents under `packages/traitform-mcp/src/traitform_mcp/knowledge/`, served
  through `serve_domain_knowledge` and written by every terminal launch into the workspace as the
  skills its harness reads, beside the agent's operating contract in its instruction file.
- One build path: the agent writes its own `nn.Module` and `train(ctx)` loop over the platform's
  building blocks (heads, necks, losses, derivations) and a library's own detector, held to the
  model contract; see the `pipeline-design` and `toolkit-inventory` knowledge documents.

## The user's window

The window works on one institution: a breeding program's people, places, crops and plants, whose
store lies in the institution's folder, and its photographs, read where they lie in the folders it
is given. A first run names the institution and the person working, and where several people work the
window asks who is working; Switch person, under the initials, changes it. The view line and its
panel choose the farms, orchards, crops, accessions and years in view. Home holds Overview, what
waits on the person and the orchards by years; Files, the institution's folder, opens from the
institution's name. Notifications, a pane docked at the right, lists what is wrong, worst first,
each with its step, and what completed. Labeling, Training, Inference and Results stand in the top
bar, disabled with their reason.

## Setup

Setup is for Windows and Linux. A fresh machine needs these before the first command:

- git, to clone the repository.
- Miniforge, the conda installer with conda-forge as its only channel; Node comes from the
  environment. Its installers are under
  `https://github.com/conda-forge/miniforge/releases/latest/download/`, named in Miniforge's
  README (`Miniforge3-Windows-x86_64.exe`, `Miniforge3-$(uname)-$(uname -m).sh`). A Miniconda
  install adds the Anaconda channels, whose terms only you can accept, and `conda env create`
  stops until you do.
- On Linux, the libGL and GLib libraries the opencv-python wheel links: on Debian and Ubuntu,
  `sudo apt-get update` then `sudo apt-get install -y libgl1 libglib2.0-0`, since a fresh
  machine holds no package index until the first update.
- For an agent, the command line of each harness you will run, on `PATH` and signed in:
  `claude` (Claude Code), `codex` (Codex) or `agy` (Antigravity).
- Docker, for the container image alone.
- For the tests, PowerShell (`pwsh`) with PSScriptAnalyzer, the PowerShell linter that
  `tests/test_powershell_scripts_analyzed.py` runs over the PowerShell scripts. In `pwsh`,
  `Install-Module -Name PSScriptAnalyzer -Force` installs it.

Every command below runs from the repository root, in a shell conda is initialized for, alike in
bash and PowerShell except the one `export` line, whose PowerShell form sits beside it. Miniforge's
README says the Windows installer's defaults leave `conda` in the Miniforge Prompt alone until
`conda init` is run there ("conda/mamba usable in any terminals"), and that the Unix installer
prompts to initialize your shell ("Unix-like platforms").

```bash
# Python: creates the env and installs the four packages (editable).
conda env create -f environment.yml
conda activate traitform

# Frontend: install, then build the bundle the backend serves (the built bundle is not tracked).
npm --prefix packages/traitform-web/frontend ci
npm --prefix packages/traitform-web/frontend run build
```

The environment installs PyTorch's CUDA build of torch and torchvision, at the versions and the CUDA
label `environment.yml` pins.

The build writes the bundle inside the `traitform-web` package, so the environment's editable install
serves it at once, and records the source it was built from beside it. A backend started from a
checkout whose bundle was not built from the source beside it rebuilds it with the same build before
it serves, with the npm it finds beside its Python or else on the `PATH`. When it cannot (no npm
found, the frontend's packages not installed, a build that fails, a package folder it cannot write
its lock in, or another backend already serving that checkout) it serves the old bundle, and its log
and the notifications area say why and what to do instead. Where it can start no Node, the bundle is
neither checked nor rebuilt, and the backend logs that. The image builds its own bundle. A `v*`
tag's workflow (`.github/workflows/release.yml`) makes the tag's GitHub release, whose source
archives are for reading.

An existing editable checkout gains the `traitform` console script only on the next
`pip install -e packages/traitform-web`.

The Docker image isn't being maintained right now.
`python tools/build_image.py cpu` builds the image from the commit checked out, from the repository
root in the activated environment, and `python tools/build_image.py cu132` the build for a computer
with an NVIDIA GPU. The image holds no agent harness yet. The start folder,
`packages/traitform-web/start/`, starts it and opens the browser on it:

```powershell
.\packages\traitform-web\start\start.ps1 -Photos <name>=<folder>, <name>=<folder> -Outputs <folder>
```

```bash
sh packages/traitform-web/start/start.sh --photos <name>=<folder> --outputs <folder>
```

Each starts the `cu132` build where Docker gives its container the GPU, and the `cpu` build
otherwise. Each photograph folder is mounted read-only at `/data/<name>`, and one that is not there
does not stop the start. Backups go to the outputs' folder. The store lies in the Docker
volume `traitform-institution`, which a new start finds again. `-NoBrowser` and `--no-browser`
print the address that opens the application in place of opening it, and `TRAITFORM_PORT` names
the port on this computer, 8765 unless it is set.

Two more variables are for testing the image on a computer that runs it too, and a person never
sets them:
`TRAITFORM_IMAGE` names the image a build is tagged with and a start runs, `traitform` unless it is
set, so a test image stands apart from a person's; and `TRAITFORM_STORE_VOLUME` names the store's
volume, so a test never touches `traitform-institution`.

The image's checks run on the computer that builds it, with Docker running. `compose.check.yaml`,
at the repository root, is a Compose file: it builds the CPU image from the working tree and starts
its `app`, which has to turn healthy, and each service of its `test` profile is run once and has to
exit 0. Those show what a container sees from inside, and lint the Dockerfile and `start.sh`.
`tests/test_image_from_its_start_script.py` builds the image from the commit checked out and opens
it from `start.sh`, under those two variables and a Compose project and a port of its own.

## Running

```bash
# Backend plus the built window. It prints the address that opens it, which works once, within
# a minute. It refuses to start without the institution's folder.
export TRAITFORM_WORKSPACE=<folder>      # PowerShell: $env:TRAITFORM_WORKSPACE = "<folder>"
python -m traitform_web

# Frontend dev server, proxying /api and /ws to the backend, at http://127.0.0.1:5173. The backend
# serves its page, and prints the address there, when it is started with
# TRAITFORM_DEV_ORIGIN=http://127.0.0.1:5173.
npm --prefix packages/traitform-web/frontend run dev

# The console: `traitform --help` lists every command with what it does.
traitform scan-dataset --project <project> --user <your name> --folder-path images
traitform dump-store <project> <out_dir>

# A made-up program in a new folder, which prints the settings that serve it.
traitform institution make-program small <folder>
```

`TRAITFORM_OUTSIDE_FOLDERS` names the photograph folders, as JSON from each folder's name to its
path, and `TRAITFORM_OUTPUTS` the folder backups go to; the settings `make-program` prints set these
two and `TRAITFORM_WORKSPACE`.

`TRAITFORM_WEB_PORT` overrides the backend's port, and a taken port falls back to one the OS assigns.
Every MCP tool is a `traitform` command of its name with hyphens, called with `--project` and the
`--user` it acts for; a few commands are for the operator alone (`archive-project`,
`import-project`, `write-project-record`, `dump-store`, `distill-learnings`).

An MCP client starts the server itself (see `.mcp.json`). A server acts on the project it was
started for (`python -m traitform_mcp --project <path>`), or, started for none, on the first project
its `initialize_project` creates; both need `TRAITFORM_WORKSPACE`.

The tests and gates are `CLAUDE.md`'s Commands block; `python tools/smoke_terminal_e2e.py claude`
is one live run of a provider row, which spends model turns.

## From images to a delivered number

What an agent walks through on a first project, using the hazelnut catkin pilot as the worked
example. Each tool's full signature is in its description; this is the order, not the interface.

1. `initialize_project`: the project's display name, site and capture invariances, each asked of
   the user.
2. `ingest_images`: copies the photos into `images/<capture date>/` by the date each file states,
   undated ones under `undated/`; `state_capture_date` re-dates them.
3. `register_dataset` and `write_subject_registry`: the dataset's identity, and the subjects (object
   classes) and attributes the user names.
4. Labeling by the user, with proposals from `propose_annotations` to accept or correct. An image
   with nothing to label is marked done; an empty label document alone is never a negative.
5. `draw_splits` (or `plant_aware_group_splits`, grouping by plant): a leakage-free
   train/val/calibration/holdout selection.
6. `preflight_config`, then `launch_training` with the agent's own model source; `monitor_training`
   and `evaluate_model` follow it.
7. `propose_trait`, confirmed by the breeder; then `assess_checkpoint` on the selection.
8. `run_inference`: publishes predictions as a bucket under the assessment.
9. A delivery door: `deliver_per_image_counts`, `deliver_per_plant_csv` or
   `deliver_phenology_milestones` (the last two after `register_plant_registry` and
   `build_plant_mapping`) or `deliver_orthomosaic_plant_counts`. The `delivery` skill says which
   door answers which question.

## Roadmap

Built:

- Detection, instance and semantic segmentation, classification, ordinal and regression, through
  one training path with progressive unfreezing, SAHI slicing, a model contract every detection
  model meets before training, class-weighted and focal losses, augmentation each transform of
  which the project's capture invariances must admit, and Ray Tune sweeps.
- Native per-image label documents with provenance, model proposals reviewed on the canvas, and
  active-learning ranking of the next review batch (`prioritize_review_queue`).
- Whole-mosaic tiled inference with GDAL windowed reads, detections resolved to real-world
  coordinates and matched to a registered plant registry, or attributed to canopy segments.
- State-crossing milestones for any trait whose `crops.yml` entry states a positive state and
  milestone fractions, delivered per plant from per-date buckets.
- A physical-scale path for per-photo dimensional traits.
- `alpha-0`'s in-app agent terminal for three harnesses, resume of a row's last conversation, and
  the hand-off on a switch.
- The redesigned window's frame over one store for the institution: the first run, who is working
  and Switch person, the view line and its panel of farms, orchards, crops, accessions and years,
  Overview, Files, and the Notifications pane with each problem's step.
- The application as one Linux image, built from one commit (`tools/build_image.py`) and started by
  the start folder's script for each system, which reads the photograph folders where they lie and
  lets one browser in by an address that works once.
- Backups of the institution's store, made into the outputs' folder and put back whole, from the
  console (`traitform institution backup`, `traitform institution put-backup-back`).
- The institution's records kept from the console (`traitform institution`): name the institution
  and its units, add farms, orchards, crops, accessions, families, plants, datasets and the other
  records the store keeps from a file, people apart, and edit them, remove one after seeing what
  removing it would take and put it back, give people tiers of what they may do, write every
  record and History out as files, and make a made-up program to try the window on.

Not built yet:

- The redesigned window's Labeling, Training, Inference and Results, its Settings, where the
  controls of backups stand, Search, the agent's pane and Help. Until they are built, users stay on
  `alpha-0`.
- 3D point clouds (LiDAR, SfM): no loader or task type.
- Time-based primitives the toolkit does not provide: the `_julian` milestone traits `crops.yml`
  defines have no producer; a delivered milestone date is validated only through its inputs, not
  against a field-observed date; and a training sample or prediction bucket cannot span several
  captures of one plant. These are open work items, as primitives the agent would compose, not as a
  prescribed pipeline.
- A fully automated active-learning loop with no person in it.
- Plant identity without georeferencing (a QR code or tag on the plant).
- Harnesses beyond the three rows the agent terminal launches (any MCP client can still drive the
  server directly).
- Cloud or multi-user storage; the store is local SQLite and files.
- Hosted, multi-user deployment; the web application binds to loopback as a single-user desktop
  tool.
- BreedBase as the trait source: a breeding program's traits read from its BreedBase over BrAPI.
  `crops.yml` stands in for it until that lands, and goes with it.
- Crop onboarding by a breeder: a crop's traits added through the platform with no code change.
  The institution's store takes a new crop from the console, and the traits stand in `crops.yml`
  for its six crops alone.
- An update path: a new release installed over the previous one with a project intact, and
  documented recovery from a job that will not end, a session that will not start or a project that
  will not open. No persisted format is frozen below `1.0.0`; see [STABILITY.md](STABILITY.md).

## Security and data egress

When the agent works, the breeding data it reads is sent to your model provider, as it would be if
you pasted it into a chat, and the platform does not bound or redact it. Read
[SECURITY.md](SECURITY.md) before using Traitform on commercially sensitive data: it lists every
channel that leaves the machine, the one phone-home you can disable, and the trust boundary the
loopback bind rests on.

Contributing: [CONTRIBUTING.md](CONTRIBUTING.md) says how to report a problem or ask for a feature,
and [CODE_OF_CONDUCT.md](CODE_OF_CONDUCT.md) the standards contributors are held to. What an
adopter can build against today is [STABILITY.md](STABILITY.md)'s; [VERSIONING.md](VERSIONING.md)
explains what the version number does and doesn't promise.

## License

Traitform is released under the [Apache License 2.0](LICENSE) (© 2026 Zack Loken). Commercial use
is permitted. Third-party attributions are in [NOTICE](NOTICE).
