from pydantic import BaseModel, ConfigDict, Field


class ModelInfo(BaseModel):
    model_config = ConfigDict(extra="forbid")

    name: str
    version: str
    backend: str


class PredictionItem(BaseModel):
    model_config = ConfigDict(extra="forbid")

    class_name: str = Field(serialization_alias="className")
    disease_code: str | None = Field(serialization_alias="diseaseCode")
    confidence: float = Field(ge=0, le=1)


class ImageQuality(BaseModel):
    model_config = ConfigDict(extra="forbid")

    acceptable: bool
    width: int = Field(gt=0)
    height: int = Field(gt=0)
    brightness: float = Field(ge=0, le=255)
    sharpness: float = Field(ge=0)
    reasons: list[str]


class DiseasePredictionResponse(BaseModel):
    model_config = ConfigDict(extra="forbid")

    model: ModelInfo
    crop_code: str = Field(serialization_alias="cropCode")
    predicted_class: str = Field(serialization_alias="predictedClass")
    disease_code: str | None = Field(serialization_alias="diseaseCode")
    disease_name: str | None = Field(serialization_alias="diseaseName")
    is_healthy: bool = Field(serialization_alias="isHealthy")
    confidence: float = Field(ge=0, le=1)
    top_predictions: list[PredictionItem] = Field(serialization_alias="topPredictions")
    image_quality: ImageQuality = Field(serialization_alias="imageQuality")
