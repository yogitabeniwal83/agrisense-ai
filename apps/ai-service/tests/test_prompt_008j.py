import json
from pathlib import Path
import csv

import pytest

from training.manifest import Sample
from training.metrics_008j import multi_source_metrics
from training.prompt_008j import (
    EXPECTED_MANIFEST_SHA256,
    hierarchical_sampling_weights,
    sha256_file,
    source_for,
)
from training.select_candidate_008j import guardrail_failures, select


def sample(tmp_path: Path, path: str, name: str, crop: str, group: str) -> Sample:
    return Sample(tmp_path / group, path, name, crop, "train", group)


@pytest.mark.local_evidence
def test_frozen_prompt_008i_manifest_hash() -> None:
    manifest = (
        Path(__file__).parents[1]
        / "datasets/field-development/prompt-008i/frozen/development-manifest.json"
    )
    assert sha256_file(manifest) == EXPECTED_MANIFEST_SHA256


def test_hierarchical_sampling_is_deterministic_and_balanced(tmp_path: Path) -> None:
    samples = [
        sample(tmp_path, "plantvillage-hf-9e975998/a", "Tomato___healthy", "TOMATO", "a"),
        sample(tmp_path, "plantvillage-hf-9e975998/b", "Tomato___healthy", "TOMATO", "b"),
        sample(tmp_path, "field-development/tomato-bangladesh-mendeley-v2/c", "Tomato___Early_blight", "TOMATO", "c"),
        sample(tmp_path, "field-development/irish-potato-zenodo/d", "Potato___Early_blight", "POTATO", "d"),
        sample(tmp_path, "prompt-008i/potato-bangladesh-mendeley-v1/e", "Potato___healthy", "POTATO", "e"),
        sample(tmp_path, "prompt-008i/potato-bangladesh-mendeley-v1/f", "Potato___Late_blight", "POTATO", "f"),
    ]
    first, policy = hierarchical_sampling_weights(samples)
    second, _ = hierarchical_sampling_weights(samples)
    assert first == second
    assert sum(first[:3]) == 0.5
    assert sum(first[3:]) == 0.5
    assert policy["sourcesPerCrop"]["POTATO"] == [
        "existing-potato-field",
        "new-potato-field",
    ]
    assert policy["classesPerCropSource"]["POTATO:new-potato-field"] == [
        "Potato___Late_blight",
        "Potato___healthy",
    ]


def test_unknown_source_is_rejected() -> None:
    try:
        source_for("private-user-upload/image.jpg")
    except ValueError as error:
        assert "Unreviewed" in str(error)
    else:
        raise AssertionError("Unreviewed sources must not enter training")


def test_source_specific_metrics_and_missing_class_are_safe(tmp_path: Path) -> None:
    classes = [
        "Tomato___healthy", "Tomato___Early_blight", "Tomato___Late_blight",
        "Potato___healthy", "Potato___Early_blight", "Potato___Late_blight",
    ]
    crops = {name: ("TOMATO" if name.startswith("Tomato") else "POTATO") for name in classes}
    paths = [
        "plantvillage-hf-9e975998/t", "plantvillage-hf-9e975998/p",
        "field-development/tomato-bangladesh-mendeley-v2/t", "prompt-008i/tomato-leaf-fruit-bangladesh-mendeley-v1/t",
        "field-development/irish-potato-zenodo/p", "prompt-008i/potato-bangladesh-mendeley-v1/p",
    ]
    truth = [0, 3, 0, 0, 3, 5]
    samples = [Sample(tmp_path / str(i), path, classes[label], crops[classes[label]], "validation", str(i)) for i, (path, label) in enumerate(zip(paths, truth))]
    probabilities = [[1.0 if i == label else 0.0 for i in range(6)] for label in truth]
    result = multi_source_metrics(truth, truth, truth, probabilities, samples, classes, crops)
    assert len(result["perSource"]) == 6
    assert result["perSource"]["new-potato-field"]["sampleCount"] == 1
    assert result["overall"]["cropMismatchRate"] == 0


def metrics(field: float, balanced: float, tomato: float = 0.9, potato: float = 0.9) -> dict:
    return {
        "balancedFieldCropMacroF1": field,
        "balancedCropMacroF1": balanced,
        "perCrop": {"TOMATO": {"macroF1": tomato}, "POTATO": {"macroF1": potato}},
        "fieldPerCrop": {"TOMATO": {"macroF1": field}, "POTATO": {"macroF1": field}},
        "overall": {"cropMismatchRate": 0.0},
    }


def guardrails() -> dict:
    return {
        "minimumBalancedFieldCropMacroF1": 0.8,
        "minimumBalancedCropMacroF1": 0.85,
        "minimumTomatoMacroF1": 0.85,
        "minimumPotatoMacroF1": 0.85,
        "minimumFieldTomatoMacroF1": 0.8,
        "minimumFieldPotatoMacroF1": 0.8,
        "maximumRawCropMismatchRate": 0.01,
    }


def write_run(root: Path, name: str, run_metrics: dict) -> Path:
    run = root / name
    run.mkdir()
    (run / "best-validation-checkpoint.pt").write_bytes(name.encode())
    (run / "training-history.json").write_text(json.dumps([{"epoch": 1, "validation": run_metrics}]), encoding="utf-8")
    (run / "training-summary.json").write_text(json.dumps({"architecture": name, "bestEpoch": 1, "durationSeconds": 1}), encoding="utf-8")
    return run


