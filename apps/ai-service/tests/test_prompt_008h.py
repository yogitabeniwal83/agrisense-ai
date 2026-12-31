import json
from pathlib import Path

from training.manifest import Sample
from training.metrics_008h import multi_crop_metrics
from training.prompt_008h import source_for
from training.select_candidate_008h import guardrail_failures, select
from training.train_008h import sampling_weights


def test_source_mapping_is_explicit_and_deterministic() -> None:
    assert source_for("plantvillage-hf-9e975998/prepared/images/a.jpg") == "plantvillage"
    assert (
        source_for(
            "field-development/irish-potato-zenodo-8286529-project-agml-2c557248/raw/a.jpg"
        )
        == "potato-field"
    )
    assert (
        source_for("field-development/tomato-bangladesh-mendeley-v2/official/a.jpg")
        == "tomato-field"
    )


def test_unreviewed_source_is_rejected() -> None:
    try:
        source_for(str(Path("unknown") / "image.jpg"))
    except ValueError as error:
        assert "Unreviewed" in str(error)
    else:
        raise AssertionError("Unreviewed source must be rejected")


def test_balanced_metrics_keep_crop_and_field_results_separate(tmp_path: Path) -> None:
    class_names = [
        "Tomato___healthy",
        "Tomato___Early_blight",
        "Tomato___Late_blight",
        "Potato___healthy",
        "Potato___Early_blight",
        "Potato___Late_blight",
    ]
    crops = {name: ("TOMATO" if name.startswith("Tomato") else "POTATO") for name in class_names}
    samples = [
        Sample(tmp_path / "t.jpg", "field-development/tomato-bangladesh-mendeley-v2/official/t.jpg", class_names[0], "TOMATO", "validation", "t"),
        Sample(tmp_path / "p.jpg", "field-development/irish-potato-zenodo-8286529-project-agml-2c557248/raw/p.jpg", class_names[3], "POTATO", "validation", "p"),
    ]
    probabilities = [
        [0.9, 0.05, 0.05, 0.0, 0.0, 0.0],
        [0.0, 0.0, 0.0, 0.9, 0.05, 0.05],
    ]
    result = multi_crop_metrics(
        [0, 3], [0, 3], [0, 3], probabilities, samples, class_names, crops
    )
    assert result["balancedCropMacroF1"] == 0.333333
    assert result["balancedFieldCropMacroF1"] == 0.333333
    assert result["overall"]["cropMismatchRate"] == 0


def test_sampling_weights_equalize_source_class_strata(tmp_path: Path) -> None:
    samples = [
        Sample(tmp_path / "a", "plantvillage-hf-9e975998/a", "Tomato___healthy", "TOMATO", "train", "a"),
        Sample(tmp_path / "b", "plantvillage-hf-9e975998/b", "Tomato___healthy", "TOMATO", "train", "b"),
        Sample(tmp_path / "c", "field-development/tomato-bangladesh-mendeley-v2/c", "Tomato___healthy", "TOMATO", "train", "c"),
    ]
    weights, strata = sampling_weights(samples)
    assert strata["plantvillage:TOMATO:Tomato___healthy"] == 2
    assert weights == [0.5, 0.5, 1.0]


def test_guardrails_reject_single_crop_regression() -> None:
    metrics = {
        "balancedFieldCropMacroF1": 0.9,
        "balancedCropMacroF1": 0.96,
        "perCrop": {"TOMATO": {"macroF1": 0.95}, "POTATO": {"macroF1": 0.90}},
        "fieldPerCrop": {"TOMATO": {"macroF1": 0.9}, "POTATO": {"macroF1": 0.9}},
        "overall": {"cropMismatchRate": 0.0},
    }
    guardrails = {
        "minimumBalancedFieldCropMacroF1": 0.8,
        "minimumBalancedCropMacroF1": 0.9,
        "minimumTomatoMacroF1": 0.9,
        "minimumPotatoMacroF1": 0.97,
        "minimumFieldTomatoMacroF1": 0.8,
        "minimumFieldPotatoMacroF1": 0.8,
        "maximumRawCropMismatchRate": 0.01,
    }
    assert guardrail_failures(metrics, guardrails) == ["minimumPotatoMacroF1:0.9<0.97"]


def test_selection_rejects_regression_and_uses_balanced_field_score(tmp_path: Path) -> None:
    guardrails = {
        "minimumBalancedFieldCropMacroF1": 0.8,
        "minimumBalancedCropMacroF1": 0.9,
        "minimumTomatoMacroF1": 0.9,
        "minimumPotatoMacroF1": 0.9,
        "minimumFieldTomatoMacroF1": 0.8,
        "minimumFieldPotatoMacroF1": 0.8,
        "maximumRawCropMismatchRate": 0.01,
    }
    policy = tmp_path / "policy.json"
    policy.write_text(
        json.dumps({"declaredBeforeTraining": True, "guardrails": guardrails}),
        encoding="utf-8",
    )

    def write_run(name: str, field_score: float, potato: float) -> Path:
        run = tmp_path / name
        run.mkdir()
        checkpoint = run / "best-validation-checkpoint.pt"
        checkpoint.write_bytes(name.encode())
        metrics = {
            "balancedFieldCropMacroF1": field_score,
            "balancedCropMacroF1": 0.95,
            "perCrop": {"TOMATO": {"macroF1": 0.95}, "POTATO": {"macroF1": potato}},
            "fieldPerCrop": {"TOMATO": {"macroF1": 0.9}, "POTATO": {"macroF1": 0.9}},
            "overall": {"cropMismatchRate": 0.0},
        }
        (run / "training-history.json").write_text(
            json.dumps([{"epoch": 1, "validation": metrics}]), encoding="utf-8"
        )
        (run / "training-summary.json").write_text(
            json.dumps(
                {
                    "architecture": name,
                    "bestEpoch": 1,
                    "durationSeconds": 1,
                }
            ),
            encoding="utf-8",
        )
        return run

    regressed = write_run("regressed", 0.99, 0.7)
    balanced = write_run("balanced", 0.9, 0.95)
    result = select(
        policy,
        [("regressed", regressed), ("balanced", balanced)],
        tmp_path / "selection.json",
    )
    assert result["selectedExperimentId"] == "balanced"
    assert result["candidates"][0]["eligible"] is False
