import json
from pathlib import Path

from training.select_candidate_008g import select


CLASSES = (
    "Tomato___healthy",
    "Tomato___Early_blight",
    "Tomato___Late_blight",
    "Potato___healthy",
    "Potato___Early_blight",
    "Potato___Late_blight",
)


def metrics(macro_f1: float, tomato_recall: float, mismatch_rate: float) -> dict[str, object]:
    per_class = {
        name: {
            "precision": 0.9,
            "recall": tomato_recall if name.startswith("Tomato") else 0.95,
            "f1": 0.92,
            "support": 10,
        }
        for name in CLASSES
    }
    return {
        "macroF1": macro_f1,
        "perClass": per_class,
        "cropMismatchRate": mismatch_rate,
        "cropAware": {"macroF1": macro_f1, "perClass": per_class},
    }


def write_run(
    root: Path,
    architecture: str,
    macro_f1: float,
    tomato_recall: float,
    mismatch_rate: float,
) -> Path:
    root.mkdir()
    checkpoint = root / "best-validation-checkpoint.pt"
    checkpoint.write_bytes(architecture.encode("utf-8"))
    validation = metrics(macro_f1, tomato_recall, mismatch_rate)
    (root / "training-history.json").write_text(
        json.dumps([{"epoch": 1, "validation": validation}]),
        encoding="utf-8",
    )
    (root / "training-summary.json").write_text(
        json.dumps(
            {
                "architecture": architecture,
                "durationSeconds": 1,
                "device": "cpu",
                "cudaAvailable": False,
                "checkpoint": str(checkpoint),
            }
        ),
        encoding="utf-8",
    )
    return root


def test_selection_uses_development_macro_f1_before_tie_breakers(tmp_path: Path) -> None:
    baseline = tmp_path / "baseline.json"
    baseline.write_text(json.dumps(metrics(0.80, 0.80, 0.1)), encoding="utf-8")
    resnet = write_run(tmp_path / "resnet", "resnet18", 0.91, 0.80, 0.02)
    mobile = write_run(tmp_path / "mobile", "mobilenet_v3_small", 0.90, 0.99, 0.01)
    output = tmp_path / "selection.json"
    selected_metrics = tmp_path / "selected-metrics.json"

    result = select(
        baseline,
        [("resnet", resnet), ("mobile", mobile)],
        output,
        selected_metrics,
    )

    assert result["selectedExperimentId"] == "resnet"
    assert result["improvesFrozenV2DevelopmentBaseline"] is True
    assert result["prompt008dBenchmarkUsedForSelection"] is False
    assert result["prompt008fBenchmarkUsedForSelection"] is False
    assert output.is_file()
    assert selected_metrics.is_file()


def test_selection_uses_predeclared_tomato_recall_tie_breaker(tmp_path: Path) -> None:
    baseline = tmp_path / "baseline.json"
    baseline.write_text(json.dumps(metrics(0.85, 0.80, 0.1)), encoding="utf-8")
    first = write_run(tmp_path / "first", "resnet18", 0.90, 0.91, 0.02)
    second = write_run(tmp_path / "second", "mobilenet_v3_small", 0.90, 0.92, 0.01)

    result = select(
        baseline,
        [("first", first), ("second", second)],
        tmp_path / "selection.json",
    )

    assert result["selectedExperimentId"] == "second"
