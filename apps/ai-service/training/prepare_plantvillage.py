import argparse
import csv
import hashlib
import io
import json
import random
import shutil
import zipfile
from collections import Counter, defaultdict
from dataclasses import dataclass
from pathlib import Path, PurePosixPath
from typing import Any

from PIL import Image


SUPPORTED_IMAGE_SUFFIXES = {".jpg", ".jpeg", ".png"}
SPLITS = ("train", "validation", "test")


@dataclass
class PreparedSample:
    archive_path: str
    relative_path: str
    class_name: str
    crop_code: str
    source_leaf_id: str
    sha256: str
    difference_hash: int
    width: int
    height: int
    image_format: str
    split: str = ""
    group_id: str = ""


class DisjointSet:
    def __init__(self, size: int) -> None:
        self.parent = list(range(size))

    def find(self, item: int) -> int:
        while self.parent[item] != item:
            self.parent[item] = self.parent[self.parent[item]]
            item = self.parent[item]
        return item

    def union(self, left: int, right: int) -> None:
        left_root = self.find(left)
        right_root = self.find(right)
        if left_root != right_root:
            self.parent[right_root] = left_root


def prepare(
    archive_path: Path,
    leaf_map_path: Path,
    class_mapping_path: Path,
    output_root: Path,
    *,
    seed: int,
    ratios: tuple[float, float, float],
    source_revision: str,
) -> dict[str, Any]:
    validate_ratios(ratios)
    mappings = load_class_mapping(class_mapping_path)
    leaf_map = json.loads(leaf_map_path.read_text(encoding="utf-8"))
    if not isinstance(leaf_map, dict):
        raise ValueError("PlantVillage leaf map must be a JSON object")
    output_root.mkdir(parents=True, exist_ok=True)
    samples: list[PreparedSample] = []
    corrupt: list[dict[str, str]] = []
    with zipfile.ZipFile(archive_path) as archive:
        members = relevant_members(archive, set(mappings))
        if not members:
            raise ValueError("No configured PlantVillage color classes were found in the archive")
        found_classes = {class_name for _, class_name, _ in members}
        missing_classes = sorted(set(mappings) - found_classes)
        if missing_classes:
            raise ValueError(
                "Configured PlantVillage classes are missing from the archive: "
                + ", ".join(missing_classes)
            )
        for member, class_name, normalized_path in members:
            try:
                content = archive.read(member)
                sample = inspect_image(
                    content,
                    member,
                    normalized_path,
                    class_name,
                    str(mappings[class_name]["cropCode"]),
                    leaf_map,
                )
                destination = output_root / sample.relative_path
                destination.parent.mkdir(parents=True, exist_ok=True)
                with archive.open(member) as source, destination.open("wb") as target:
                    shutil.copyfileobj(source, target)
                samples.append(sample)
            except (OSError, ValueError) as error:
                corrupt.append({"path": member, "error": type(error).__name__})
    if corrupt:
        write_json(output_root / "inspection-report.json", {"corruptImages": corrupt})
        raise ValueError(f"Dataset integrity failed: {len(corrupt)} unreadable images")
    duplicate_report = group_related_samples(samples)
    assign_splits(samples, ratios, seed)
    write_manifest(output_root / "samples.csv", samples)
    report = build_report(
        samples,
        archive_path,
        source_revision,
        seed,
        ratios,
        duplicate_report,
    )
    write_json(output_root / "inspection-report.json", report)
    return report


def relevant_members(
    archive: zipfile.ZipFile, configured_classes: set[str]
) -> list[tuple[str, str, str]]:
    result: list[tuple[str, str, str]] = []
    for member in archive.namelist():
        parts = PurePosixPath(member).parts
        try:
            raw_index = parts.index("raw")
        except ValueError:
            continue
        relative_parts = parts[raw_index:]
        if len(relative_parts) != 4 or relative_parts[:2] != ("raw", "color"):
            continue
        class_name = relative_parts[2]
        if class_name not in configured_classes:
            continue
        if PurePosixPath(member).suffix.lower() not in SUPPORTED_IMAGE_SUFFIXES:
            continue
        normalized = PurePosixPath("images", *relative_parts).as_posix()
        result.append((member, class_name, normalized))
    return sorted(result, key=lambda item: item[2])


def inspect_image(
    content: bytes,
    archive_path: str,
    relative_path: str,
    class_name: str,
    crop_code: str,
    leaf_map: dict[str, object],
) -> PreparedSample:
    with Image.open(io.BytesIO(content)) as image:
        image.load()
        width, height = image.size
        if width <= 0 or height <= 0:
            raise ValueError("Image dimensions are invalid")
        image_format = (image.format or "UNKNOWN").upper()
        difference_hash = image_difference_hash(image)
    return PreparedSample(
        archive_path=archive_path,
        relative_path=relative_path,
        class_name=class_name,
        crop_code=crop_code,
        source_leaf_id=resolve_leaf_id(Path(relative_path).name, class_name, leaf_map),
        sha256=hashlib.sha256(content).hexdigest(),
        difference_hash=difference_hash,
        width=width,
        height=height,
        image_format=image_format,
    )


