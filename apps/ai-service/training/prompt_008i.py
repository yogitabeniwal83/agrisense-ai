"""Build and freeze the Prompt 008I multi-source development dataset.

This module is deliberately dataset-only. Frozen benchmark manifests are read
only for SHA-256 and dHash leakage references; benchmark images and predictions
are never opened.
"""

from __future__ import annotations

import argparse
import csv
import hashlib
import json
from collections import Counter, defaultdict
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
from typing import Any, Iterable

from PIL import Image, UnidentifiedImageError

from app.disease.image import image_quality
from training.field_validation import difference_hash


SUPPORTED_SUFFIXES = {".jpg", ".jpeg", ".png", ".webp"}
SUPPORTED_CLASSES = {
    "Tomato___healthy",
    "Tomato___Early_blight",
    "Tomato___Late_blight",
    "Potato___healthy",
    "Potato___Early_blight",
    "Potato___Late_blight",
}
TOMATO_LABELS = {
    "Healthy Leaf": "Tomato___healthy",
    "Early Blight Leaf": "Tomato___Early_blight",
    "Late Blight leaf": "Tomato___Late_blight",
}
POTATO_LABELS = {
    "Healthy": "Potato___healthy",
    "Late Blight": "Potato___Late_blight",
    "Fungal Late Blight": "Potato___Late_blight",
}
APPROVED_LICENSES = {"CC BY 4.0", "CC BY-SA 3.0", "CC0 1.0"}
EXPECTED_ARCHIVES = {
    "tomatoMetadata": "ccb74a5aad42bb5c81583d31a39db3c4c8f842f58707538db1c993544db08ef7",
    "tomatoReadme": "8d2c5d79df523fbed8d78355407cb747ac3f8b6ac628d493a6481a137f0b33c7",
    "tomatoArchive": "95e590a44dbd5b6526db337004e6f46adc4c05b98ab26ee343197b3a16733576",
    "potatoArchive": "6928a86923c15059a838003b1113ac7fbac8c0790e64190b0c37acb4bbd5f5eb",
    "potatoBangladeshArchive": "549c7f3343422fa2b77b6fb2c5009a52215aa00626b2646435ba19f4826f8192",
    "rejectedPakistanArchive": "2a2b36a8f972337f6d0e95e436835e55ffee5291fa07277157b40f0441f42f50",
}


class UnionFind:
    def __init__(self, size: int) -> None:
        self.parents = list(range(size))

    def find(self, value: int) -> int:
        while self.parents[value] != value:
            self.parents[value] = self.parents[self.parents[value]]
            value = self.parents[value]
        return value

    def union(self, left: int, right: int) -> None:
        left_root = self.find(left)
        right_root = self.find(right)
        if left_root != right_root:
            self.parents[right_root] = left_root


def sha256_file(path: Path) -> str:
    digest = hashlib.sha256()
    with path.open("rb") as source:
        for chunk in iter(lambda: source.read(1024 * 1024), b""):
            digest.update(chunk)
    return digest.hexdigest()


def write_json(path: Path, value: Any) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(value, indent=2) + "\n", encoding="utf-8")


def license_eligible(value: str) -> bool:
    return value in APPROVED_LICENSES


def normalize_label(source: str, label: str) -> str | None:
    mapping = TOMATO_LABELS if source == "tomato-leaf-fruit-bd-v1" else POTATO_LABELS
    return mapping.get(label)


def stable_sample_id(source: str, relative_path: str, checksum: str) -> str:
    identity = hashlib.sha256(relative_path.encode("utf-8")).hexdigest()[:8]
    return f"008i-{source}-{checksum[:12]}-{identity}"


