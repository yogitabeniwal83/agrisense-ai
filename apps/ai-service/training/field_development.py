"""Acquire and prepare the independent Prompt 008E field-development data.

The acquisition is pinned to one public Project-AgML snapshot of the CC BY
4.0 Irish potato field dataset. The frozen Prompt 008D benchmark is accepted
only as a leakage reference and is never copied into the development manifest.
"""

from __future__ import annotations

import argparse
import csv
import hashlib
import json
import math
import random
import time
import urllib.error
import urllib.request
from collections import Counter, defaultdict
from concurrent.futures import ThreadPoolExecutor
from dataclasses import dataclass
from datetime import UTC, datetime
from pathlib import Path
from typing import Any, Iterable

from PIL import Image

from training.field_validation import difference_hash, hamming_distance


DATASET_API = (
    "https://datasets-server.huggingface.co/rows"
    "?dataset=Project-AgML%2Fpotato_leaf_blight"
    "&config=default&split=train&offset={offset}&length={length}"
)
SNAPSHOT_REVISION = "2c55724837f1be24aafb67acb50c35e2ecc8210b"
SNAPSHOT_ROWS = 55_453
SOURCE_RANGES = {
    "Potato___healthy": ("healthy", 1, 0, 20_438),
    "Potato___Early_blight": ("earlyblt", 0, 20_438, 38_210),
    "Potato___Late_blight": ("lateblt", 2, 38_210, 55_453),
}
IMAGE_SUFFIXES = {".jpg", ".jpeg", ".png", ".webp"}


@dataclass(frozen=True)
class ImageRecord:
    path: Path
    relative_path: str
    class_name: str
    source: str
    sha256: str
    dhash: int
    width: int
    height: int
    image_format: str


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


def fetch_json(url: str) -> dict[str, Any]:
    payload: object | None = None
    for attempt in range(8):
        try:
            request = urllib.request.Request(
                url, headers={"User-Agent": "AgriSense-008E/1.0"}
            )
            with urllib.request.urlopen(request, timeout=60) as response:
                payload = json.load(response)
            break
        except urllib.error.HTTPError as error:
            if attempt == 7:
                raise
            retry_after = error.headers.get("Retry-After")
            delay = int(retry_after) if retry_after and retry_after.isdigit() else 15
            time.sleep(max(delay, 2**attempt))
        except OSError:
            if attempt == 7:
                raise
            time.sleep(min(30, 2**attempt))
    if not isinstance(payload, dict):
        raise ValueError("Dataset API returned an invalid response")
    return payload


def stratified_windows(start: int, end: int, count: int, seed: int) -> list[tuple[int, int]]:
    if count <= 0 or count > end - start:
        raise ValueError("Requested sample count is outside the source class range")
    window_size = min(100, count)
    window_count = math.ceil(count / window_size)
    span = end - start
    segment = span / window_count
    rng = random.Random(seed)
    windows: list[tuple[int, int]] = []
    remaining = count
    for index in range(window_count):
        length = min(window_size, remaining)
        segment_start = start + int(index * segment)
        segment_end = start + int((index + 1) * segment)
        maximum = max(segment_start, segment_end - length)
        windows.append((rng.randint(segment_start, maximum), length))
        remaining -= length
    return windows