def resolve_leaf_id(file_name: str, class_name: str, leaf_map: dict[str, object]) -> str:
    identifier = file_name.replace("_final_masked", "")
    if "___" in identifier:
        identifier = identifier.split("___")[-1]
    identifier = identifier.split("copy")[0]
    identifier = Path(identifier).stem.strip()
    suggestions = leaf_map.get(identifier.lower())
    if isinstance(suggestions, list):
        matching = [item for item in suggestions if isinstance(item, str) and class_name in item]
        if len(matching) == 1:
            return f"published:{matching[0]}"
        if len(suggestions) == 1 and isinstance(suggestions[0], str):
            return f"published:{suggestions[0]}"
    return f"fallback:{class_name}:{identifier.lower()}"


def image_difference_hash(image: Image.Image) -> int:
    grayscale = image.convert("L").resize((9, 8), Image.Resampling.LANCZOS)
    pixels = list(grayscale.getdata())
    value = 0
    for row in range(8):
        for column in range(8):
            value = (value << 1) | int(
                pixels[row * 9 + column] > pixels[row * 9 + column + 1]
            )
    return value


def group_related_samples(samples: list[PreparedSample]) -> dict[str, Any]:
    groups = DisjointSet(len(samples))
    by_leaf: dict[str, list[int]] = defaultdict(list)
    by_hash: dict[str, list[int]] = defaultdict(list)
    by_class: dict[str, list[int]] = defaultdict(list)
    for index, sample in enumerate(samples):
        by_leaf[sample.source_leaf_id].append(index)
        by_hash[sample.sha256].append(index)
        by_class[sample.class_name].append(index)
    for indexes in [*by_leaf.values(), *by_hash.values()]:
        for index in indexes[1:]:
            groups.union(indexes[0], index)
    exact_duplicate_groups = [indexes for indexes in by_hash.values() if len(indexes) > 1]
    for indexes in exact_duplicate_groups:
        if len({samples[index].class_name for index in indexes}) > 1:
            raise ValueError("Exact duplicate images have conflicting class labels")
    near_duplicate_pairs = 0
    for indexes in by_class.values():
        for offset, left in enumerate(indexes):
            left_hash = samples[left].difference_hash
            for right in indexes[offset + 1 :]:
                if (left_hash ^ samples[right].difference_hash).bit_count() <= 1:
                    near_duplicate_pairs += 1
                    groups.union(left, right)
    members: dict[int, list[int]] = defaultdict(list)
    for index in range(len(samples)):
        members[groups.find(index)].append(index)
    for indexes in members.values():
        class_names = {samples[index].class_name for index in indexes}
        if len(class_names) != 1:
            raise ValueError("Related-image grouping crosses class labels")
        identity = "\n".join(sorted(samples[index].relative_path for index in indexes))
        group_id = f"pv-{hashlib.sha256(identity.encode('utf-8')).hexdigest()[:20]}"
        for index in indexes:
            samples[index].group_id = group_id
    return {
        "exactDuplicateGroups": len(exact_duplicate_groups),
        "exactDuplicateImages": sum(len(indexes) for indexes in exact_duplicate_groups),
        "nearDuplicatePairsAtHammingDistanceOneOrLess": near_duplicate_pairs,
        "relatedImageGroups": len(members),
        "fallbackLeafIdImages": sum(
            sample.source_leaf_id.startswith("fallback:") for sample in samples
        ),
    }


def assign_splits(
    samples: list[PreparedSample], ratios: tuple[float, float, float], seed: int
) -> None:
    by_class_group: dict[str, dict[str, list[PreparedSample]]] = defaultdict(
        lambda: defaultdict(list)
    )
    for sample in samples:
        by_class_group[sample.class_name][sample.group_id].append(sample)
    for class_name, grouped in sorted(by_class_group.items()):
        groups = sorted(grouped.items())
        random.Random(f"{seed}:{class_name}").shuffle(groups)
        targets = {
            split: sum(len(items) for _, items in groups) * ratio
            for split, ratio in zip(SPLITS, ratios)
        }
        counts = dict.fromkeys(SPLITS, 0)
        for index, (_, items) in enumerate(groups):
            split = (
                SPLITS[index]
                if index < len(SPLITS)
                else max(SPLITS, key=lambda name: targets[name] - counts[name])
            )
            for sample in items:
                sample.split = split
            counts[split] += len(items)


