import { HttpStatus, Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import {
  CropCycleStatus,
  DiseaseDetectionStatus,
  DiseaseKnowledgeStatus,
  Prisma,
} from '@prisma/client';
import { basename } from 'node:path';
import { ApiException } from '../../common/exceptions/api.exception';
import type { AuthContext } from '../../common/interfaces/auth-context.interface';
import { PrismaService } from '../../database/prisma/prisma.service';
import { AuditService } from '../audit/audit.service';
import { DiseaseAiClient } from './disease-ai.client';
import type { DiseaseDetectionQueryDto } from './dto/disease-detection.dto';
import {
  DiseaseImageStorageService,
  type DiseaseImageFile,
} from './storage/disease-image-storage.service';

const detectionSelect = {
  id: true,
  organizationId: true,
  farmId: true,
  fieldId: true,
  cropCycleId: true,
  cropId: true,
  status: true,
  originalFileName: true,
  mimeType: true,
  sizeBytes: true,
  imageWidth: true,
  imageHeight: true,
  predictedClass: true,
  diseaseCode: true,
  diseaseName: true,
  confidence: true,
  isHealthy: true,
  topPredictions: true,
  imageQuality: true,
  modelName: true,
  modelVersion: true,
  failureCode: true,
  failureMessage: true,
  analyzedAt: true,
  createdAt: true,
  updatedAt: true,
  farm: { select: { id: true, name: true } },
  field: { select: { id: true, name: true } },
  cropCycle: { select: { id: true, name: true, status: true } },
  crop: { select: { id: true, code: true, name: true } },
  knowledge: {
    select: {
      diseaseCode: true,
      name: true,
      summary: true,
      symptoms: true,
      prevention: true,
      nextSteps: true,
      version: true,
      reviewedAt: true,
    },
  },
} satisfies Prisma.DiseaseDetectionSelect;

@Injectable()
export class DiseaseDetectionsService {
  private readonly threshold: number;
  private readonly supportedCrops: Set<string>;

  constructor(
    private readonly prisma: PrismaService,
    private readonly config: ConfigService,
    private readonly storage: DiseaseImageStorageService,
    private readonly ai: DiseaseAiClient,
    private readonly audit: AuditService,
  ) {
    this.threshold = config.get<number>('disease.confidenceThreshold') ?? 0.7;
    this.supportedCrops = new Set(
      config.get<string[]>('disease.supportedCropCodes') ?? ['TOMATO', 'POTATO'],
    );
  }

  async create(context: AuthContext, cropCycleId: string, file?: DiseaseImageFile) {
    const cycle = await this.prisma.cropCycle.findFirst({
      where: { id: cropCycleId, organizationId: context.organizationId, deletedAt: null },
      include: {
        crop: { select: { id: true, code: true, name: true } },
        farm: { select: { id: true } },
        field: { select: { id: true } },
      },
    });
    if (!cycle)
      throw new ApiException(
        'Crop cycle was not found',
        'DISEASE_CROP_CYCLE_NOT_FOUND',
        HttpStatus.NOT_FOUND,
      );
    if (cycle.status !== CropCycleStatus.ACTIVE)
      throw new ApiException(
        'Disease scans can only be attached to an active crop cycle',
        'DISEASE_CROP_CYCLE_NOT_ACTIVE',
        HttpStatus.CONFLICT,
      );
    if (!this.supportedCrops.has(cycle.crop.code))
      throw new ApiException(
        `${cycle.crop.name} is not supported by the currently deployed disease model`,
        'DISEASE_CROP_UNSUPPORTED',
        HttpStatus.UNPROCESSABLE_ENTITY,
      );
    const deployedModelSupport = await this.ai.supportsCrop(cycle.crop.code);
    if (deployedModelSupport === false)
      throw new ApiException(
        `${cycle.crop.name} is not supported by the deployed disease model`,
        'DISEASE_CROP_UNSUPPORTED',
        HttpStatus.UNPROCESSABLE_ENTITY,
      );

    const metadata = this.storage.validate(file);
    const storageKey = await this.storage.store(context.organizationId, file!);
    let scan;
    try {
      scan = await this.prisma.diseaseDetection.create({
        data: {
          organizationId: context.organizationId,
          farmId: cycle.farm.id,
          fieldId: cycle.field.id,
          cropCycleId: cycle.id,
          cropId: cycle.crop.id,
          createdByUserId: context.userId,
          status: DiseaseDetectionStatus.UPLOADED,
          storageKey,
          originalFileName: basename(file!.originalname).slice(0, 255),
          mimeType: metadata.mimeType,
          sizeBytes: metadata.sizeBytes,
          imageWidth: metadata.width,
          imageHeight: metadata.height,
        },
        select: detectionSelect,
      });
    } catch (error) {
      await this.storage.remove(storageKey);
      throw error;
    }
    await this.audit.record({
      action: 'DISEASE_DETECTION_CREATED',
      entityType: 'DiseaseDetection',
      entityId: scan.id,
      organizationId: context.organizationId,
      actorUserId: context.userId,
      metadata: { cropCycleId: cycle.id, cropCode: cycle.crop.code },
    });

    scan = await this.prisma.diseaseDetection.update({
      where: { id: scan.id },
      data: { status: DiseaseDetectionStatus.PROCESSING },
      select: detectionSelect,
    });

    try {
      const prediction = await this.ai.predict(file!, cycle.crop.code);
      if (prediction.cropCode !== cycle.crop.code)
        throw new ApiException(
          'The image does not match the crop selected for this scan',
          'DISEASE_CROP_MISMATCH',
          HttpStatus.UNPROCESSABLE_ENTITY,
        );
      if (!prediction.imageQuality.acceptable) {
        return this.finish(context, scan.id, {
          status: DiseaseDetectionStatus.REJECTED,
          failureCode: 'DISEASE_IMAGE_QUALITY_LOW',
          failureMessage: safeQualityMessage(prediction.imageQuality.reasons),
          imageQuality: prediction.imageQuality as unknown as Prisma.InputJsonValue,
          modelName: prediction.model.name,
          modelVersion: prediction.model.version,
          analyzedAt: new Date(),
        });
      }

      const confident = prediction.confidence >= this.threshold;
      const knowledge =
        confident && prediction.diseaseCode
          ? await this.prisma.diseaseKnowledge.findFirst({
              where: {
                cropId: cycle.crop.id,
                diseaseCode: prediction.diseaseCode,
                status: DiseaseKnowledgeStatus.ACTIVE,
              },
              orderBy: { version: 'desc' },
            })
          : null;
      return this.finish(context, scan.id, {
        status: DiseaseDetectionStatus.COMPLETED,
        predictedClass: prediction.predictedClass,
        diseaseCode: confident ? prediction.diseaseCode : null,
        diseaseName: confident ? (knowledge?.name ?? prediction.diseaseName) : null,
        knowledge: knowledge ? { connect: { id: knowledge.id } } : undefined,
        confidence: new Prisma.Decimal(prediction.confidence),
        isHealthy: confident ? prediction.isHealthy : null,
        topPredictions: prediction.topPredictions as unknown as Prisma.InputJsonValue,
        imageQuality: prediction.imageQuality as unknown as Prisma.InputJsonValue,
        modelName: prediction.model.name,
        modelVersion: prediction.model.version,
        failureCode: confident ? null : 'DISEASE_PREDICTION_LOW_CONFIDENCE',
        failureMessage: confident
          ? null
          : 'The image did not produce a confident result. Retake a clear close-up or consult a local expert.',
        analyzedAt: new Date(),
      });
    } catch (error) {
      const response = error instanceof ApiException ? error.getResponse() : null;
      const details = typeof response === 'object' && response ? response : {};
      await this.finish(context, scan.id, {
        status:
          error instanceof ApiException && error.getStatus() < 500
            ? DiseaseDetectionStatus.REJECTED
            : DiseaseDetectionStatus.FAILED,
        failureCode:
          'code' in details && typeof details.code === 'string'
            ? details.code
            : 'DISEASE_AI_UNAVAILABLE',
        failureMessage:
          'message' in details && typeof details.message === 'string'
            ? details.message
            : 'Disease analysis is temporarily unavailable. Please try again later.',
        analyzedAt: new Date(),
      });
      if (error instanceof ApiException) throw error;
      throw new ApiException(
        'Disease analysis is temporarily unavailable. Your scan was saved; please try again later.',
        'DISEASE_AI_UNAVAILABLE',
        HttpStatus.SERVICE_UNAVAILABLE,
      );
    }
  }

  async list(context: AuthContext, query: DiseaseDetectionQueryDto) {
    const where: Prisma.DiseaseDetectionWhereInput = {
      organizationId: context.organizationId,
      deletedAt: null,
      farmId: query.farmId,
      fieldId: query.fieldId,
      cropCycleId: query.cropCycleId,
      status: query.status,
    };
    const skip = (query.page - 1) * query.limit;
    const [items, total] = await Promise.all([
      this.prisma.diseaseDetection.findMany({
        where,
        select: detectionSelect,
        orderBy: { createdAt: 'desc' },
        skip,
        take: query.limit,
      }),
      this.prisma.diseaseDetection.count({ where }),
    ]);
    return {
      items,
      pagination: {
        page: query.page,
        limit: query.limit,
        total,
        totalPages: Math.ceil(total / query.limit),
      },
    };
  }

  async get(context: AuthContext, id: string) {
    const scan = await this.prisma.diseaseDetection.findFirst({
      where: { id, organizationId: context.organizationId, deletedAt: null },
      select: detectionSelect,
    });
    if (!scan) this.notFound();
    return scan;
  }

  async image(context: AuthContext, id: string) {
    const scan = await this.prisma.diseaseDetection.findFirst({
      where: { id, organizationId: context.organizationId, deletedAt: null },
      select: { storageKey: true, mimeType: true },
    });
    if (!scan) this.notFound();
    try {
      return { content: await this.storage.read(scan.storageKey), mimeType: scan.mimeType };
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error;
      this.notFound();
    }
  }

  async archive(context: AuthContext, id: string) {
    const result = await this.prisma.diseaseDetection.updateMany({
      where: { id, organizationId: context.organizationId, deletedAt: null },
      data: { deletedAt: new Date() },
    });
    if (!result.count) this.notFound();
    await this.audit.record({
      action: 'DISEASE_DETECTION_ARCHIVED',
      entityType: 'DiseaseDetection',
      entityId: id,
      organizationId: context.organizationId,
      actorUserId: context.userId,
    });
  }

  private async finish(context: AuthContext, id: string, data: Prisma.DiseaseDetectionUpdateInput) {
    const scan = await this.prisma.diseaseDetection.update({
      where: { id },
      data,
      select: detectionSelect,
    });
    await this.audit.record({
      action: `DISEASE_DETECTION_${scan.status}`,
      entityType: 'DiseaseDetection',
      entityId: id,
      organizationId: context.organizationId,
      actorUserId: context.userId,
      metadata: { diseaseCode: scan.diseaseCode, confidence: scan.confidence?.toString() },
    });
    return scan;
  }

  private notFound(): never {
    throw new ApiException(
      'Disease detection was not found',
      'DISEASE_DETECTION_NOT_FOUND',
      HttpStatus.NOT_FOUND,
    );
  }
}

function safeQualityMessage(reasons: string[]) {
  if (!reasons.length) return 'The image quality is not sufficient for analysis.';
  return `Retake the image before analysis: ${reasons.slice(0, 3).join('; ')}.`;
}