def test_guardrail_and_zero_eligible_keep_benchmark_gate_closed(tmp_path: Path) -> None:
    policy = tmp_path / "policy.json"
    policy.write_text(json.dumps({"declaredBeforeTraining": True, "benchmarkInferenceUsed": False, "guardrails": guardrails()}), encoding="utf-8")
    failed = write_run(tmp_path, "failed", metrics(0.7, 0.9))
    result = select(policy, [("failed", failed)], tmp_path / "selection.json")
    assert guardrail_failures(metrics(0.7, 0.9), guardrails())
    assert result["selectionBlocked"] is True
    assert result["benchmarkGateOpen"] is False


def test_selector_freezes_exactly_one_eligible_candidate(tmp_path: Path) -> None:
    policy = tmp_path / "policy.json"
    policy.write_text(json.dumps({"declaredBeforeTraining": True, "benchmarkInferenceUsed": False, "guardrails": guardrails()}), encoding="utf-8")
    lower = write_run(tmp_path, "lower", metrics(0.86, 0.91))
    higher = write_run(tmp_path, "higher", metrics(0.90, 0.92))
    result = select(policy, [("lower", lower), ("higher", higher)], tmp_path / "selection.json")
    assert result["eligibleCandidateCount"] == 2
    assert result["selectedExperimentId"] == "higher"
    assert result["benchmarkGateOpen"] is True


@pytest.mark.local_evidence
def test_frozen_candidates_remain_unapproved_and_v1_is_production() -> None:
    root = Path(__file__).parents[1] / "models"
    expected = {"disease-model-v1": True, "disease-model-v2-candidate": False, "disease-model-v3-candidate": False}
    for directory, approved in expected.items():
        metadata = json.loads((root / directory / "metadata.json").read_text(encoding="utf-8"))
        assert metadata["productionApproved"] is approved


@pytest.mark.local_evidence
def test_v4_candidate_metadata_and_torchscript_identity() -> None:
    import torch

    root = Path(__file__).parents[1]
    candidate = root / "models/disease-model-v4-candidate"
    metadata = json.loads((candidate / "metadata.json").read_text(encoding="utf-8"))
    model = torch.jit.load(str(candidate / "model.pt"), map_location="cpu")
    model.eval()
    assert metadata["modelName"] == "agrisense-disease-model"
    assert metadata["modelVersion"] == "v4-candidate"
    assert metadata["productionApproved"] is False
    assert metadata["prompt008j"]["developmentManifestSha256"] == EXPECTED_MANIFEST_SHA256


@pytest.mark.local_evidence
def test_v4_development_replay_is_exact_and_benchmark_independent() -> None:
    root = Path(__file__).parents[1]
    replay = json.loads(
        (root / "training/runs/prompt-008j-selection/v4-development-replay.json").read_text(
            encoding="utf-8"
        )
    )
    assert replay["sampleCount"] == 1953
    assert replay["checkpointMatchesTorchscript"] is True
    assert replay["repeatedTorchscriptDeterministic"] is True
    assert replay["maximumAbsoluteLogitDifference"] == 0.0
    assert replay["benchmarkInferenceUsed"] is False


@pytest.mark.local_evidence
def test_v4_fastapi_review_mode_serves_both_crops(monkeypatch) -> None:
    from fastapi.testclient import TestClient

    import app.main as main_module
    from app.disease.model import DiseaseModelRuntime

    root = Path(__file__).parents[1]
    candidate = root / "models/disease-model-v4-candidate"
    monkeypatch.setenv("APP_ENV", "development")
    monkeypatch.setenv("AI_INTERNAL_TOKEN", "prompt-008j-review-token")
    monkeypatch.setenv("DISEASE_MODEL_BACKEND", "torchscript")
    monkeypatch.setenv("DISEASE_MODEL_PATH", str(candidate / "model.pt"))
    monkeypatch.setenv(
        "DISEASE_MODEL_METADATA_PATH", str(candidate / "metadata.json")
    )
    monkeypatch.setenv("DISEASE_MODEL_DEVICE", "cpu")
    runtime = DiseaseModelRuntime()
    monkeypatch.setattr(main_module, "runtime", runtime)
    client = TestClient(main_module.app)
    ready = client.get("/ready")
    assert ready.status_code == 200
    assert ready.json()["model"] == {
        "name": "agrisense-disease-model",
        "version": "v4-candidate",
        "backend": "torchscript",
    }

    manifest = root / "datasets/field-development/prompt-008j/samples.csv"
    selected: dict[str, Path] = {}
    with manifest.open("r", encoding="utf-8", newline="") as source:
        for row in csv.DictReader(source):
            crop = row["crop_code"]
            if row["split"] == "validation" and crop not in selected:
                selected[crop] = root / "datasets" / row["relative_path"]
    headers = {"Authorization": "Bearer prompt-008j-review-token"}
    for crop in ("TOMATO", "POTATO"):
        with selected[crop].open("rb") as image:
            response = client.post(
                "/api/v1/disease/predict",
                data={"crop_code": crop},
                files={"image": (selected[crop].name, image, "image/jpeg")},
                headers=headers,
            )
        assert response.status_code == 200
        payload = response.json()
        assert payload["cropCode"] == crop
        assert payload["model"]["name"] == "agrisense-disease-model"
        assert payload["model"]["version"] == "v4-candidate"
