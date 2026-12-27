"""A failure answered in words, or stepped over, is in its module's log with its traceback."""

from __future__ import annotations

import asyncio
import logging
import subprocess
import sys
import time
from pathlib import Path
from typing import TYPE_CHECKING, NoReturn

import pytest

pytest.importorskip("torch")
import torch
from starlette.websockets import WebSocket
from traitform_mcp import experiments
from traitform_mcp.dataset_layout import UNDATED_BUCKET, image_dir
from traitform_mcp.pipelines import model_contract
from traitform_mcp.pipelines.execution import Stated
from traitform_mcp.pipelines.training import (
    eval_runners,
    generic_trainer,
    subprocess_worker,
    tensorboard_manager,
)
from traitform_mcp.tools import training_tools
from traitform_web import terminal as pty_host
from traitform_web.routes import inference as inference_routes
from traitform_web.routes import terminal as terminal_routes
from traitform_web.routes import training as training_routes

from tests._producer_fixtures import seed_bud_images, write_image
from tests._terminal_fixtures import StubPty, wire_stub_spawn
from tests._training_values import (
    IOU_THRESHOLD,
    RATIONALE,
    drawn_split,
    overfit_optimizer,
)
from tests._verified_checkpoint_fixtures import (
    SAMPLE_CONF,
    opened_sweep,
    registered_checkpoint,
)
from tests.tiny_trainer_fixtures import (
    TINY_TRAINER_FILE,
    regressor_config,
    write_regression_dataset,
)

if TYPE_CHECKING:
    from collections.abc import Callable, Mapping

    from fastapi.testclient import TestClient

PIPELINES = "traitform_mcp.pipelines"
TRAINING_TOOLS = "traitform_mcp.tools.training_tools"
CLS_DIMS = {"in_chans": 3, "num_classes": 2, "img_size": (64, 64)}
"""What a classifier's synthetic batch is built at."""


class _InjectedError(Exception):
    """A failure no code under test raises itself."""


def _failing(*_args: object, **_kwargs: object) -> NoReturn:
    raise _InjectedError("injected")


def build_failing_model(**_kwargs: object) -> NoReturn:
    """Raise in place of building a model."""
    raise _InjectedError("injected")


type Caught = Callable[[str, type[BaseException]], list[str]]
"""Given a module and an error, the messages it logged that carry that error's traceback."""


@pytest.fixture
def caught(caplog: pytest.LogCaptureFixture) -> Caught:
    """Return the reader of what each module logs from here on, debug records included."""
    for package in ("traitform_annotation", "traitform_mcp", "traitform_web"):
        caplog.set_level(logging.DEBUG, logger=package)

    def read(module: str, error: type[BaseException]) -> list[str]:
        return [
            record.getMessage()
            for record in caplog.records
            if record.name == module
            and record.exc_info
            and isinstance(record.exc_info[1], error)
        ]

    return read


def _broken(path: Path) -> Path:
    """Write a file at ``path`` that no image or raster reader opens, and return it."""
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_bytes(b"this is not an image at all")
    return path


def _regression_config(project: Path, **overrides: object) -> dict:
    """Return a config of ``project`` for the tiny regressor over four frames, one held out."""
    images_dir, csv_path = write_regression_dataset(
        project / "ds",
        intensities=[0.0, 0.25, 0.5, 1.0],
        values=[0.1, 0.3, 0.5, 0.9],
    )
    return regressor_config(
        data={
            "images_dir": str(images_dir),
            "labels_dir": str(csv_path),
            "split": drawn_split(val_ratio=0.25, seed=3),
        },
        project=project,
        **overrides,
    )


# -- images and rasters ------------------------------------------------------------


def test_a_frame_with_no_exif_accessor(caught: Caught) -> None:
    from PIL import Image
    from traitform_annotation.utils import auto_orient_image

    frame = Image.new("RGB", (4, 4))
    assert auto_orient_image(frame).size == (4, 4)
    assert caught("traitform_annotation.utils", AttributeError)