def inspect_path(
    path: Path,
    datasets_root: Path,
    source: str,
    source_label: str,
    class_name: str | None,
) -> dict[str, Any]:
    relative_path = path.relative_to(datasets_root).as_posix()
    checksum = sha256_file(path)
    record: dict[str, Any] = {
        "sampleId": stable_sample_id(source, relative_path, checksum),
        "relativePath": relative_path,
        "sourceKey": source,
        "sourceLabel": source_label,
        "cropCode": "TOMATO" if source.startswith("tomato-") else "POTATO",
        "className": class_name,
        "sha256": checksum,
        "inclusionState": "PENDING" if class_name else "EXCLUDED",
        "exclusionReasons": [] if class_name else ["UNSUPPORTED_CLASS"],
    }
    try:
        with Image.open(path) as opened:
            opened.load()
            image = opened.convert("RGB")
            quality = image_quality(image)
            record.update(
                {
                    "differenceHash": f"{difference_hash(image):016x}",
                    "width": image.width,
                    "height": image.height,
                    "format": opened.format or path.suffix.lstrip(".").upper(),
                    "quality": quality,
                }
            )
        if class_name and not quality["acceptable"]:
            record["inclusionState"] = "EXCLUDED"
            record["exclusionReasons"].append("QUALITY_REJECTED")
    except (UnidentifiedImageError, OSError, ValueError):
        record.update(
            {
                "differenceHash": None,
                "width": None,
                "height": None,
                "format": None,
                "quality": {"acceptable": False, "reasons": ["image is unreadable"]},
                "inclusionState": "EXCLUDED",
                "exclusionReasons": ["CORRUPT_OR_UNREADABLE"],
            }
        )
    return record


def _image_files(root: Path) -> Iterable[Path]:
    return sorted(
        path
        for path in root.rglob("*")
        if path.is_file() and path.suffix.lower() in SUPPORTED_SUFFIXES
    )


def load_new_candidates(
    datasets_root: Path,
    tomato_root: Path,
    tomato_metadata: Path,
    potato_root: Path,
    potato_bangladesh_root: Path,
) -> list[dict[str, Any]]:
    with tomato_metadata.open("r", encoding="utf-8-sig", newline="") as source:
        metadata = list(csv.DictReader(source))
    metadata_keys = {
        (row["Class_Label"], row["File_Name"]): row for row in metadata
    }
    if len(metadata_keys) != len(metadata):
        raise ValueError("TOMATO_METADATA_IDENTITY_NOT_UNIQUE")

    planned: list[tuple[Path, str, str, str | None]] = []
    for path in _image_files(tomato_root):
        label = path.parent.name
        if (label, path.name) not in metadata_keys:
            raise ValueError(f"TOMATO_METADATA_MAPPING_MISSING:{label}/{path.name}")
        planned.append(
            (
                path,
                "tomato-leaf-fruit-bd-v1",
                label,
                normalize_label("tomato-leaf-fruit-bd-v1", label),
            )
        )
    for path in _image_files(potato_root):
        label = path.parent.name
        if label not in POTATO_LABELS:
            raise ValueError(f"POTATO_LABEL_MAPPING_MISSING:{label}")
        planned.append(
            (
                path,
                "potato-ethiopia-v2",
                label,
                normalize_label("potato-ethiopia-v2", label),
            )
        )
    for path in _image_files(potato_bangladesh_root):
        label = path.parent.name
        planned.append(
            (
                path,
                "potato-bangladesh-v1",
                label,
                normalize_label("potato-bangladesh-v1", label),
            )
        )

    def inspect(item: tuple[Path, str, str, str | None]) -> dict[str, Any]:
        return inspect_path(item[0], datasets_root, item[1], item[2], item[3])

    with ThreadPoolExecutor(max_workers=12) as executor:
        return list(executor.map(inspect, planned))


def benchmark_references(
    tomato_manifest: Path, potato_manifest: Path
) -> list[dict[str, str]]:
    references: list[dict[str, str]] = []
    for name, path, expected in (
        ("008F_TOMATO", tomato_manifest, 351),
        ("008D_POTATO", potato_manifest, 429),
    ):
        payload = json.loads(path.read_text(encoding="utf-8"))
        if name == "008F_TOMATO":
            samples = [
                sample
                for sample in payload["samples"]
                if sample.get("eligible") is True
            ]
        else:
            unique: dict[str, dict[str, Any]] = {}
            for sample in payload["samples"]:
                unique.setdefault(str(sample["sha256"]), sample)
            samples = list(unique.values())
        if len(samples) != expected:
            raise ValueError(f"FROZEN_BENCHMARK_MEMBERSHIP_CHANGED:{name}")
        for sample in samples:
            references.append(
                {
                    "benchmark": name,
                    "sampleId": str(sample["sampleId"]),
                    "sha256": str(sample["sha256"]),
                    "differenceHash": str(sample["differenceHash"]),
                }
            )
    return references


def add_reason(sample: dict[str, Any], reason: str) -> None:
    if reason not in sample["exclusionReasons"]:
        sample["exclusionReasons"].append(reason)
    sample["inclusionState"] = "EXCLUDED"


