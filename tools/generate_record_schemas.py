"""Generate the snapshot of the JSON schema of every record the platform stores and reads back.

:data:`STORED_RECORDS` lists, by dotted name, each model (or the validator the reader of a
record holds) that a reader validates a platform-written value against: a ``traitform_store`` key, a
run-directory file, a dataset's own document, a log row, a checkpoint's stamp, an exported label
container, or a value held in a free-JSON field of a stored record (a run's config, an audit
line's arguments). A model that validates a caller's input, a derived value or an engine's output
is no entry, and a model one entry nests renders inside that entry.

Each entry renders as the schema its reader validates against (``mode="validation"``), keyed by
its dotted name, in one document written to :data:`SNAPSHOT_PATH`. A change to a stored record's
schema moves the document, and ``tests/test_stored_record_schemas.py`` fails until it is
regenerated in the same change.

Run it after changing a stored record model; it rewrites the snapshot in place.
"""

from __future__ import annotations

import importlib
import json
from typing import TYPE_CHECKING

from pydantic import TypeAdapter

from tests import REPO_ROOT, write_generated

if TYPE_CHECKING:
    from collections.abc import Mapping

SNAPSHOT_PATH = REPO_ROOT / "tests" / "stored_record_schemas.json"

STORED_RECORDS = (
    "traitform_annotation.flags._FLAGS_RECORD",
    "traitform_annotation.verdicts._VERDICT",
    "traitform_mcp.assessment.ASSESSMENT_RECORD",
    "traitform_mcp.audit.AuditLine",
    "traitform_mcp.buckets._BUCKET",
    "traitform_mcp.dataset_layout.DatasetRecord",
    "traitform_mcp.experiments.CancelRequest",
    "traitform_mcp.experiments.FinalStatus",
    "traitform_mcp.experiments._Launched",
    "traitform_mcp.experiments.MetricsRow",
    "traitform_mcp.experiments.RunRecord",
    "traitform_mcp.experiments.SweepRecord",
    "traitform_mcp.institution.backup.Manifest",
    "traitform_mcp.institution.problems.Cause",
    "traitform_mcp.model_registry.CheckpointStamp",
    "traitform_mcp.model_registry.RegistryIndex",
    "traitform_mcp.pipelines.data.band_groups.BandGroupManifest",
    "traitform_mcp.pipelines.data.selection._SELECTION",
    "traitform_mcp.pipelines.data.selection._STORED_GROUND_TRUTH",
    "traitform_mcp.pipelines.delivery_events_schema.Acknowledgment",
    "traitform_mcp.pipelines.delivery_events_schema.DeliveryEventRecord",
    "traitform_mcp.pipelines.inference.generic_predictor.SliceBatch",
    "traitform_mcp.pipelines.postprocessing.plant_mapping._MAPPING_RECORD",
    "traitform_mcp.pipelines.postprocessing.plant_mapping._MappingBuilt",
    "traitform_mcp.pipelines.postprocessing.plant_mapping._PLANT_REGISTRY",
    "traitform_mcp.pipelines.schemas.EvaluationSpec",
    "traitform_mcp.pipelines.schemas.TrainConfigSchema",
    "traitform_mcp.pipelines.training.lr_range.LrRangeResult",
    "traitform_mcp.project_record.ProjectRecord",
    "traitform_mcp.subject_registry._REGISTRY",
    "traitform_mcp.tools.inference_tools.RasterPassIdentity",
    "traitform_mcp.tools.ingest_tools.LabelExport",
    "traitform_mcp.tools.meta_tools.FrictionReport",
    "traitform_mcp.tools.meta_tools.Retrospective",
    "traitform_mcp.tools.project_tools._DATASET_REGISTRY",
    "traitform_mcp.tools.project_tools.LastRetrospective",
    "traitform_mcp.tools.proposal_tools.ProposalStaging",
    "traitform_mcp.traits.TraitRecord",
    "traitform_mcp.web_client.CanvasGeometry",
    "traitform_mcp.web_client.CanvasMeta",
    "traitform_mcp.web_client._PersistedGuiState",
    "traitform_store.Accession",
    "traitform_store.Assignment",
    "traitform_store.Capture",
    "traitform_store.Change",
    "traitform_store.Crop",
    "traitform_store.Dataset",
    "traitform_store.Event",
    "traitform_store.Family",
    "traitform_store.Farm",
    "traitform_store.Institution",
    "traitform_store.Item",
    "traitform_store.Orchard",
    "traitform_store.Person",
    "traitform_store.Plant",
    "traitform_store.Removal",
    "traitform_store.Sample",
    "traitform_store.SavedView",
    "traitform_store.Tier",
    "traitform_store.Window",
    "traitform_web.routes.sessions.AnnotationStats",
    "traitform_web.routes.terminal.SessionStartReported",
    "traitform_web.routes.terminal.TerminalEnded",
    "traitform_web.routes.terminal.TerminalLaunch",
)
"""The stored record entries, each the dotted name of a model or of the adapter its reader holds."""


def stored_record_adapters() -> dict[str, TypeAdapter]:
    """Return each :data:`STORED_RECORDS` entry as the adapter validating it, by dotted name.

    An entry naming a ``TypeAdapter`` is that adapter, the one its reader calls; any other is
    wrapped in one.
    """
    adapters: dict[str, TypeAdapter] = {}
    for dotted in STORED_RECORDS:
        module, attribute = dotted.rsplit(".", 1)
        declared = getattr(importlib.import_module(module), attribute)
        adapters[dotted] = (
            declared
            if isinstance(declared, TypeAdapter)
            else TypeAdapter(declared)
        )
    return adapters


def render(adapters: Mapping[str, TypeAdapter]) -> str:
    """Return the snapshot document of ``adapters``, each rendered as its reader validates.

    The document is a JSON object keyed by dotted name, every object's keys sorted, each value
    the adapter's validation-mode JSON schema, indented, ending in a newline.
    """
    schemas = {
        name: adapters[name].json_schema(mode="validation")
        for name in sorted(adapters)
    }
    return json.dumps(schemas, indent=2, sort_keys=True) + "\n"


def main() -> int:
    """Write the snapshot of :data:`STORED_RECORDS` and return 0."""
    return write_generated(SNAPSHOT_PATH, render(stored_record_adapters()))


if __name__ == "__main__":
    raise SystemExit(main())
