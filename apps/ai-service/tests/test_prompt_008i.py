import json
from pathlib import Path

from training.prompt_008i import (
    build_reports,
    deterministic_grouped_split,
    inspect_path,
    leakage_and_duplicate_audit,
    license_eligible,
    normalize_label,
    stable_sample_id,
    verify_frozen,
)


def candidate(
    sample_id: str,
    checksum: str,
    dhash: str,
    class_name: str = "Tomato___healthy",
    source: str = "tomato-leaf-fruit-bd-v1",
) -> dict[str, object]:
    return {
        "sampleId": sample_id,
        "relativePath": f"field-development/{source}/{sample_id}.jpg",
        "sourceKey": source,
        "sourceLabel": "Healthy Leaf",
        "cropCode": "TOMATO" if class_name.startswith("Tomato") else "POTATO",
        "className": class_name,
        "sha256": checksum,
        "differenceHash": dhash,
        "inclusionState": "PENDING",
        "exclusionReasons": [],
    }


def test_provenance_license_gate_accepts_only_declared_compatible_licenses() -> None:
    assert license_eligible("CC BY 4.0") is True
    assert license_eligible("CC BY-SA 3.0") is True
    assert license_eligible("LICENSE_UNVERIFIED") is False
    assert license_eligible("") is False


def test_label_normalization_is_explicit_and_unsupported_classes_are_excluded() -> None:
    assert normalize_label("tomato-leaf-fruit-bd-v1", "Healthy Leaf") == "Tomato___healthy"
    assert (
        normalize_label("tomato-leaf-fruit-bd-v1", "Early Blight Leaf")
        == "Tomato___Early_blight"
    )
    assert normalize_label("tomato-leaf-fruit-bd-v1", "Leaf Curl Virus") is None
    assert normalize_label("potato-ethiopia-v2", "Late Blight") == "Potato___Late_blight"
    assert normalize_label("potato-bangladesh-v1", "Fungal Late Blight") == "Potato___Late_blight"
    assert normalize_label("potato-ethiopia-v2", "Blackleg") is None


def test_corrupt_file_is_recorded_and_excluded(tmp_path: Path) -> None:
    path = tmp_path / "broken.jpg"
    path.write_bytes(b"not an image")
    result = inspect_path(path, tmp_path, "potato-ethiopia-v2", "Healthy", "Potato___healthy")
    assert result["inclusionState"] == "EXCLUDED"
    assert result["exclusionReasons"] == ["CORRUPT_OR_UNREADABLE"]


def test_exact_duplicate_and_benchmark_overlap_are_rejected() -> None:
    left = candidate("left", "same", "0000000000000000")
    duplicate = candidate("duplicate", "same", "0000000000000000")
    benchmark = [
        {
            "benchmark": "008F_TOMATO",
            "sampleId": "exam",
            "sha256": "same",
            "differenceHash": "0000000000000000",
        }
    ]
    audit, _union = leakage_and_duplicate_audit([left, duplicate], [], benchmark, 4)
    assert "BENCHMARK_EXACT_OVERLAP" in left["exclusionReasons"]
    assert "BENCHMARK_EXACT_OVERLAP" in duplicate["exclusionReasons"]
    assert len(audit["benchmarkExactOverlaps"]) == 2


def test_benchmark_near_overlap_is_rejected_before_split() -> None:
    item = candidate("near", "candidate", "0000000000000001")
    benchmark = [
        {
            "benchmark": "008F_TOMATO",
            "sampleId": "exam",
            "sha256": "other",
            "differenceHash": "0000000000000000",
        }
    ]
    audit, _union = leakage_and_duplicate_audit([item], [], benchmark, 4)
    assert item["inclusionState"] == "EXCLUDED"
    assert "BENCHMARK_NEAR_OVERLAP" in item["exclusionReasons"]
    assert audit["benchmarkNearOverlaps"][0]["distance"] == 1