def leakage_and_duplicate_audit(
    candidates: list[dict[str, Any]],
    existing: list[dict[str, Any]],
    benchmarks: list[dict[str, str]],
    near_distance: int,
) -> tuple[dict[str, Any], UnionFind]:
    supported = [item for item in candidates if item["className"] in SUPPORTED_CLASSES]
    union = UnionFind(len(supported))
    candidate_indexes = {item["sampleId"]: index for index, item in enumerate(supported)}
    existing_exact: dict[str, list[dict[str, Any]]] = defaultdict(list)
    benchmark_exact: dict[str, list[dict[str, str]]] = defaultdict(list)
    for item in existing:
        existing_exact[str(item["sha256"])].append(item)
    for item in benchmarks:
        benchmark_exact[item["sha256"]].append(item)

    audit: dict[str, Any] = {
        "nearDuplicateHammingDistance": near_distance,
        "benchmarkImagesOpened": False,
        "benchmarkInferencePerformed": False,
        "benchmarkExactOverlaps": [],
        "benchmarkNearOverlaps": [],
        "existingDevelopmentExactOverlaps": [],
        "existingDevelopmentNearOverlaps": [],
        "sameSourceExactDuplicates": [],
        "crossSourceExactDuplicates": [],
        "newCandidateNearPairs": [],
        "crossClassConflicts": [],
    }

    by_hash: dict[str, list[dict[str, Any]]] = defaultdict(list)
    for item in supported:
        by_hash[item["sha256"]].append(item)
        for reference in existing_exact.get(item["sha256"], []):
            add_reason(item, "EXISTING_DEVELOPMENT_EXACT_OVERLAP")
            audit["existingDevelopmentExactOverlaps"].append(
                {"candidate": item["sampleId"], "existing": reference["sampleId"]}
            )
        for reference in benchmark_exact.get(item["sha256"], []):
            add_reason(item, "BENCHMARK_EXACT_OVERLAP")
            audit["benchmarkExactOverlaps"].append(
                {
                    "candidate": item["sampleId"],
                    "benchmark": reference["benchmark"],
                    "reference": reference["sampleId"],
                }
            )

    for checksum, items in sorted(by_hash.items()):
        if len(items) < 2:
            continue
        classes = {str(item["className"]) for item in items}
        sources = {str(item["sourceKey"]) for item in items}
        if len(classes) > 1:
            for item in items:
                add_reason(item, "CROSS_CLASS_EXACT_CONFLICT")
            audit["crossClassConflicts"].append(
                {
                    "kind": "EXACT",
                    "sha256": checksum,
                    "samples": [item["sampleId"] for item in items],
                    "classes": sorted(classes),
                }
            )
            continue
        kept = sorted(items, key=lambda item: item["relativePath"])[0]
        for item in items:
            union.union(
                candidate_indexes[kept["sampleId"]],
                candidate_indexes[item["sampleId"]],
            )
            if item is kept:
                continue
            reason = (
                "SAME_SOURCE_EXACT_DUPLICATE"
                if len(sources) == 1
                else "CROSS_SOURCE_EXACT_DUPLICATE"
            )
            add_reason(item, reason)
            key = (
                "sameSourceExactDuplicates"
                if len(sources) == 1
                else "crossSourceExactDuplicates"
            )
            audit[key].append(
                {
                    "kept": kept["sampleId"],
                    "excluded": item["sampleId"],
                    "sha256": checksum,
                }
            )

    usable = [item for item in supported if item.get("differenceHash")]
    existing_hashes = [
        (item, int(str(item["differenceHash"]), 16)) for item in existing
    ]
    benchmark_hashes = [
        (item, int(item["differenceHash"], 16)) for item in benchmarks
    ]
    for item in usable:
        value = int(str(item["differenceHash"]), 16)
        if "BENCHMARK_EXACT_OVERLAP" not in item["exclusionReasons"]:
            for reference, reference_hash in benchmark_hashes:
                distance = (value ^ reference_hash).bit_count()
                if distance <= near_distance:
                    add_reason(item, "BENCHMARK_NEAR_OVERLAP")
                    audit["benchmarkNearOverlaps"].append(
                        {
                            "candidate": item["sampleId"],
                            "benchmark": reference["benchmark"],
                            "reference": reference["sampleId"],
                            "distance": distance,
                        }
                    )
        if "EXISTING_DEVELOPMENT_EXACT_OVERLAP" not in item["exclusionReasons"]:
            for reference, reference_hash in existing_hashes:
                distance = (value ^ reference_hash).bit_count()
                if distance <= near_distance:
                    add_reason(item, "EXISTING_DEVELOPMENT_NEAR_OVERLAP")
                    audit["existingDevelopmentNearOverlaps"].append(
                        {
                            "candidate": item["sampleId"],
                            "existing": reference["sampleId"],
                            "distance": distance,
                        }
                    )

    for left in range(len(supported)):
        left_item = supported[left]
        if not left_item.get("differenceHash"):
            continue
        left_hash = int(str(left_item["differenceHash"]), 16)
        for right in range(left + 1, len(supported)):
            right_item = supported[right]
            if (
                not right_item.get("differenceHash")
                or left_item["sha256"] == right_item["sha256"]
            ):
                continue
            distance = (
                left_hash ^ int(str(right_item["differenceHash"]), 16)
            ).bit_count()
            if distance > near_distance:
                continue
            pair = {
                "left": left_item["sampleId"],
                "right": right_item["sampleId"],
                "distance": distance,
            }
            audit["newCandidateNearPairs"].append(pair)
            if left_item["className"] != right_item["className"]:
                add_reason(left_item, "CROSS_CLASS_NEAR_CONFLICT")
                add_reason(right_item, "CROSS_CLASS_NEAR_CONFLICT")
                audit["crossClassConflicts"].append(
                    {
                        "kind": "NEAR",
                        **pair,
                        "classes": sorted(
                            {left_item["className"], right_item["className"]}
                        ),
                    }
                )
            else:
                union.union(left, right)

    for item in supported:
        if item["inclusionState"] == "PENDING":
            item["inclusionState"] = "INCLUDED"
    return audit, union


