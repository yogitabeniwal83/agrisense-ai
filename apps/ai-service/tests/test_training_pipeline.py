import csv
import json
from pathlib import Path
import zipfile

from PIL import Image
import pytest

from training.acceptance import evaluate_acceptance
from training.field_development import ImageRecord, duplicate_groups, stratified_windows
from training.manifest import distribution_report, load_provenance, load_samples
from training.metrics import classification_metrics
from training.prepare_plantvillage import prepare
from training.train import imbalance_weights


def test_manifest_reports_distribution_and_preserves_isolated_splits(tmp_path: Path) -> None:
    root = tmp_path / "dataset"
    root.mkdir()
    rows = [
        ("train.jpg", "Tomato___healthy", "TOMATO", "train", "plant-1"),
        ("validation.jpg", "Tomato___Early_blight", "TOMATO", "validation", "plant-2"),
        ("test.jpg", "Tomato___Early_blight", "TOMATO", "test", "plant-3"),
    ]
    for name, *_ in rows:
        Image.new("RGB", (32, 32), "green").save(root / name)
    manifest = root / "samples.csv"
    write_manifest(manifest, rows)

    samples = load_samples(
        manifest, root, {"Tomato___healthy", "Tomato___Early_blight"}
    )
    report = distribution_report(samples)

    assert report["total"] == 3
    assert report["splits"]["test"]["classes"]["Tomato___Early_blight"] == 1


def test_manifest_rejects_group_leakage(tmp_path: Path) -> None:
    root = tmp_path / "dataset"
    root.mkdir()
    rows = [
        ("train.jpg", "Tomato___healthy", "TOMATO", "train", "same-plant"),
        ("validation.jpg", "Tomato___healthy", "TOMATO", "validation", "same-plant"),
        ("test.jpg", "Tomato___healthy", "TOMATO", "test", "plant-2"),
    ]
    for name, *_ in rows:
        Image.new("RGB", (32, 32), "green").save(root / name)
    manifest = root / "samples.csv"
    write_manifest(manifest, rows)

    with pytest.raises(ValueError, match="Data leakage"):
        load_samples(manifest, root, {"Tomato___healthy"})


def test_development_manifest_can_require_train_and_validation_only(tmp_path: Path) -> None:
    root = tmp_path / "dataset"
    root.mkdir()
    rows = [
        ("train.jpg", "Potato___healthy", "POTATO", "train", "field-1"),
        (
            "validation.jpg",
            "Potato___Late_blight",
            "POTATO",
            "validation",
            "field-2",
        ),
    ]
    for name, *_ in rows:
        Image.new("RGB", (32, 32), "green").save(root / name)
    manifest = root / "samples.csv"
    write_manifest(manifest, rows)

    samples = load_samples(
        manifest,
        root,
        {"Potato___healthy", "Potato___Late_blight"},
        required_splits={"train", "validation"},
    )

    assert {sample.split for sample in samples} == {"train", "validation"}


def test_field_acquisition_windows_are_deterministic_and_bounded() -> None:
    first = stratified_windows(100, 1000, 60, 1729)
    second = stratified_windows(100, 1000, 60, 1729)

    assert first == second
    assert sum(length for _offset, length in first) == 60
    assert all(100 <= offset and offset + length <= 1000 for offset, length in first)


def test_field_duplicate_groups_join_exact_and_near_duplicates(tmp_path: Path) -> None:
    records = [
        ImageRecord(tmp_path / "a", "a", "healthy", "field", "same", 0b0000, 1, 1, "JPEG"),
        ImageRecord(tmp_path / "b", "b", "healthy", "field", "same", 0b1111, 1, 1, "JPEG"),
        ImageRecord(tmp_path / "c", "c", "healthy", "field", "other", 0b1110, 1, 1, "JPEG"),
    ]

    groups, exact_links, near_pairs = duplicate_groups(records, near_distance=1)

    assert exact_links == 1
    assert near_pairs >= 1
    assert groups.find(0) == groups.find(1) == groups.find(2)


