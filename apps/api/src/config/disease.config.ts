import { registerAs } from '@nestjs/config';

export default registerAs('disease', () => ({
  aiServiceUrl: process.env.AI_SERVICE_URL ?? 'http://localhost:8000',
  aiInternalToken: process.env.AI_INTERNAL_TOKEN?.trim() ?? '',
  requestTimeoutMs: number('DISEASE_AI_TIMEOUT_MS', 15_000),
  maxImageBytes: number('DISEASE_MAX_IMAGE_BYTES', 8 * 1024 * 1024),
  storagePath: process.env.DISEASE_STORAGE_PATH ?? '.data/disease-images',
  confidenceThreshold: decimal('DISEASE_CONFIDENCE_THRESHOLD', 0.7),
  supportedCropCodes: (process.env.DISEASE_SUPPORTED_CROPS ?? 'TOMATO,POTATO')
    .split(',')
    .map((value) => value.trim().toUpperCase())
    .filter(Boolean),
}));

function number(name: string, fallback: number) {
  const value = Number(process.env[name] ?? fallback);
  return Number.isFinite(value) && value > 0 ? value : fallback;
}

function decimal(name: string, fallback: number) {
  const value = Number(process.env[name] ?? fallback);
  return Number.isFinite(value) && value >= 0 && value <= 1 ? value : fallback;
}