def source_key_for_existing(sample: dict[str, Any]) -> str:
    relative = str(sample["relativePath"])
    if relative.startswith("plantvillage-hf-9e975998/"):
        return "plantvillage"
    if "irish-potato-zenodo" in relative:
        return "potato-project-agml"
    if "tomato-bangladesh-mendeley-v2" in relative:
        return "tomato-bd-jttrv2w27r"
    raise ValueError(f"UNREVIEWED_EXISTING_SOURCE:{relative}")


def deterministic_grouped_split(
    samples: list[dict[str, Any]], seed: int
) -> dict[str, Any]:
    groups: dict[str, list[dict[str, Any]]] = defaultdict(list)
    for sample in samples:
        if sample["inclusionState"] == "INCLUDED":
            groups[str(sample["duplicateGroup"])].append(sample)
    strata: dict[
        tuple[str, str, str], list[tuple[str, list[dict[str, Any]]]]
    ] = defaultdict(list)
    for group_id, members in groups.items():
        identities = {
            (item["cropCode"], item["className"], item["sourceKey"])
            for item in members
        }
        if len(identities) != 1:
            raise ValueError(f"GROUP_CROSSES_STRATA:{group_id}")
        strata[next(iter(identities))].append((group_id, members))

    report: list[dict[str, Any]] = []
    for stratum, values in sorted(strata.items()):
        values.sort(
            key=lambda item: hashlib.sha256(
                f"{seed}:{item[0]}".encode()
            ).hexdigest()
        )
        total = sum(len(members) for _group, members in values)
        target = max(1, round(total * 0.2)) if total > 1 else 0
        validation = 0
        for _group, members in values:
            split = "validation" if validation < target else "train"
            if split == "validation":
                validation += len(members)
            for sample in members:
                sample["split"] = split
        report.append(
            {
                "cropCode": stratum[0],
                "className": stratum[1],
                "sourceKey": stratum[2],
                "total": total,
                "train": total - validation,
                "validation": validation,
            }
        )
    return {
        "seed": seed,
        "algorithm": (
            "SHA-256 ordered grouped 80/20 allocation within "
            "Crop x Class x Source"
        ),
        "groupingRules": [
            "existing frozen duplicateGroup",
            "new exact/near dHash groups",
            "no duplicate group may cross splits",
        ],
        "strata": report,
    }


def _counter_rows(
    counter: Counter[tuple[str, ...]], names: list[str]
) -> list[dict[str, Any]]:
    return [
        {**dict(zip(names, key, strict=True)), "count": value}
        for key, value in sorted(counter.items())
    ]


