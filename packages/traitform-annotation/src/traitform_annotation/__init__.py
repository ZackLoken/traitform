"""Headless annotation library."""

from traitform_annotation.format_io import parse_coco_annotations
from traitform_annotation.grid import cell_fields
from traitform_annotation.mask_contours import mask_to_polygon_rings
from traitform_annotation.matching import point_in_polygon
from traitform_annotation.state import (
    Annotation,
    BBox,
    Point,
    Polygon,
    bbox_of,
)

__all__ = [
    "Annotation",
    "BBox",
    "Point",
    "Polygon",
    "bbox_of",
    "parse_coco_annotations",
    "point_in_polygon",
    "mask_to_polygon_rings",
    "cell_fields",
]
