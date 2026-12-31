from io import BytesIO

from PIL import Image, ImageFilter, ImageOps, ImageStat, UnidentifiedImageError


class InvalidImageError(ValueError):
    pass


def decode_image(content: bytes) -> Image.Image:
    try:
        with Image.open(BytesIO(content)) as source:
            source.verify()
        with Image.open(BytesIO(content)) as source:
            return ImageOps.exif_transpose(source).convert("RGB")
    except (UnidentifiedImageError, OSError, ValueError) as error:
        raise InvalidImageError("The uploaded file is not a decodable image") from error


def image_quality(image: Image.Image) -> dict[str, object]:
    grayscale = image.convert("L")
    brightness = float(ImageStat.Stat(grayscale).mean[0])
    edge_stat = ImageStat.Stat(grayscale.filter(ImageFilter.FIND_EDGES))
    sharpness = float(edge_stat.var[0])
    reasons: list[str] = []
    if image.width < 224 or image.height < 224:
        reasons.append("image resolution is below 224×224")
    if brightness < 20:
        reasons.append("image is too dark")
    if brightness > 240:
        reasons.append("image is overexposed")
    if sharpness < 4:
        reasons.append("image appears blurred or lacks leaf detail")
    return {
        "acceptable": not reasons,
        "width": image.width,
        "height": image.height,
        "brightness": round(brightness, 2),
        "sharpness": round(sharpness, 2),
        "reasons": reasons,
    }