def acquire_potato_subset(output_root: Path, samples_per_class: int, seed: int) -> Path:
    output_root.mkdir(parents=True, exist_ok=True)
    planned: list[dict[str, Any]] = []
    for class_offset, (class_name, values) in enumerate(SOURCE_RANGES.items()):
        folder, expected_label, start, end = values
        for offset, length in stratified_windows(
            start, end, samples_per_class, seed + class_offset * 10_000
        ):
            payload = fetch_json(DATASET_API.format(offset=offset, length=length))
            time.sleep(0.5)
            if payload.get("num_rows_total") != SNAPSHOT_ROWS:
                raise ValueError("Pinned potato snapshot row count changed")
            rows = payload.get("rows")
            if not isinstance(rows, list) or len(rows) != length:
                raise ValueError("Dataset API returned an incomplete acquisition window")
            for item in rows:
                row = item.get("row") if isinstance(item, dict) else None
                image = row.get("image") if isinstance(row, dict) else None
                label = row.get("label") if isinstance(row, dict) else None
                row_index = item.get("row_idx") if isinstance(item, dict) else None
                if (
                    not isinstance(image, dict)
                    or not isinstance(image.get("src"), str)
                    or label != expected_label
                    or not isinstance(row_index, int)
                ):
                    raise ValueError("Pinned potato snapshot class ordering changed")
                if SNAPSHOT_REVISION not in image["src"]:
                    raise ValueError("Pinned potato snapshot revision changed")
                target = output_root / "raw" / folder / f"source-row-{row_index:05d}.jpg"
                planned.append(
                    {
                        "rowIndex": row_index,
                        "className": class_name,
                        "providerLabel": folder,
                        "url": image["src"],
                        "target": target,
                        "width": image.get("width"),
                        "height": image.get("height"),
                    }
                )

    def download(item: dict[str, Any]) -> dict[str, Any]:
        target = item["target"]
        target.parent.mkdir(parents=True, exist_ok=True)
        if not target.is_file():
            for attempt in range(4):
                try:
                    request = urllib.request.Request(
                        item["url"], headers={"User-Agent": "AgriSense-008E/1.0"}
                    )
                    with urllib.request.urlopen(request, timeout=120) as response:
                        target.write_bytes(response.read())
                    break
                except OSError:
                    if attempt == 3:
                        raise
                    time.sleep(2**attempt)
        with Image.open(target) as image:
            image.verify()
        return {
            "rowIndex": item["rowIndex"],
            "className": item["className"],
            "providerLabel": item["providerLabel"],
            "relativePath": target.relative_to(output_root).as_posix(),
            "sha256": sha256_file(target),
            "reportedWidth": item["width"],
            "reportedHeight": item["height"],
        }

    with ThreadPoolExecutor(max_workers=12) as executor:
        acquired = list(executor.map(download, planned))
    acquired.sort(key=lambda item: int(item["rowIndex"]))
    manifest = {
        "schemaVersion": 1,
        "createdAt": datetime.now(UTC).isoformat(),
        "dataset": "Irish potato imagery dataset for detection of early and late blight diseases",
        "originalRecord": "https://doi.org/10.5281/zenodo.8286529",
        "distribution": "https://huggingface.co/datasets/Project-AgML/potato_leaf_blight",
        "snapshotRevision": SNAPSHOT_REVISION,
        "snapshotRows": SNAPSHOT_ROWS,
        "selectionSeed": seed,
        "samplesPerClass": samples_per_class,
        "samples": acquired,
    }
    manifest_path = output_root / "acquisition-manifest.json"
    manifest_path.write_text(json.dumps(manifest, indent=2) + "\n", encoding="utf-8")
    return manifest_path


def inspect_image(
    path: Path, relative_path: str, class_name: str, source: str
) -> ImageRecord:
    with Image.open(path) as opened:
        opened.load()
        width, height = opened.size
        image_format = opened.format or path.suffix.lstrip(".").upper()
        dhash = difference_hash(opened.convert("RGB"))
    return ImageRecord(
        path=path,
        relative_path=relative_path,
        class_name=class_name,
        source=source,
        sha256=sha256_file(path),
        dhash=dhash,
        width=width,
        height=height,
        image_format=image_format,
    )


def image_paths(root: Path) -> Iterable[Path]:
    return (
        path
        for path in root.rglob("*")
        if path.is_file() and path.suffix.lower() in IMAGE_SUFFIXES
    )


def load_field_records(field_root: Path, datasets_root: Path) -> tuple[list[ImageRecord], list[str]]:
    records: list[ImageRecord] = []
    corrupt: list[str] = []
    manifest_path = field_root / "acquisition-manifest.json"
    selected: dict[str, list[Path]] = defaultdict(list)
    if manifest_path.is_file():
        payload = json.loads(manifest_path.read_text(encoding="utf-8"))
        for sample in payload.get("samples", []):
            selected[str(sample["className"])].append(field_root / sample["relativePath"])
    else:
        for class_name, (folder, _label, _start, _end) in SOURCE_RANGES.items():
            selected[class_name].extend(sorted(image_paths(field_root / "raw" / folder)))
    for class_name, paths in selected.items():
        for path in sorted(paths):
            relative = path.relative_to(datasets_root).as_posix()
            try:
                records.append(inspect_image(path, relative, class_name, "irish-potato-field"))
            except (OSError, ValueError):
                corrupt.append(relative)
    return records, corrupt


def load_reference_records(root: Path, source: str) -> tuple[list[ImageRecord], list[str]]:
    records: list[ImageRecord] = []
    corrupt: list[str] = []
    for path in sorted(image_paths(root)):
        try:
            records.append(inspect_image(path, str(path), "REFERENCE", source))
        except (OSError, ValueError):
            corrupt.append(str(path))
    return records, corrupt


