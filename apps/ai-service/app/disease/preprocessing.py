from typing import Any

from PIL import Image


def prepare_pil_image(image: Image.Image, input_config: dict[str, Any]) -> Image.Image:
    image = image.convert("RGB")
    width = int(input_config["width"])
    height = int(input_config["height"])
    if input_config["resizeMode"] == "center-crop":
        scale = max(width / image.width, height / image.height)
        resized = image.resize(
            (max(width, round(image.width * scale)), max(height, round(image.height * scale)))
        )
        left = max(0, (resized.width - width) // 2)
        top = max(0, (resized.height - height) // 2)
        return resized.crop((left, top, left + width, top + height))
    return image.resize((width, height))


def preprocess_for_torch(image: Image.Image, input_config: dict[str, Any], device: str):
    import torch

    prepared = prepare_pil_image(image, input_config)
    width = int(input_config["width"])
    height = int(input_config["height"])
    raw = torch.frombuffer(bytearray(prepared.tobytes()), dtype=torch.uint8)
    tensor = raw.view(height, width, 3).permute(2, 0, 1).unsqueeze(0).float() / 255.0
    mean = torch.tensor(input_config["mean"], dtype=torch.float32).view(1, 3, 1, 1)
    std = torch.tensor(input_config["std"], dtype=torch.float32).view(1, 3, 1, 1)
    return ((tensor - mean) / std).to(device)