def test_unreviewed_dataset_provenance_is_rejected(tmp_path: Path) -> None:
    path = tmp_path / "dataset-metadata.json"
    path.write_text(
        json.dumps(
            {
                "name": "candidate",
                "source": "https://example.test/dataset",
                "sourceRepository": "https://example.test/repository",
                "version": "1",
                "downloadDate": "2026-10-17",
                "license": "review-required",
                "licenseUrl": "https://example.test/license",
                "attribution": "review-required",
                "attributionRequirements": "review-required",
                "permittedUse": "review-required",
                "commercialUseStatus": "review-required",
                "modificationPermissions": "review-required",
                "redistributionConditions": "review-required",
                "citation": "review-required",
                "reviewStatus": "DATASET_LICENSE_REVIEW_REQUIRED",
                "cropClasses": ["TOMATO"],
                "diseaseClasses": ["TOMATO_EARLY_BLIGHT"],
                "limitations": ["Synthetic test fixture only"],
                "provenanceReviewed": False,
                "licenseReviewed": False,
            }
        ),
        encoding="utf-8",
    )

    with pytest.raises(ValueError, match="not been reviewed"):
        load_provenance(path)


def test_metrics_include_macro_per_class_and_confusion_matrix() -> None:
    metrics = classification_metrics(
        [0, 0, 1, 1],
        [0, 1, 1, 1],
        ["healthy", "early-blight"],
        [[0.9, 0.1], [0.4, 0.6], [0.1, 0.9], [0.2, 0.8]],
    )

    assert metrics["accuracy"] == 0.75
    assert metrics["macroF1"] > 0
    assert metrics["perClass"]["healthy"]["support"] == 2
    assert metrics["confusionMatrix"]["values"] == [[1, 1], [0, 2]]
    assert metrics["topKAccuracy"] == 1.0


def test_acceptance_gate_fails_until_criteria_are_reviewed() -> None:
    metrics = {
        "macroF1": 0.95,
        "perClass": {
            "Tomato___Early_blight": {"recall": 0.95},
            "Potato___Late_blight": {"recall": 0.95},
        },
    }
    classes = [
        {"className": "Tomato___Early_blight", "diseaseCode": "TOMATO_EARLY_BLIGHT"},
        {"className": "Potato___Late_blight", "diseaseCode": "POTATO_LATE_BLIGHT"},
    ]
    criteria = {
        "criteriaReviewed": False,
        "metadataSchemaVersion": 1,
        "minimumMacroF1": 0.8,
        "requiredDiseaseCodes": ["TOMATO_EARLY_BLIGHT", "POTATO_LATE_BLIGHT"],
        "minimumRecallByDiseaseCode": {
            "TOMATO_EARLY_BLIGHT": 0.8,
            "POTATO_LATE_BLIGHT": 0.8,
        },
    }

    result = evaluate_acceptance(
        metrics,
        classes,
        criteria,
        provenance_reviewed=True,
        license_reviewed=True,
    )

    assert result["passed"] is False
    assert result["result"] == "MODEL NOT APPROVED FOR PRODUCTION"

    criteria["criteriaReviewed"] = True
    approved = evaluate_acceptance(
        metrics,
        classes,
        criteria,
        provenance_reviewed=True,
        license_reviewed=True,
    )

    assert approved["passed"] is True
    assert approved["result"] == "MODEL APPROVED FOR PRODUCTION"


def test_acceptance_gate_rejects_an_unreviewed_dataset_license() -> None:
    metrics = {"macroF1": 1.0, "perClass": {"healthy": {"recall": 1.0}}}
    classes = [{"className": "healthy", "diseaseCode": "HEALTHY"}]
    criteria = {
        "criteriaReviewed": True,
        "metadataSchemaVersion": 1,
        "minimumMacroF1": 0.8,
        "requiredDiseaseCodes": ["HEALTHY"],
        "minimumRecallByDiseaseCode": {"HEALTHY": 0.8},
    }

    result = evaluate_acceptance(
        metrics,
        classes,
        criteria,
        provenance_reviewed=True,
        license_reviewed=False,
    )

    assert result["passed"] is False
    assert "license" in result["failures"][0].lower()


def test_imbalance_uses_explicit_class_weights_only_above_threshold() -> None:
    samples = [
        type("SampleStub", (), {"class_name": "healthy"})()
        for _ in range(4)
    ] + [type("SampleStub", (), {"class_name": "disease"})()]

    weights = imbalance_weights(samples, {"healthy": 0, "disease": 1}, 1.5)

    assert weights == [0.625, 2.5]