def test_an_image_a_grid_cannot_draw(tmp_path: Path, caught: Caught) -> None:
    from traitform_annotation.viz import render_grid

    broken = _broken(tmp_path / "broken.jpg")
    render_grid([str(broken)], output_path=str(tmp_path / "grid.png"))
    (message,) = caught("traitform_annotation.viz", OSError)
    assert str(broken) in message


def test_a_tiff_whose_tags_do_not_read(tmp_path: Path, caught: Caught) -> None:
    from traitform_mcp.pipelines.data.band_groups import _read_xmp_tags

    broken = _broken(tmp_path / "broken.tif")
    assert _read_xmp_tags(broken) is None
    (message,) = caught(f"{PIPELINES}.data.band_groups", Exception)
    assert str(broken) in message


def test_a_raster_dropped_from_the_band_statistics(
    tmp_path: Path, caught: Caught
) -> None:
    from traitform_mcp.pipelines.derivations import (
        band_normalization_stats,
        band_normalization_stats_sampled,
    )

    broken = _broken(tmp_path / "broken.tif")
    whole = band_normalization_stats([broken], 3, max_images=1, seed=0)
    sampled = band_normalization_stats_sampled(
        [broken],
        3,
        seed=0,
        window_size=8,
        max_windows_per_image=1,
        max_images=1,
    )
    assert (whole, sampled) == (None, None)
    messages = caught(f"{PIPELINES}.derivations", Exception)
    assert [str(broken) in message for message in messages] == [True, True]


def test_an_overview_sidecar_that_does_not_parse(
    tmp_path: Path, caught: Caught
) -> None:
    from traitform_mcp.pipelines.overviews import (
        overview_sidecar,
        sidecar_valid,
    )

    raster = tmp_path / "ortho.tif"
    sidecar = _broken(Path(overview_sidecar(raster)))
    assert sidecar_valid(raster) is False
    (message,) = caught(f"{PIPELINES}.overviews", Exception)
    assert str(sidecar) in message


def test_a_photograph_whose_stamp_does_not_open(
    tmp_path: Path, caught: Caught
) -> None:
    from traitform_mcp.pipelines.postprocessing.plant_mapping import (
        read_image_stamp,
    )

    broken = _broken(tmp_path / "broken.jpg")
    assert read_image_stamp(broken, "2026-02-11").readable is False
    (message,) = caught(f"{PIPELINES}.postprocessing.plant_mapping", OSError)
    assert str(broken) in message


@pytest.mark.parametrize(
    "row", ["p1,a,1,1,1,north,-90.0", "p1,a,1,1,1", "p1,a,1,1,1,,"]
)
def test_a_plant_row_without_coordinates(caught: Caught, row: str) -> None:
    """Each such row is skipped, the log naming its line, and the row after it is kept."""
    from traitform_mcp.pipelines.postprocessing.plant_mapping import (
        read_plant_csv_bytes,
    )

    header = (
        "plant_id,accession_name,plot_number,row_number,col_number,"
        "WGS84_centroid_y,WGS84_centroid_x"
    )
    read = read_plant_csv_bytes(
        f"{header}\n{row}\np2,a,1,1,2,43.0,-90.0\n".encode()
    )
    assert [plant.plant_id for plant in read] == ["p2"]
    (message,) = caught(f"{PIPELINES}.postprocessing.plant_mapping", Exception)
    assert "line 2" in message


@pytest.mark.parametrize("name", ["broken.jpg", "broken.tif"])
def test_a_file_whose_capture_date_cannot_be_read(
    project: Path, tmp_path: Path, caught: Caught, name: str
) -> None:
    from traitform_mcp.tools.ingest_tools import IngestManifest, ingest_images

    broken = _broken(tmp_path / "raw" / name)
    manifest = ingest_images(project, str(broken.parent), actor=None)
    assert isinstance(manifest, IngestManifest), manifest
    assert [file.date.kind for file in manifest.files] == ["unreadable"]
    messages = caught("traitform_mcp.tools.ingest_tools", Exception)
    assert any(name in message for message in messages), messages


