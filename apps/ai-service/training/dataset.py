from collections.abc import Callable
from typing import Any

from PIL import Image

from training.manifest import Sample


class ManifestDataset:
    def __init__(
        self,
        samples: list[Sample],
        class_to_index: dict[str, int],
        transform: Callable[[Image.Image], Any],
    ) -> None:
        self.samples = samples
        self.class_to_index = class_to_index
        self.transform = transform

    def __len__(self) -> int:
        return len(self.samples)

    def __getitem__(self, index: int):
        sample = self.samples[index]
        with Image.open(sample.image_path) as source:
            image = source.convert("RGB")
        return self.transform(image), self.class_to_index[sample.class_name], sample.relative_path


def build_dataset(
    samples: list[Sample],
    class_to_index: dict[str, int],
    transform: Callable[[Image.Image], Any],
):
    return ManifestDataset(samples, class_to_index, transform)