def test_plantvillage_preparation_uses_original_color_images_and_isolated_groups(
    tmp_path: Path,
) -> None:
    archive_path = tmp_path / "data.zip"
    leaf_map_path = tmp_path / "leaf-map.json"
    mapping_path = tmp_path / "class-mapping.json"
    output_root = tmp_path / "prepared"
    class_names = ["Tomato___healthy", "Tomato___Early_blight"]
    with zipfile.ZipFile(archive_path, "w") as archive:
        for class_index, class_name in enumerate(class_names):
            for image_index in range(8):
                image_path = tmp_path / f"source-{class_index}-{image_index}.jpg"
                image = Image.new("RGB", (32, 32))
                image.putdata(
                    [
                        (
                            (x * 31 + y * 17 + image_index * 13) % 256,
                            (x * y * (image_index + 1) + class_index * 71) % 256,
                            (y * 29 + x * (image_index + 3)) % 256,
                        )
                        for y in range(32)
                        for x in range(32)
                    ]
                )
                image.save(image_path)
                member_name = (
                    f"raw/color/{class_name}/"
                    f"uuid-{class_index}-{image_index}___leaf-{class_index}-{image_index}.JPG"
                )
                archive.write(image_path, member_name)
            archive.writestr(
                f"raw/segmented/{class_name}/ignored.jpg", b"not-selected"
            )
    leaf_map_path.write_text("{}", encoding="utf-8")
    mapping_path.write_text(
        json.dumps(
            {
                "classes": [
                    {
                        "sourceClassName": class_name,
                        "cropCode": "TOMATO",
                        "diseaseCode": "HEALTHY" if "healthy" in class_name else "EARLY",
                    }
                    for class_name in class_names
                ]
            }
        ),
        encoding="utf-8",
    )

    report = prepare(
        archive_path,
        leaf_map_path,
        mapping_path,
        output_root,
        seed=1729,
        ratios=(0.7, 0.15, 0.15),
        source_revision="test-revision",
    )
    samples = load_samples(
        output_root / "samples.csv",
        output_root,
        set(class_names),
    )

    assert report["totalImages"] == 16
    assert report["groupLeakageCount"] == 0
    assert report["corruptImages"] == []
    assert {sample.split for sample in samples} == {"train", "validation", "test"}
    assert all("segmented" not in sample.relative_path for sample in samples)


def test_plantvillage_preparation_rejects_missing_configured_classes(
    tmp_path: Path,
) -> None:
    archive_path = tmp_path / "data.zip"
    image_path = tmp_path / "tomato.jpg"
    Image.new("RGB", (32, 32), "green").save(image_path)
    with zipfile.ZipFile(archive_path, "w") as archive:
        archive.write(
            image_path,
            "raw/color/Tomato___healthy/uuid___tomato.JPG",
        )
    leaf_map_path = tmp_path / "leaf-map.json"
    leaf_map_path.write_text("{}", encoding="utf-8")
    mapping_path = tmp_path / "class-mapping.json"
    mapping_path.write_text(
        json.dumps(
            {
                "classes": [
                    {
                        "sourceClassName": "Tomato___healthy",
                        "cropCode": "TOMATO",
                        "diseaseCode": "HEALTHY",
                    },
                    {
                        "sourceClassName": "Potato___Late_blight",
                        "cropCode": "POTATO",
                        "diseaseCode": "POTATO_LATE_BLIGHT",
                    }
                ]
            }
        ),
        encoding="utf-8",
    )

    with pytest.raises(ValueError, match="Potato___Late_blight"):
        prepare(
            archive_path,
            leaf_map_path,
            mapping_path,
            tmp_path / "prepared",
            seed=1729,
            ratios=(0.7, 0.15, 0.15),
            source_revision="test-revision",
        )


def write_manifest(path: Path, rows: list[tuple[str, str, str, str, str]]) -> None:
    with path.open("w", encoding="utf-8", newline="") as destination:
        writer = csv.writer(destination)
        writer.writerow(["relative_path", "class_name", "crop_code", "split", "group_id"])
        writer.writerows(rows)
