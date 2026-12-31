import { HttpStatus, Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { ApiException } from '../../common/exceptions/api.exception';
import type { DiseaseImageFile } from './storage/disease-image-storage.service';

export interface DiseasePrediction {
  model: { name: string; version: string; backend: string };
  cropCode: string;
  predictedClass: string;
  diseaseCode: string | null;
  diseaseName: string | null;
  isHealthy: boolean;
  confidence: number;
  topPredictions: Array<{
    className: string;
    diseaseCode: string | null;
    confidence: number;
  }>;
  imageQuality: {
    acceptable: boolean;
    width: number;
    height: number;
    brightness: number;
    sharpness: number;
    reasons: string[];
  };
}

@Injectable()
export class DiseaseAiClient {
  private readonly logger = new Logger(DiseaseAiClient.name);
  private readonly baseUrl: string;
  private readonly token: string;
  private readonly timeoutMs: number;

  constructor(config: ConfigService) {
    this.baseUrl = (config.get<string>('disease.aiServiceUrl') ?? 'http://localhost:8000').replace(
      /\/$/,
      '',
    );
    this.token = (config.get<string>('disease.aiInternalToken') ?? '').trim();
    this.timeoutMs = config.get<number>('disease.requestTimeoutMs') ?? 15_000;
  }

  async supportsCrop(cropCode: string): Promise<boolean | null> {
    try {
      const response = await fetch(`${this.baseUrl}/ready`, {
        signal: AbortSignal.timeout(Math.min(this.timeoutMs, 5_000)),
      });
      if (!response.ok) return null;
      const payload = (await response.json()) as unknown;
      if (!isRecord(payload) || !Array.isArray(payload.supportedCrops)) return null;
      return payload.supportedCrops.some(
        (supported) => typeof supported === 'string' && supported.toUpperCase() === cropCode,
      );
    } catch {
      return null;
    }
  }

  async predict(file: DiseaseImageFile, cropCode: string): Promise<DiseasePrediction> {
    let lastError: unknown;
    for (let attempt = 0; attempt < 2; attempt += 1) {
      try {
        return await this.request(file, cropCode);
      } catch (error) {
        if (error instanceof ApiException) throw error;
        lastError = error;
        if (attempt === 1) break;
      }
    }
    this.logger.error(
      `Disease inference unavailable: ${lastError instanceof Error ? lastError.message : String(lastError)}`,
    );
    throw new ApiException(
      'Disease analysis is temporarily unavailable. Your scan was saved; please try again later.',
      'DISEASE_AI_UNAVAILABLE',
      HttpStatus.SERVICE_UNAVAILABLE,
    );
  }

  private async request(file: DiseaseImageFile, cropCode: string) {
    const headers = this.authorizationHeaders();
    const form = new FormData();
    form.append('crop_code', cropCode);
    form.append(
      'image',
      new Blob([new Uint8Array(file.buffer)], { type: file.mimetype }),
      safeName(file.originalname),
    );
    const response = await fetch(`${this.baseUrl}/api/v1/disease/predict`, {
      method: 'POST',
      body: form,
      headers,
      signal: AbortSignal.timeout(this.timeoutMs),
    });
    if (!response.ok) {
      const payload = (await response.json().catch(() => null)) as {
        detail?: { code?: string; message?: string } | string;
      } | null;
      const detail = payload?.detail;
      const code = typeof detail === 'object' ? detail.code : undefined;
      const message = typeof detail === 'object' ? detail.message : undefined;
      if (response.status === 400 || response.status === 415 || response.status === 422)
        throw new ApiException(
          message ?? 'The image could not be analyzed',
          code ?? 'DISEASE_IMAGE_INVALID',
          HttpStatus.BAD_REQUEST,
        );
      if (response.status === 401 || response.status === 403)
        throw new ApiException(
          'Internal disease service authentication failed',
          'DISEASE_AI_AUTH_FAILED',
          HttpStatus.SERVICE_UNAVAILABLE,
        );
      if (response.status >= 500) throw new Error(`AI service returned ${response.status}`);
      throw new ApiException(
        'Disease analysis request was rejected',
        code ?? 'DISEASE_AI_UNAVAILABLE',
        HttpStatus.SERVICE_UNAVAILABLE,
      );
    }
    return validatePrediction(await response.json());
  }

  private authorizationHeaders() {
    if (!this.token)
      throw new ApiException(
        'Internal disease service authentication is not configured',
        'DISEASE_AI_AUTH_UNCONFIGURED',
        HttpStatus.SERVICE_UNAVAILABLE,
      );
    return { Authorization: `Bearer ${this.token}` };
  }
}

function validatePrediction(value: unknown): DiseasePrediction {
  if (!isRecord(value) || !isRecord(value.model) || !isRecord(value.imageQuality))
    throw new Error('AI service returned an invalid response envelope');
  if (
    typeof value.cropCode !== 'string' ||
    typeof value.predictedClass !== 'string' ||
    typeof value.isHealthy !== 'boolean' ||
    !probability(value.confidence) ||
    typeof value.model.name !== 'string' ||
    typeof value.model.version !== 'string' ||
    typeof value.model.backend !== 'string' ||
    typeof value.imageQuality.acceptable !== 'boolean' ||
    typeof value.imageQuality.width !== 'number' ||
    typeof value.imageQuality.height !== 'number' ||
    typeof value.imageQuality.brightness !== 'number' ||
    typeof value.imageQuality.sharpness !== 'number' ||
    !Array.isArray(value.imageQuality.reasons) ||
    !value.imageQuality.reasons.every((reason) => typeof reason === 'string') ||
    !Array.isArray(value.topPredictions)
  )
    throw new Error('AI service returned invalid disease prediction fields');
  for (const item of value.topPredictions) {
    if (
      !isRecord(item) ||
      typeof item.className !== 'string' ||
      !(item.diseaseCode === null || typeof item.diseaseCode === 'string') ||
      !probability(item.confidence)
    )
      throw new Error('AI service returned an invalid top prediction');
  }
  if (
    !(value.diseaseCode === null || typeof value.diseaseCode === 'string') ||
    !(value.diseaseName === null || typeof value.diseaseName === 'string')
  )
    throw new Error('AI service returned invalid disease metadata');
  return value as unknown as DiseasePrediction;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null;
}

function probability(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value) && value >= 0 && value <= 1;
}

function safeName(value: string) {
  return value.replace(/[^a-zA-Z0-9._-]/g, '_').slice(0, 120) || 'leaf-image';
}