def test_existing_development_overlap_is_rejected() -> None:
    item = candidate("new", "new-sha", "0000000000000001")
    existing = [{"sampleId": "old", "sha256": "old-sha", "differenceHash": "0000000000000000"}]
    audit, _union = leakage_and_duplicate_audit([item], existing, [], 4)
    assert "EXISTING_DEVELOPMENT_NEAR_OVERLAP" in item["exclusionReasons"]
    assert len(audit["existingDevelopmentNearOverlaps"]) == 1


def test_cross_class_near_conflict_excludes_both_labels() -> None:
    healthy = candidate("healthy", "a", "0000000000000000")
    late = candidate("late", "b", "0000000000000001", "Tomato___Late_blight")
    audit, _union = leakage_and_duplicate_audit([healthy, late], [], [], 4)
    assert healthy["inclusionState"] == "EXCLUDED"
    assert late["inclusionState"] == "EXCLUDED"
    assert audit["crossClassConflicts"][0]["kind"] == "NEAR"


def test_source_identity_is_part_of_stable_sample_id() -> None:
    first = stable_sample_id("source-a", "same/path.jpg", "a" * 64)
    second = stable_sample_id("source-b", "same/path.jpg", "a" * 64)
    assert first != second


def test_grouped_split_is_deterministic_and_never_splits_a_group() -> None:
    samples = []
    for index in range(10):
        for copy in range(2):
            item = candidate(f"{index}-{copy}", f"{index}-{copy}", f"{index:016x}")
            item["inclusionState"] = "INCLUDED"
            item["duplicateGroup"] = f"group-{index}"
            samples.append(item)
    deterministic_grouped_split(samples, 20261102)
    first = {item["sampleId"]: item["split"] for item in samples}
    deterministic_grouped_split(samples, 20261102)
    assert first == {item["sampleId"]: item["split"] for item in samples}
    for index in range(10):
        group_splits = {
            item["split"]
            for item in samples
            if item["duplicateGroup"] == f"group-{index}"
        }
        assert len(group_splits) == 1


def test_source_count_report_preserves_source_and_data_type() -> None:
    samples = []
    for source in ("field-a", "field-b"):
        item = candidate(source, source, "0" * 16, source=source)
        item.update({"inclusionState": "INCLUDED", "split": "train", "duplicateGroup": source})
        samples.append(item)
    documented = {
        "crop": ["TOMATO"],
        "countryRegion": "UNKNOWN",
        "realField": "UNKNOWN",
        "camera": "UNKNOWN",
        "cultivar": "UNKNOWN",
        "growthStage": "UNKNOWN",
        "lighting": "UNKNOWN",
        "background": "UNKNOWN",
        "severity": "UNKNOWN",
        "classes": ["Healthy"],
    }
    catalog = {
        "sources": {
            "field-a": {**documented, "dataType": "REAL_FIELD"},
            "field-b": {**documented, "dataType": "CONTROLLED_LAB"},
        }
    }
    balance, _diversity = build_reports(samples, catalog)
    assert balance["eligibleTotal"] == 2
    assert balance["dataTypeCounts"] == {"CONTROLLED_LAB": 1, "REAL_FIELD": 1}


def test_checksum_verification_detects_stability_and_tampering(tmp_path: Path) -> None:
    artifact = tmp_path / "manifest.json"
    artifact.write_text('{"stable":true}\n', encoding="utf-8")
    import hashlib

    digest = hashlib.sha256(artifact.read_bytes()).hexdigest()
    (tmp_path / "checksums.json").write_text(
        json.dumps({"artifacts": [{"artifact": "manifest.json", "expectedSha256": digest}]}) + "\n",
        encoding="utf-8",
    )
    assert verify_frozen(tmp_path)["artifacts"][0]["status"] == "MATCH"
    artifact.write_text('{"stable":false}\n', encoding="utf-8")
    try:
        verify_frozen(tmp_path)
    except ValueError as error:
        assert "REPRODUCIBILITY" in str(error)
    else:
        raise AssertionError("Checksum mismatch must fail the freeze gate")
