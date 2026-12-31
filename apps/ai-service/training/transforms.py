from training.config import TrainingConfig


def build_transforms(config: TrainingConfig):
    from torchvision import transforms
    from torchvision.transforms import InterpolationMode

    normalize = transforms.Normalize(mean=config.mean, std=config.std)
    train = transforms.Compose(
        [
            transforms.RandomResizedCrop(
                (config.image_height, config.image_width),
                scale=(0.8, 1.0),
                interpolation=InterpolationMode.BILINEAR,
            ),
            transforms.RandomHorizontalFlip(),
            transforms.RandomRotation(12),
            transforms.ColorJitter(brightness=0.15, contrast=0.15, saturation=0.1),
            transforms.ToTensor(),
            normalize,
        ]
    )
    if config.resize_mode == "center-crop":
        evaluation_resize = [
            transforms.Resize(
                max(config.image_width, config.image_height),
                interpolation=InterpolationMode.BILINEAR,
            ),
            transforms.CenterCrop((config.image_height, config.image_width)),
        ]
    else:
        evaluation_resize = [
            transforms.Resize(
                (config.image_height, config.image_width),
                interpolation=InterpolationMode.BILINEAR,
            )
        ]
    evaluation = transforms.Compose(
        [*evaluation_resize, transforms.ToTensor(), normalize]
    )
    return train, evaluation