def test_a_photograph_whose_exif_block_cannot_be_read(
    project: Path,
    tmp_path: Path,
    monkeypatch: pytest.MonkeyPatch,
    caught: Caught,
) -> None:
    from traitform_mcp.pipelines import image_utils
    from traitform_mcp.tools.ingest_tools import IngestManifest, ingest_images

    raw = tmp_path / "raw"
    raw.mkdir()
    write_image(raw / "frame.jpg")
    monkeypatch.setattr(image_utils, "exif_capture_time", _failing)
    manifest = ingest_images(project, str(raw), actor=None)
    assert isinstance(manifest, IngestManifest), manifest
    assert [file.date.kind for file in manifest.files] == ["unreadable"]
    (message,) = caught("traitform_mcp.tools.ingest_tools", _InjectedError)
    assert "frame.jpg" in message


# -- models and training -----------------------------------------------------------


def test_a_library_that_does_not_import(
    monkeypatch: pytest.MonkeyPatch, caught: Caught
) -> None:
    from traitform_mcp.pipelines.model_build import capture_env

    monkeypatch.setitem(sys.modules, "timm", None)
    assert capture_env()["timm"] is None
    (message,) = caught(f"{PIPELINES}.model_build", ImportError)
    assert "timm" in message


class _FailingModel(torch.nn.Module):
    """A one-weight model whose every forward raises."""

    def __init__(self) -> None:
        super().__init__()
        self.weight = torch.nn.Parameter(torch.zeros(1))

    def forward(self, *_args: object) -> NoReturn:
        raise _InjectedError("injected")


def test_a_model_the_contract_cannot_drive(caught: Caught) -> None:
    """The training pass and the evaluation pass each log their own failure."""
    report = model_contract.check_model_contract(
        _FailingModel(),
        "classification",
        device=torch.device("cpu"),
        dims=CLS_DIMS,
    )
    assert report["ok"] is False
    assert (
        len(caught(f"{PIPELINES}.model_contract", _InjectedError))
        == len(report["issues"])
        == 2
    )


def test_a_model_the_overfit_check_cannot_step(caught: Caught) -> None:
    report = model_contract.overfit_check(
        _FailingModel(),
        "classification",
        optimizer=overfit_optimizer(),
        steps=1,
        dims=CLS_DIMS,
        seed=0,
        deterministic=False,
        device=torch.device("cpu"),
    )
    assert report.issue == "optimization step failed: injected"
    assert len(caught(f"{PIPELINES}.model_contract", _InjectedError)) == 1


def test_a_config_preflight_cannot_resolve(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch, caught: Caught
) -> None:
    monkeypatch.setattr(training_tools, "resolve_run", _failing)
    answer = training_tools.preflight_config(
        tmp_path, _regression_config(tmp_path)
    )
    assert "injected" in answer["issues"]
    assert len(caught(TRAINING_TOOLS, _InjectedError)) == 1


def test_a_builder_preflight_cannot_import(
    tmp_path: Path, caught: Caught
) -> None:
    config = _regression_config(
        tmp_path, builder="tiny_trainer_fixtures:build_nothing"
    )
    issues = training_tools.preflight_config(tmp_path, config)["issues"]
    assert any("not importable" in issue for issue in issues), issues
    assert len(caught(TRAINING_TOOLS, Exception)) == 1


def test_a_model_the_smoke_cannot_build(
    tmp_path: Path, caught: Caught
) -> None:
    config = _regression_config(
        tmp_path, builder=f"{Path(__file__).stem}:build_failing_model"
    )
    config["model_source"]["source_files"] = [TINY_TRAINER_FILE, __file__]
    issues = training_tools.preflight_config(tmp_path, config, smoke=True)[
        "issues"
    ]
    assert issues == ["model smoke build failed: injected"]
    messages = caught(TRAINING_TOOLS, Exception)
    assert len(messages) == 1, messages


