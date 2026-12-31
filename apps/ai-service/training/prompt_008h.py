"""Freeze Prompt 008H development evidence without opening benchmark images."""

from __future__ import annotations

import argparse
import csv
import hashlib
import json
from collections import Counter, defaultdict
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
from typing import Any

from training.field_development import ImageRecord, inspect_image


SOURCE_METADATA = {
    "plantvillage": {
        "dataset": "PlantVillage color images",
        "version": "9e97599868962bd0079b8db4b7f1efa9185fa1e7",
        "license": "CC BY-SA 3.0",
    },
    "potato-field": {
        "dataset": "Irish potato imagery dataset for early and late blight",
        "version": "Project-AgML revision 2c55724837f1be24aafb67acb50c35e2ecc8210b",
        "license": "CC BY 4.0",
    },
    "tomato-field": {
        "dataset": "Tomato Leaf Disease Classification Dataset",
        "version": "Mendeley jttrv2w27r V2",
        "license": "CC BY 4.0",
    },
}


def sha256_file(path: Path) -> str:
    digest = hashlib.sha256()
    with path.open("rb") as source:
        for chunk in iter(lambda: source.read(1024 * 1024), b""):
            digest.update(chunk)
    return digest.hexdigest()


def source_for(relative_path: str) -> str:
    if relative_path.startswith("plantvillage-hf-9e975998/"):
        return "plantvillage"
    if relative_path.startswith(
        "field-development/irish-potato-zenodo-8286529-project-agml-2c557248/"
    ):
        return "potato-field"
    if relative_path.startswith(
        "field-development/tomato-bangladesh-mendeley-v2/"
    ):
        return "tomato-field"
    raise ValueError(f"Unreviewed Prompt 008H source: {relative_path}")


def load_expected_hashes(
    tomato_manifest: Path, potato_acquisition: Path
) -> dict[str, str]:
    expected: dict[str, str] = {}
    tomato = json.loads(tomato_manifest.read_text(encoding="utf-8"))
    for item in tomato["samples"]:
        expected[str(item["relativePath"])] = str(item["sha256"])
    potato = json.loads(potato_acquisition.read_text(encoding="utf-8"))
    base = "field-development/irish-potato-zenodo-8286529-project-agml-2c557248/"
    for item in potato["samples"]:
        expected[base + str(item["relativePath"])] = str(item["sha256"])
    return expected


def benchmark_records(
    tomato_manifest: Path,
    potato_manifest: Path,
    potato_results: Path,
) -> list[tuple[str, str, int]]:
    references: list[tuple[str, str, int]] = []
    tomato = json.loads(tomato_manifest.read_text(encoding="utf-8"))
    for item in tomato["samples"]:
        if item.get("eligible") is True:
            references.append(
                ("008F", str(item["sha256"]), int(str(item["differenceHash"]), 16))
            )
    eligible_potato = {
        str(item["sampleId"])
        for item in json.loads(potato_results.read_text(encoding="utf-8"))
    }
    potato = json.loads(potato_manifest.read_text(encoding="utf-8"))
    for item in potato["samples"]:
        if str(item["sampleId"]) in eligible_potato:
            references.append(
                ("008D", str(item["sha256"]), int(str(item["differenceHash"]), 16))
            )
    if Counter(source for source, _sha, _dhash in references) != {
        "008F": 351,
        "008D": 429,
    }:
        raise ValueError("Frozen benchmark manifest membership changed")
    return references


def inspect_development(
    rows: list[dict[str, str]], datasets_root: Path
) -> list[ImageRecord]:
    def inspect(row: dict[str, str]) -> ImageRecord:
        relative_path = row["relative_path"]
        return inspect_image(
            datasets_root / relative_path,
            relative_path,
            row["class_name"],
            source_for(relative_path),
        )

    with ThreadPoolExecutor(max_workers=12) as executor:
        return list(executor.map(inspect, rows))