def duplicate_groups(records: list[ImageRecord], near_distance: int) -> tuple[UnionFind, int, int]:
    union = UnionFind(len(records))
    by_hash: dict[str, list[int]] = defaultdict(list)
    for index, record in enumerate(records):
        by_hash[record.sha256].append(index)
    exact_links = 0
    for indexes in by_hash.values():
        for index in indexes[1:]:
            union.union(indexes[0], index)
            exact_links += 1
    near_pairs = 0
    for left in range(len(records)):
        for right in range(left + 1, len(records)):
            if records[left].sha256 == records[right].sha256:
                continue
            if hamming_distance(records[left].dhash, records[right].dhash) <= near_distance:
                union.union(left, right)
                near_pairs += 1
    return union, exact_links, near_pairs


def cross_overlap(
    records: list[ImageRecord], references: list[ImageRecord], near_distance: int
) -> tuple[set[int], list[dict[str, Any]], list[dict[str, Any]]]:
    exact_reference: dict[str, list[ImageRecord]] = defaultdict(list)
    for reference in references:
        exact_reference[reference.sha256].append(reference)
    excluded: set[int] = set()
    exact: list[dict[str, Any]] = []
    near: list[dict[str, Any]] = []
    for index, record in enumerate(records):
        matches = exact_reference.get(record.sha256, [])
        if matches:
            excluded.add(index)
            exact.extend(
                {
                    "field": record.relative_path,
                    "reference": match.relative_path,
                    "referenceSource": match.source,
                }
                for match in matches
            )
            continue
        for reference in references:
            distance = hamming_distance(record.dhash, reference.dhash)
            if distance <= near_distance:
                excluded.add(index)
                near.append(
                    {
                        "field": record.relative_path,
                        "reference": reference.relative_path,
                        "referenceSource": reference.source,
                        "distance": distance,
                    }
                )
    return excluded, exact, near


def split_field_groups(
    records: list[ImageRecord], union: UnionFind, excluded: set[int], seed: int
) -> tuple[dict[int, str], list[dict[str, Any]]]:
    groups: dict[int, list[int]] = defaultdict(list)
    for index in range(len(records)):
        groups[union.find(index)].append(index)
    assignments: dict[int, str] = {}
    conflicts: list[dict[str, Any]] = []
    by_class: dict[str, list[tuple[int, list[int]]]] = defaultdict(list)
    for root, indexes in groups.items():
        classes = {records[index].class_name for index in indexes}
        if len(classes) != 1:
            excluded.update(indexes)
            conflicts.append(
                {
                    "classes": sorted(classes),
                    "samples": [records[index].relative_path for index in indexes],
                }
            )
            continue
        if any(index in excluded for index in indexes):
            excluded.update(indexes)
            continue
        by_class[next(iter(classes))].append((root, indexes))
    for class_offset, class_name in enumerate(sorted(by_class)):
        class_groups = by_class[class_name]
        random.Random(seed + class_offset).shuffle(class_groups)
        validation_target = max(1, round(sum(len(items) for _, items in class_groups) * 0.2))
        validation_count = 0
        for _root, indexes in class_groups:
            split = "validation" if validation_count < validation_target else "train"
            if split == "validation":
                validation_count += len(indexes)
            for index in indexes:
                assignments[index] = split
    return assignments, conflicts