def build_report(
    samples: list[PreparedSample],
    archive_path: Path,
    source_revision: str,
    seed: int,
    ratios: tuple[float, float, float],
    duplicate_report: dict[str, Any],
) -> dict[str, Any]:
    class_counts = Counter(sample.class_name for sample in samples)
    formats = Counter(sample.image_format for sample in samples)
    dimensions = Counter(f"{sample.width}x{sample.height}" for sample in samples)
    split_counts: dict[str, Counter[str]] = defaultdict(Counter)
    group_splits: dict[str, set[str]] = defaultdict(set)
    for sample in samples:
        split_counts[sample.split][sample.class_name] += 1
        group_splits[sample.group_id].add(sample.split)
    return {
        "dataset": "PlantVillage",
        "sourceRevision": source_revision,
        "archiveSha256": file_sha256(archive_path),
        "totalImages": len(samples),
        "corruptImages": [],
        "classDistribution": dict(sorted(class_counts.items())),
        "imageFormats": dict(sorted(formats.items())),
        "dimensions": dict(sorted(dimensions.items())),
        "splitSeed": seed,
        "requestedSplitRatios": dict(zip(SPLITS, ratios)),
        "splitDistribution": {
            split: {
                "total": sum(split_counts[split].values()),
                "classes": dict(sorted(split_counts[split].items())),
            }
            for split in SPLITS
        },
        "groupLeakageCount": sum(len(values) > 1 for values in group_splits.values()),
        **duplicate_report,
    }


def load_class_mapping(path: Path) -> dict[str, dict[str, object]]:
    payload = json.loads(path.read_text(encoding="utf-8"))
    mappings = payload.get("classes") if isinstance(payload, dict) else None
    if not isinstance(mappings, list) or not mappings:
        raise ValueError("Class mapping must contain a non-empty classes list")
    result: dict[str, dict[str, object]] = {}
    for item in mappings:
        if not isinstance(item, dict):
            raise ValueError("Class mappings must be objects")
        class_name = item.get("sourceClassName")
        crop_code = item.get("cropCode")
        disease_code = item.get("diseaseCode")
        if not all(
            isinstance(value, str) and value
            for value in (class_name, crop_code, disease_code)
        ):
            raise ValueError("Class mapping requires sourceClassName, cropCode, and diseaseCode")
        if class_name in result:
            raise ValueError(f"Duplicate class mapping: {class_name}")
        result[class_name] = item
    return result


def validate_ratios(ratios: tuple[float, float, float]) -> None:
    if any(ratio <= 0 for ratio in ratios) or abs(sum(ratios) - 1.0) > 1e-9:
        raise ValueError("Train, validation, and test ratios must be positive and sum to 1")


def write_manifest(path: Path, samples: list[PreparedSample]) -> None:
    with path.open("w", encoding="utf-8", newline="") as destination:
        writer = csv.writer(destination)
        writer.writerow(["relative_path", "class_name", "crop_code", "split", "group_id"])
        for sample in sorted(samples, key=lambda item: item.relative_path):
            writer.writerow(
                [
                    sample.relative_path,
                    sample.class_name,
                    sample.crop_code,
                    sample.split,
                    sample.group_id,
                ]
            )


def file_sha256(path: Path) -> str:
    digest = hashlib.sha256()
    with path.open("rb") as source:
        for chunk in iter(lambda: source.read(1024 * 1024), b""):
            digest.update(chunk)
    return digest.hexdigest()


def write_json(path: Path, payload: dict[str, Any]) -> None:
    path.write_text(json.dumps(payload, indent=2) + "\n", encoding="utf-8")


def main() -> None:
    parser = argparse.ArgumentParser(
        description="Prepare a leakage-safe PlantVillage subset for AgriSense"
    )
    parser.add_argument("--archive", type=Path, required=True)
    parser.add_argument("--leaf-map", type=Path, required=True)
    parser.add_argument("--class-mapping", type=Path, required=True)
    parser.add_argument("--output-root", type=Path, required=True)
    parser.add_argument("--source-revision", required=True)
    parser.add_argument("--seed", type=int, default=1729)
    parser.add_argument("--train-ratio", type=float, default=0.70)
    parser.add_argument("--validation-ratio", type=float, default=0.15)
    parser.add_argument("--test-ratio", type=float, default=0.15)
    args = parser.parse_args()
    report = prepare(
        args.archive,
        args.leaf_map,
        args.class_mapping,
        args.output_root,
        seed=args.seed,
        ratios=(args.train_ratio, args.validation_ratio, args.test_ratio),
        source_revision=args.source_revision,
    )
    print(json.dumps({"totalImages": report["totalImages"], "splits": report["splitDistribution"]}))


if __name__ == "__main__":
    main()
