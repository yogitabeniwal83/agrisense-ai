import hashlib
import json
from pathlib import Path

from PIL import Image

from training.prompt_008f import (
    audit_tomato_dataset,
    build_human_review_manifest,
    class_for_path,
    freeze_manifest,
    verify_frozen_manifest,
)


def _provenance() -> dict[str, object]:
    return {
        "source": "https://example.invalid/original",
        "doi": "10.example/test",
        "annotationSource": "source-provided named folders",
        "documentedClassFolders": {
            "Tomato_Healthy_leaf": {
                "className": "Tomato___healthy",
                "diseaseCode": "HEALTHY",
            },
            "Tomato_Early_blight_leaf": {
                "className": "Tomato___Early_blight",
                "diseaseCode": "TOMATO_EARLY_BLIGHT",
            },
            "Tomato_leaf_late_blight": {
                "className": "Tomato___Late_blight",
                "diseaseCode": "TOMATO_LATE_BLIGHT",
            },
        },
    }


def test_class_mapping_uses_only_explicit_documented_folder_names() -> None:
    mappings = _provenance()["documentedClassFolders"]
    assert (
        class_for_path(Path("dataset/Tomato_Healthy_leaf/image.jpg"), mappings)["className"]
        == "Tomato___healthy"
    )
    assert class_for_path(Path("dataset/Tomato_Healthy_leaf-ish/image.jpg"), mappings) is None
    assert class_for_path(Path("dataset/0/image.jpg"), mappings) is None


def test_audit_freezes_deterministic_manifest_and_excludes_exact_development_overlap(
    tmp_path: Path,
) -> None:
    dataset = tmp_path / "tomato"
    reference = tmp_path / "development"
    (dataset / "Tomato_Healthy_leaf").mkdir(parents=True)
    (dataset / "Tomato_Early_blight_leaf").mkdir(parents=True)
    reference.mkdir()
    healthy = Image.new("RGB", (40, 40), "green")
    early = Image.new("RGB", (40, 40), "brown")
    for index in range(40):
        healthy.putpixel((index, index), (255, 255, 255))
        early.putpixel((39 - index, index), (0, 0, 0))
    healthy.save(dataset / "Tomato_Healthy_leaf" / "healthy.jpg")
    early.save(dataset / "Tomato_Early_blight_leaf" / "early.jpg")
    (reference / "known.jpg").write_bytes(
        (dataset / "Tomato_Healthy_leaf" / "healthy.jpg").read_bytes()
    )

    manifest, integrity = audit_tomato_dataset(dataset, _provenance(), [reference], 0)
    output = tmp_path / "manifest.json"
    fingerprint = freeze_manifest(output, manifest)

    assert fingerprint == hashlib.sha256(output.read_bytes()).hexdigest()
    assert verify_frozen_manifest(output) == fingerprint
    assert integrity["crossDatasetExactOverlaps"]
    assert integrity["eligiblePerClass"] == {"Tomato___Early_blight": 1}


def test_human_review_manifest_preserves_original_ground_truth_and_stays_pending() -> None:
    manifest = {
        "samples": [
            {
                "sampleId": "sample-1",
                "cropCode": "POTATO",
                "imagePath": "Healthy/sample.jpg",
                "annotationSource": "publisher labels",
            }
        ]
    }
    results = [
        {
            "sampleId": "sample-1",
            "groundTruthClass": "Potato___healthy",
            "predictedClass": "Potato___Late_blight",
            "confidence": 0.91,
            "lowConfidence": False,
            "correct": False,
        }
    ]

    review = build_human_review_manifest(manifest, results, dataset_reference="doi:test")

    assert review["reviewCounts"] == {"PENDING": 1}
    assert review["errors"][0]["originalGroundTruth"] == "Potato___healthy"
    assert review["errors"][0]["humanReviewDecision"] is None
    assert review["originalGroundTruthImmutable"] is True