def build_reports(
    samples: list[dict[str, Any]], catalog: dict[str, Any]
) -> tuple[dict[str, Any], dict[str, Any]]:
    included = [
        item for item in samples if item["inclusionState"] == "INCLUDED"
    ]
    counts = Counter(
        (
            item["cropCode"],
            item["className"],
            item["sourceKey"],
            item["split"],
        )
        for item in included
    )
    source_counts = Counter(item["sourceKey"] for item in included)
    crop_counts = Counter(item["cropCode"] for item in included)
    class_counts = Counter(
        (item["cropCode"], item["className"]) for item in included
    )
    environment_counts = Counter(
        catalog["sources"][item["sourceKey"]]["dataType"] for item in included
    )
    total = len(included)
    balance = {
        "eligibleTotal": total,
        "countsByCropClassSourceSplit": _counter_rows(
            counts, ["cropCode", "className", "sourceKey", "split"]
        ),
        "cropCounts": dict(sorted(crop_counts.items())),
        "classCounts": [
            {"cropCode": key[0], "className": key[1], "count": value}
            for key, value in sorted(class_counts.items())
        ],
        "dataTypeCounts": dict(sorted(environment_counts.items())),
        "sourceContribution": [
            {
                "sourceKey": source,
                "count": count,
                "percentage": round(count * 100 / total, 4),
            }
            for source, count in source_counts.most_common()
        ],
        "dominanceFlags": [
            {
                "sourceKey": source,
                "percentage": round(count * 100 / total, 4),
                "reason": "SOURCE_EXCEEDS_40_PERCENT",
            }
            for source, count in source_counts.items()
            if count / total > 0.4
        ],
        "futureSamplingRecommendations": [
            "crop-balanced sampling",
            "source-balanced sampling",
            "class-aware sampling",
        ],
    }
    diversity = {
        "method": (
            "transparent documented/partial/unknown matrix; "
            "no numeric diversity score"
        ),
        "sources": [
            {
                "sourceKey": key,
                "crop": source["crop"],
                "countryRegion": source["countryRegion"],
                "realField": source["realField"],
                "camera": source["camera"],
                "cultivar": source["cultivar"],
                "growthStage": source["growthStage"],
                "lighting": source["lighting"],
                "background": source["background"],
                "severity": source["severity"],
                "classes": source["classes"],
            }
            for key, source in catalog["sources"].items()
            if key in source_counts
        ],
    }
    return balance, diversity


def verify_archive(path: Path, expected: str, name: str) -> dict[str, Any]:
    actual = sha256_file(path)
    if actual != expected:
        raise ValueError(f"SOURCE_ARCHIVE_CHECKSUM_MISMATCH:{name}")
    return {
        "artifact": name,
        "expectedSha256": expected,
        "currentSha256": actual,
        "status": "MATCH",
    }


