from PIL import Image

from training.field_validation import difference_hash, field_metrics, hamming_distance


def test_difference_hash_is_stable_and_hamming_distance_is_symmetric() -> None:
    image = Image.new("RGB", (32, 32), "green")
    value = difference_hash(image)

    assert value == difference_hash(image.copy())
    assert hamming_distance(value, value) == 0
    assert hamming_distance(value, value ^ 3) == hamming_distance(value ^ 3, value) == 2


def test_field_metrics_use_only_supported_ground_truth_classes_for_macro_scores() -> None:
    results = [
        {
            "groundTruthClass": "Potato___healthy",
            "predictedClass": "Potato___healthy",
            "correct": True,
            "confidence": 0.9,
        },
        {
            "groundTruthClass": "Potato___Late_blight",
            "predictedClass": "Tomato___Late_blight",
            "correct": False,
            "confidence": 0.8,
        },
    ]
    metrics = field_metrics(
        results,
        ["Potato___healthy", "Potato___Late_blight"],
        ["Tomato___Late_blight", "Potato___healthy", "Potato___Late_blight"],
    )

    assert metrics["accuracy"] == 0.5
    assert metrics["macroPrecision"] == 0.5
    assert metrics["macroRecall"] == 0.5
    assert metrics["macroF1"] == 0.5
    assert metrics["confusionMatrix"]["values"] == [[0, 1, 0], [1, 0, 0]]