def prepare_development(
    datasets_root: Path,
    field_root: Path,
    plantvillage_root: Path,
    benchmark_root: Path,
    output_dir: Path,
    seed: int,
    near_distance: int,
) -> Path:
    datasets_root = datasets_root.resolve()
    field_records, field_corrupt = load_field_records(field_root.resolve(), datasets_root)
    plant_records, plant_corrupt = load_reference_records(
        plantvillage_root.resolve(), "plantvillage"
    )
    benchmark_records, benchmark_corrupt = load_reference_records(
        benchmark_root.resolve(), "prompt-008d-benchmark"
    )
    union, exact_links, near_pairs = duplicate_groups(field_records, near_distance)
    pv_excluded, pv_exact, pv_near = cross_overlap(
        field_records, plant_records, near_distance
    )
    benchmark_excluded, benchmark_exact, benchmark_near = cross_overlap(
        field_records, benchmark_records, near_distance
    )
    excluded = pv_excluded | benchmark_excluded
    assignments, conflicts = split_field_groups(field_records, union, excluded, seed)
    output_dir.mkdir(parents=True, exist_ok=True)

    rows: list[tuple[str, str, str, str, str]] = []
    with (plantvillage_root / "samples.csv").open(
        "r", encoding="utf-8", newline=""
    ) as source:
        for row in csv.DictReader(source):
            if row["split"] not in {"train", "validation"}:
                continue
            path = (plantvillage_root / row["relative_path"]).resolve()
            rows.append(
                (
                    path.relative_to(datasets_root).as_posix(),
                    row["class_name"],
                    row["crop_code"],
                    row["split"],
                    f"plantvillage:{row['group_id']}",
                )
            )
    for index, split in sorted(assignments.items()):
        record = field_records[index]
        rows.append(
            (
                record.relative_path,
                record.class_name,
                "POTATO",
                split,
                f"irish-potato:{union.find(index)}",
            )
        )
    rows.sort(key=lambda row: (row[3], row[1], row[0]))
    manifest_path = output_dir / "samples.csv"
    with manifest_path.open("w", encoding="utf-8", newline="") as destination:
        writer = csv.writer(destination)
        writer.writerow(["relative_path", "class_name", "crop_code", "split", "group_id"])
        writer.writerows(rows)

    field_classes = Counter(record.class_name for record in field_records)
    split_counts: dict[str, Counter[str]] = defaultdict(Counter)
    source_counts: dict[str, Counter[str]] = defaultdict(Counter)
    for relative_path, class_name, _crop, split, _group in rows:
        split_counts[split][class_name] += 1
        source = "field" if relative_path.startswith("field-development/") else "plantvillage"
        source_counts[source][class_name] += 1
    audit = {
        "createdAt": datetime.now(UTC).isoformat(),
        "selectionSeed": seed,
        "nearDuplicateHammingDistance": near_distance,
        "fieldTotal": len(field_records),
        "fieldClassDistribution": dict(sorted(field_classes.items())),
        "fieldCropDistribution": {"POTATO": len(field_records)},
        "fieldSourceDistribution": {"irish-potato-field": len(field_records)},
        "fieldDimensions": dict(
            sorted(Counter(f"{item.width}x{item.height}" for item in field_records).items())
        ),
        "fieldFormats": dict(
            sorted(Counter(item.image_format for item in field_records).items())
        ),
        "corruptFiles": {
            "field": field_corrupt,
            "plantvillage": plant_corrupt,
            "benchmark": benchmark_corrupt,
        },
        "withinFieldExactDuplicateLinks": exact_links,
        "withinFieldNearDuplicatePairs": near_pairs,
        "conflictingDuplicateGroups": conflicts,
        "developmentSplit": {
            split: {"total": sum(counts.values()), "classes": dict(sorted(counts.items()))}
            for split, counts in sorted(split_counts.items())
        },
        "developmentSourceDistribution": {
            source: dict(sorted(counts.items()))
            for source, counts in sorted(source_counts.items())
        },
    }
    leakage = {
        "plantvillage": {"exact": pv_exact, "near": pv_near},
        "prompt008dBenchmark": {"exact": benchmark_exact, "near": benchmark_near},
        "excludedFieldSamples": sorted(
            field_records[index].relative_path for index in excluded
        ),
        "benchmarkSamplesUsedForTrainingOrValidation": 0,
    }
    (output_dir / "dataset-audit.json").write_text(
        json.dumps(audit, indent=2) + "\n", encoding="utf-8"
    )
    (output_dir / "leakage-report.json").write_text(
        json.dumps(leakage, indent=2) + "\n", encoding="utf-8"
    )
    return manifest_path


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    subparsers = parser.add_subparsers(dest="command", required=True)
    acquire = subparsers.add_parser("acquire-potato")
    acquire.add_argument("--output-root", type=Path, required=True)
    acquire.add_argument("--samples-per-class", type=int, default=300)
    acquire.add_argument("--seed", type=int, default=20_261_029)
    prepare = subparsers.add_parser("prepare")
    prepare.add_argument("--datasets-root", type=Path, required=True)
    prepare.add_argument("--field-root", type=Path, required=True)
    prepare.add_argument("--plantvillage-root", type=Path, required=True)
    prepare.add_argument("--benchmark-root", type=Path, required=True)
    prepare.add_argument("--output-dir", type=Path, required=True)
    prepare.add_argument("--seed", type=int, default=20_261_029)
    prepare.add_argument("--near-duplicate-distance", type=int, default=4)
    args = parser.parse_args()
    if args.command == "acquire-potato":
        result = acquire_potato_subset(args.output_root, args.samples_per_class, args.seed)
    else:
        result = prepare_development(
            args.datasets_root,
            args.field_root,
            args.plantvillage_root,
            args.benchmark_root,
            args.output_dir,
            args.seed,
            args.near_duplicate_distance,
        )
    print(result)


if __name__ == "__main__":
    main()