def prepare(args: argparse.Namespace) -> dict[str, Any]:
    if sha256_file(args.existing_manifest) != args.expected_existing_sha:
        raise ValueError("FROZEN_008H_DEVELOPMENT_MANIFEST_CHANGED")
    if sha256_file(args.tomato_benchmark) != args.expected_tomato_benchmark_sha:
        raise ValueError("FROZEN_008F_BENCHMARK_MANIFEST_CHANGED")
    if (
        sha256_file(args.potato_review_manifest)
        != args.expected_potato_review_sha
    ):
        raise ValueError("FROZEN_008D_BENCHMARK_MANIFEST_CHANGED")

    catalog = json.loads(args.source_catalog.read_text(encoding="utf-8"))
    for key, source in catalog["sources"].items():
        if source["eligible"] and not license_eligible(source["license"]):
            raise ValueError(f"UNAPPROVED_LICENSE:{key}")

    source_artifacts = [
        verify_archive(
            args.tomato_metadata,
            EXPECTED_ARCHIVES["tomatoMetadata"],
            "tomatoMetadata",
        ),
        verify_archive(
            args.tomato_readme,
            EXPECTED_ARCHIVES["tomatoReadme"],
            "tomatoReadme",
        ),
        verify_archive(
            args.tomato_archive,
            EXPECTED_ARCHIVES["tomatoArchive"],
            "tomatoArchive",
        ),
        verify_archive(
            args.potato_archive,
            EXPECTED_ARCHIVES["potatoArchive"],
            "potatoArchive",
        ),
        verify_archive(
            args.potato_bangladesh_archive,
            EXPECTED_ARCHIVES["potatoBangladeshArchive"],
            "potatoBangladeshArchive",
        ),
        verify_archive(
            args.rejected_pakistan_archive,
            EXPECTED_ARCHIVES["rejectedPakistanArchive"],
            "rejectedPakistanArchive",
        ),
    ]

    existing_payload = json.loads(
        args.existing_manifest.read_text(encoding="utf-8")
    )
    existing = existing_payload["samples"]
    if len(existing) != 7469:
        raise ValueError("FROZEN_008H_DEVELOPMENT_MEMBERSHIP_CHANGED")
    benchmarks = benchmark_references(
        args.tomato_benchmark, args.potato_benchmark
    )
    candidates = load_new_candidates(
        args.datasets_root.resolve(),
        args.tomato_root.resolve(),
        args.tomato_metadata.resolve(),
        args.potato_root.resolve(),
        args.potato_bangladesh_root.resolve(),
    )
    leakage, union = leakage_and_duplicate_audit(
        candidates, existing, benchmarks, args.near_distance
    )

    supported_new = [
        item for item in candidates if item["className"] in SUPPORTED_CLASSES
    ]
    candidate_index = {
        item["sampleId"]: index for index, item in enumerate(supported_new)
    }
    for item in supported_new:
        root = union.find(candidate_index[item["sampleId"]])
        item["duplicateGroup"] = f"008i:{root}"
    for item in candidates:
        if "duplicateGroup" not in item:
            item["duplicateGroup"] = f"excluded:{item['sampleId']}"

    combined: list[dict[str, Any]] = []
    for item in existing:
        retained = dict(item)
        original_split = retained.pop("split")
        retained.update(
            {
                "sourceKey": source_key_for_existing(retained),
                "inclusionState": "INCLUDED",
                "exclusionReasons": [],
                "originalPrompt008HSplit": original_split,
            }
        )
        combined.append(retained)
    combined.extend(candidates)
    split_report = deterministic_grouped_split(combined, args.seed)
    for item in combined:
        if item["inclusionState"] == "EXCLUDED":
            item["split"] = None

    balance, diversity = build_reports(combined, catalog)
    exclusions = {
        "sourceLevelExclusions": catalog["rejectedSources"],
        "sampleExclusions": [
            {
                "sampleId": item["sampleId"],
                "relativePath": item["relativePath"],
                "sourceKey": item["sourceKey"],
                "sourceLabel": item.get("sourceLabel"),
                "reasons": item["exclusionReasons"],
            }
            for item in candidates
            if item["inclusionState"] == "EXCLUDED"
        ],
    }
    manifest = {
        "schemaVersion": 1,
        "purpose": (
            "Prompt 008I multi-source development only; "
            "no model training or benchmark inference"
        ),
        "seed": args.seed,
        "nearDuplicateHammingDistance": args.near_distance,
        "sourcePrompt008HManifestSha256": args.expected_existing_sha,
        "benchmarkInferenceUsed": False,
        "benchmarkImagesOpened": False,
        "samples": sorted(
            combined,
            key=lambda item: (
                item["inclusionState"],
                item["sourceKey"],
                item["relativePath"],
            ),
        ),
    }

    args.output.mkdir(parents=True, exist_ok=True)
    artifact_values = {
        "development-manifest.json": manifest,
        "provenance.json": {
            "sourceArtifacts": source_artifacts,
            "sources": catalog["sources"],
            "searchCandidates": catalog["searchCandidates"],
        },
        "source-inventory.json": {
            "sources": catalog["sources"],
            "existingPrompt008HCount": len(existing),
            "newCandidateCount": len(candidates),
        },
        "label-mapping.json": {
            "allowedFinalClasses": sorted(SUPPORTED_CLASSES),
            "tomato": TOMATO_LABELS,
            "potato": POTATO_LABELS,
            "policy": "unmapped and ambiguous labels are excluded",
        },
        "exclusions.json": exclusions,
        "leakage-report.json": leakage,
        "balance-report.json": balance,
        "domain-diversity.json": diversity,
        "split-report.json": split_report,
    }
    hashes: list[dict[str, str]] = []
    for name, value in artifact_values.items():
        path = args.output / name
        write_json(path, value)
        digest = sha256_file(path)
        hashes.append(
            {
                "artifact": name,
                "expectedSha256": digest,
                "currentSha256": digest,
                "status": "MATCH",
            }
        )
    write_json(
        args.output / "checksums.json",
        {"schemaVersion": 1, "artifacts": hashes},
    )

    return {
        "manifestSha256": next(
            item["expectedSha256"]
            for item in hashes
            if item["artifact"] == "development-manifest.json"
        ),
        "artifactHashes": hashes,
        "sourceArtifacts": source_artifacts,
        "downloadedCandidateImages": len(candidates),
        "readableCandidateImages": sum(
            item.get("differenceHash") is not None for item in candidates
        ),
        "corruptCandidateImages": sum(
            "CORRUPT_OR_UNREADABLE" in item["exclusionReasons"]
            for item in candidates
        ),
        "unsupportedCandidateImages": sum(
            "UNSUPPORTED_CLASS" in item["exclusionReasons"]
            for item in candidates
        ),
        "eligibleTotal": balance["eligibleTotal"],
        "eligibleNew": sum(
            item["inclusionState"] == "INCLUDED" for item in candidates
        ),
        "train": sum(item.get("split") == "train" for item in combined),
        "validation": sum(
            item.get("split") == "validation" for item in combined
        ),
        "exclusions": len(exclusions["sampleExclusions"]),
        "benchmarkExactOverlaps": len(leakage["benchmarkExactOverlaps"]),
        "benchmarkNearOverlaps": len(leakage["benchmarkNearOverlaps"]),
        "benchmarkImagesOpened": False,
        "benchmarkInferencePerformed": False,
    }


