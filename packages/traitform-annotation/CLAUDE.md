# packages/traitform-annotation

- The one Traitform package this package depends on is `traitform-store`, and it never depends on
  `traitform-mcp` or `traitform-web`. A private copy of a `traitform-store` primitive does not stand in for
  importing it.
- There is one label shape: the per-image label document.
- An external dataset-level COCO is read once, by `format_io.parse_coco_annotations`, on its way
  into per-image label documents. It is never written or trained on.
- VOC, LabelMe and YOLO are not read.
- `json_io.annotation_of_record` is the one decoder of a label document's record.
- `LabelDocument.state` is the one reading of whether a subject is a negative.