def test_an_epoch_row_the_smoke_cannot_read(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch, caught: Caught
) -> None:
    monkeypatch.setattr(generic_trainer, "selection_value", _failing)
    issues = training_tools.preflight_config(
        tmp_path, _regression_config(tmp_path), smoke=True
    )["issues"]
    assert issues == ["epoch row: injected"]
    assert len(caught(TRAINING_TOOLS, _InjectedError)) == 1


def test_an_overfit_check_that_fails(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch, caught: Caught
) -> None:
    monkeypatch.setattr(model_contract, "overfit_check", _failing)
    answer = training_tools.preflight_config(
        tmp_path, _regression_config(tmp_path), smoke=True, overfit=True
    )
    assert answer["overfit_check"]["issue"] == "overfit check failed: injected"
    assert len(caught(TRAINING_TOOLS, _InjectedError)) == 1


def test_a_trial_that_does_not_resolve(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch, caught: Caught
) -> None:
    sweep = opened_sweep(tmp_path, _regression_config(tmp_path))
    monkeypatch.setattr(training_tools, "resolve_run", _failing)
    trial = training_tools.open_trial(sweep, "t0", {"optimizer.head_lr": 0.01})
    assert experiments.observe_run(trial).status_error == "injected"
    (message,) = caught(TRAINING_TOOLS, _InjectedError)
    assert trial.name in message


def test_a_trial_whose_body_raises(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch, caught: Caught
) -> None:
    sweep = opened_sweep(tmp_path, _regression_config(tmp_path))
    monkeypatch.setattr(subprocess_worker, "run_directory", _failing)
    training_tools._run_hpo_trial(
        {"optimizer.head_lr": 0.01}, lambda _value: None, sweep, "t0"
    )
    assert len(caught(TRAINING_TOOLS, _InjectedError)) == 1


def test_a_dataset_that_yields_no_batch(caught: Caught) -> None:
    class _Unreadable:
        def __len__(self) -> int:
            return 1

        def __getitem__(self, _index: int) -> NoReturn:
            raise _InjectedError("injected")

    reason = training_tools._one_real_batch("regression", _Unreadable())  # type: ignore[arg-type]
    assert reason == "_InjectedError: injected"
    assert len(caught(TRAINING_TOOLS, _InjectedError)) == 1


@pytest.mark.usefixtures("seed_bud_trait_spec")
def test_an_evaluation_whose_dataset_does_not_build(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch, caught: Caught
) -> None:
    from traitform_mcp.pipelines.data import split_construction

    images_dir = seed_bud_images(image_dir(tmp_path, UNDATED_BUCKET))
    checkpoint = registered_checkpoint(tmp_path)
    monkeypatch.setattr(split_construction, "predictor_dataset", _failing)
    monkeypatch.setattr(eval_runners, "run_test_evaluation", _failing)
    answer = training_tools.evaluate_model(
        tmp_path,
        str(checkpoint),
        str(images_dir),
        stated=Stated(conf=SAMPLE_CONF, rationale=RATIONALE),
        iou_threshold=IOU_THRESHOLD,
    )
    assert answer == {"error": "Failed to build dataset: injected"}
    assert len(caught(TRAINING_TOOLS, _InjectedError)) == 1


def test_a_tensorboard_that_does_not_launch(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch, caught: Caught
) -> None:
    monkeypatch.setattr(tensorboard_manager.subprocess, "Popen", _failing)
    answer = tensorboard_manager.launch_tensorboard(tmp_path)
    assert isinstance(answer, tensorboard_manager.TensorboardFailure)
    assert (
        len(caught(f"{PIPELINES}.training.tensorboard_manager", Exception))
        == 1
    )