def verify_frozen(output: Path) -> dict[str, Any]:
    checksums = json.loads(
        (output / "checksums.json").read_text(encoding="utf-8")
    )
    verified: list[dict[str, str]] = []
    for item in checksums["artifacts"]:
        actual = sha256_file(output / item["artifact"])
        verified.append(
            {
                "artifact": item["artifact"],
                "expectedSha256": item["expectedSha256"],
                "currentSha256": actual,
                "status": (
                    "MATCH"
                    if actual == item["expectedSha256"]
                    else "MISMATCH"
                ),
            }
        )
    if any(item["status"] != "MATCH" for item in verified):
        raise ValueError("PROMPT_008I_REPRODUCIBILITY_INTEGRITY_FAILED")
    return {"artifacts": verified}


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    subparsers = parser.add_subparsers(dest="command", required=True)
    prepare_parser = subparsers.add_parser("prepare")
    prepare_parser.add_argument("--datasets-root", type=Path, required=True)
    prepare_parser.add_argument("--existing-manifest", type=Path, required=True)
    prepare_parser.add_argument("--tomato-benchmark", type=Path, required=True)
    prepare_parser.add_argument("--potato-benchmark", type=Path, required=True)
    prepare_parser.add_argument(
        "--potato-review-manifest", type=Path, required=True
    )
    prepare_parser.add_argument("--tomato-root", type=Path, required=True)
    prepare_parser.add_argument("--tomato-metadata", type=Path, required=True)
    prepare_parser.add_argument("--tomato-readme", type=Path, required=True)
    prepare_parser.add_argument("--tomato-archive", type=Path, required=True)
    prepare_parser.add_argument("--potato-root", type=Path, required=True)
    prepare_parser.add_argument("--potato-archive", type=Path, required=True)
    prepare_parser.add_argument(
        "--potato-bangladesh-root", type=Path, required=True
    )
    prepare_parser.add_argument(
        "--potato-bangladesh-archive", type=Path, required=True
    )
    prepare_parser.add_argument(
        "--rejected-pakistan-archive", type=Path, required=True
    )
    prepare_parser.add_argument("--source-catalog", type=Path, required=True)
    prepare_parser.add_argument("--output", type=Path, required=True)
    prepare_parser.add_argument("--expected-existing-sha", required=True)
    prepare_parser.add_argument(
        "--expected-tomato-benchmark-sha", required=True
    )
    prepare_parser.add_argument("--expected-potato-review-sha", required=True)
    prepare_parser.add_argument("--seed", type=int, default=20261102)
    prepare_parser.add_argument("--near-distance", type=int, default=4)
    verify_parser = subparsers.add_parser("verify")
    verify_parser.add_argument("--output", type=Path, required=True)
    args = parser.parse_args()
    result = (
        prepare(args)
        if args.command == "prepare"
        else verify_frozen(args.output)
    )
    print(json.dumps(result, indent=2))


if __name__ == "__main__":
    main()