def prepare(args: argparse.Namespace) -> dict[str, Any]:
    if sha256_file(args.source_development_manifest) != args.expected_source_manifest_sha:
        raise ValueError("FROZEN_008G_DEVELOPMENT_MANIFEST_CHANGED")
    if sha256_file(args.tomato_benchmark_manifest) != args.expected_tomato_benchmark_sha:
        raise ValueError("FROZEN_008F_BENCHMARK_MANIFEST_CHANGED")
    if sha256_file(args.potato_review_manifest) != args.expected_potato_benchmark_sha:
        raise ValueError("FROZEN_008D_BENCHMARK_MANIFEST_CHANGED")

    with args.samples.open("r", encoding="utf-8", newline="") as source:
        rows = list(csv.DictReader(source))
    if len(rows) != 7469:
        raise ValueError("Prompt 008G development membership changed")
    records = inspect_development(rows, args.datasets_root.resolve())
    expected_hashes = load_expected_hashes(
        args.tomato_development_manifest, args.potato_acquisition_manifest
    )
    for record in records:
        expected = expected_hashes.get(record.relative_path)
        if expected is not None and expected != record.sha256:
            raise ValueError(f"DEVELOPMENT_SOURCE_CHECKSUM_CHANGED:{record.relative_path}")

    references = benchmark_records(
        args.tomato_benchmark_manifest,
        args.potato_benchmark_manifest,
        args.potato_benchmark_results,
    )
    exact_reference = defaultdict(list)
    for benchmark, checksum, dhash in references:
        exact_reference[checksum].append((benchmark, dhash))
    exact_overlaps: list[dict[str, object]] = []
    near_overlaps: list[dict[str, object]] = []
    for record in records:
        for benchmark, _dhash in exact_reference.get(record.sha256, []):
            exact_overlaps.append(
                {"development": record.relative_path, "benchmark": benchmark}
            )
        if record.sha256 in exact_reference:
            continue
        for benchmark, _checksum, dhash in references:
            distance = (record.dhash ^ dhash).bit_count()
            if distance <= args.near_distance:
                near_overlaps.append(
                    {
                        "development": record.relative_path,
                        "benchmark": benchmark,
                        "distance": distance,
                    }
                )
    if exact_overlaps or near_overlaps:
        raise ValueError("PROMPT_008H_BENCHMARK_CONTAMINATION_DETECTED")

    hash_classes: dict[str, set[str]] = defaultdict(set)
    for record in records:
        hash_classes[record.sha256].add(record.class_name)
    cross_class_exact = [
        {"sha256": checksum, "classes": sorted(classes)}
        for checksum, classes in hash_classes.items()
        if len(classes) > 1
    ]
    if cross_class_exact:
        raise ValueError("PROMPT_008H_CROSS_CLASS_EXACT_CONFLICT")

    group_splits: dict[str, set[str]] = defaultdict(set)
    for row in rows:
        group_splits[row["group_id"]].add(row["split"])
    leaking_groups = sorted(
        group for group, splits in group_splits.items() if len(splits) > 1
    )
    if leaking_groups:
        raise ValueError("PROMPT_008H_GROUP_SPLIT_LEAKAGE")

    samples: list[dict[str, object]] = []
    for row, record in zip(rows, records):
        source_key = source_for(record.relative_path)
        samples.append(
            {
                "sampleId": (
                    f"008h-{record.sha256[:12]}-"
                    f"{hashlib.sha256(record.relative_path.encode()).hexdigest()[:8]}"
                ),
                "relativePath": record.relative_path,
                "sourceDataset": SOURCE_METADATA[source_key]["dataset"],
                "sourceVersion": SOURCE_METADATA[source_key]["version"],
                "license": SOURCE_METADATA[source_key]["license"],
                "cropCode": row["crop_code"],
                "className": row["class_name"],
                "sourceImageIdentity": record.relative_path,
                "sha256": record.sha256,
                "differenceHash": f"{record.dhash:016x}",
                "duplicateGroup": row["group_id"],
                "split": row["split"],
                "width": record.width,
                "height": record.height,
                "format": record.image_format,
            }
        )
    manifest = {
        "schemaVersion": 1,
        "purpose": "Prompt 008H multi-crop development only",
        "sourceMembership": "Prompt 008G samples.csv unchanged",
        "sourceManifestSha256": args.expected_source_manifest_sha,
        "nearDuplicateDistance": args.near_distance,
        "benchmarkInferenceUsed": False,
        "samples": samples,
    }
    args.output.mkdir(parents=True, exist_ok=True)
    manifest_path = args.output / "development-manifest.json"
    manifest_path.write_text(json.dumps(manifest, indent=2) + "\n", encoding="utf-8")
    manifest_sha = sha256_file(manifest_path)
    (args.output / "development-manifest.json.sha256").write_text(
        f"{manifest_sha}  {manifest_path.name}\n", encoding="utf-8"
    )
    with (args.output / "samples.csv").open("w", encoding="utf-8", newline="") as target:
        writer = csv.DictWriter(target, fieldnames=list(rows[0]))
        writer.writeheader()
        writer.writerows(rows)

    counts = Counter(
        (row["crop_code"], row["class_name"], row["split"], source_for(row["relative_path"]))
        for row in rows
    )
    audit = {
        "manifestSha256": manifest_sha,
        "sourceCount": len(rows),
        "readableCount": len(records),
        "corruptCount": 0,
        "counts": [
            {
                "cropCode": key[0],
                "className": key[1],
                "split": key[2],
                "source": key[3],
                "count": count,
            }
            for key, count in sorted(counts.items())
        ],
        "exactBenchmarkOverlaps": exact_overlaps,
        "nearBenchmarkOverlaps": near_overlaps,
        "crossClassExactConflicts": cross_class_exact,
        "groupSplitLeaks": leaking_groups,
        "newDevelopmentImagesAdded": 0,
        "benchmarkImagesOpened": False,
    }
    (args.output / "dataset-audit.json").write_text(
        json.dumps(audit, indent=2) + "\n", encoding="utf-8"
    )
    return audit


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--datasets-root", type=Path, required=True)
    parser.add_argument("--samples", type=Path, required=True)
    parser.add_argument("--source-development-manifest", type=Path, required=True)
    parser.add_argument("--tomato-development-manifest", type=Path, required=True)
    parser.add_argument("--potato-acquisition-manifest", type=Path, required=True)
    parser.add_argument("--tomato-benchmark-manifest", type=Path, required=True)
    parser.add_argument("--potato-benchmark-manifest", type=Path, required=True)
    parser.add_argument("--potato-benchmark-results", type=Path, required=True)
    parser.add_argument("--potato-review-manifest", type=Path, required=True)
    parser.add_argument("--output", type=Path, required=True)
    parser.add_argument("--expected-source-manifest-sha", required=True)
    parser.add_argument("--expected-tomato-benchmark-sha", required=True)
    parser.add_argument("--expected-potato-benchmark-sha", required=True)
    parser.add_argument("--near-distance", type=int, default=4)
    args = parser.parse_args()
    print(json.dumps(prepare(args), indent=2))


if __name__ == "__main__":
    main()