def test_a_tensorboard_capture_that_does_not_close(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch, caught: Caught
) -> None:
    class _Unclosable:
        def close(self) -> NoReturn:
            raise OSError("no space left")

    ended = subprocess.Popen([sys.executable, "-c", ""])
    ended.wait(timeout=60)
    key = tensorboard_manager.canonical_path(tmp_path)
    monkeypatch.setitem(
        tensorboard_manager._TB_PROCESSES,
        key,
        tensorboard_manager._Launched(
            proc=ended,
            output=_Unclosable(),  # type: ignore[arg-type]
            serving=None,  # type: ignore[arg-type]
        ),
    )
    stopped = tensorboard_manager.stop_tensorboard(str(tmp_path))
    assert stopped == {"status": "stopped", "pid": ended.pid}
    assert (
        len(caught(f"{PIPELINES}.training.tensorboard_manager", OSError)) == 1
    )


# -- the web application -----------------------------------------------------------


def test_an_overview_build_that_fails(
    client: TestClient, tmp_path: Path, caught: Caught
) -> None:
    """The build's failure and the unreadable pyramid it is then asked for are both logged."""
    broken = _broken(tmp_path / "broken.tif")
    job = client.post(
        "/api/images/overviews", json={"path": str(broken)}
    ).json()
    deadline = time.monotonic() + 30
    while job["state"]["status"] not in experiments.FINAL_STATES:
        assert time.monotonic() < deadline, job
        time.sleep(0.05)
        job = client.get(
            "/api/images/overviews/status", params={"job_id": job["job_id"]}
        ).json()
    assert job["state"]["status"] == "failed"
    messages = caught("traitform_web.routes.images", Exception)
    assert [broken.name in message for message in messages] == [True, True]


async def _received() -> Mapping[str, object]:
    return {"type": "websocket.connect"}


async def _sent_to_a_gone_client(message: Mapping[str, object]) -> None:
    if message["type"] != "websocket.accept":
        raise OSError("the client is gone")


@pytest.mark.parametrize(
    ("module", "stream"),
    [
        (inference_routes, inference_routes.stream_job),
        (training_routes, training_routes.training_stream_ws),
    ],
)
@pytest.mark.usefixtures("opened_project")
def test_a_stream_whose_client_left(
    module: object, stream: Callable, caught: Caught
) -> None:
    """A stream whose client left before its first frame ends, its close refused."""
    socket = WebSocket(
        {"type": "websocket"},
        _received,  # type: ignore[arg-type]
        _sent_to_a_gone_client,  # type: ignore[arg-type]
    )
    asyncio.run(stream(socket, "never-launched"))
    assert len(caught(module.__name__, RuntimeError)) == 1  # type: ignore[attr-defined]


class _DyingPty(StubPty):
    """A process whose every call but its termination raises, as a dying PTY's do."""

    def isalive(self) -> bool:
        raise EOFError("pty is closed")

    def resize(self, _rows: int, _cols: int) -> NoReturn:
        raise EOFError("pty is closed")

    def read(self) -> NoReturn:
        raise EOFError("pty is closed")

    def close(self) -> NoReturn:
        raise OSError("pty is closed")


def test_a_terminal_whose_process_is_dying(
    monkeypatch: pytest.MonkeyPatch, caught: Caught
) -> None:
    """A resize of it does nothing and an end of it is an end, each logging what it met."""
    wire_stub_spawn(monkeypatch, _DyingPty(survives=False))
    session = terminal_routes.TerminalSession("term_test")
    started = session.start(24, 80, pty_host.PROVIDERS[0], "user:tester")
    assert started.kind == "prepared", started
    session.resize(30, 100)
    assert session.terminate() is True
    assert len(caught("traitform_web.routes.terminal", EOFError)) == 2


def test_a_terminal_that_does_not_close(caught: Caught) -> None:
    """Its reader still tells the session that the process ended."""
    ended: list[bool] = []
    reader = pty_host.start_reader(
        _DyingPty(survives=False),
        lambda _output: None,
        lambda: ended.append(True),
        "reader",
    )
    reader.join(timeout=30)
    assert ended == [True]
    assert len(caught("traitform_web.terminal", OSError)) == 1
