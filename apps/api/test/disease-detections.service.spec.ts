import { ConfigService } from '@nestjs/config';
import { DiseaseDetectionStatus } from '@prisma/client';
import { DiseaseDetectionsService } from '../src/modules/disease-detections/disease-detections.service';

const context = {
  userId: '10000000-0000-4000-8000-000000000001',
  organizationId: '20000000-0000-4000-8000-000000000001',
  memberId: '30000000-0000-4000-8000-000000000001',
  roles: [],
  permissions: [],
};
const file = {
  buffer: Buffer.from('image'),
  mimetype: 'image/png',
  originalname: 'leaf.png',
  size: 5,
};

describe('DiseaseDetectionsService', () => {
  const cycle = {
    id: '40000000-0000-4000-8000-000000000001',
    status: 'ACTIVE',
    crop: { id: 'crop-1', code: 'TOMATO', name: 'Tomato' },
    farm: { id: 'farm-1' },
    field: { id: 'field-1' },
  };
  const prisma = {
    cropCycle: { findFirst: jest.fn() },
    diseaseDetection: {
      create: jest.fn(),
      update: jest.fn(),
      findFirst: jest.fn(),
      findMany: jest.fn(),
      count: jest.fn(),
      updateMany: jest.fn(),
    },
    diseaseKnowledge: { findFirst: jest.fn() },
  };
  const storage = {
    validate: jest.fn(),
    store: jest.fn(),
    read: jest.fn(),
    remove: jest.fn(),
  };
  const ai = { predict: jest.fn(), supportsCrop: jest.fn() };
  const audit = { record: jest.fn() };
  let service: DiseaseDetectionsService;

  beforeEach(() => {
    jest.clearAllMocks();
    prisma.cropCycle.findFirst.mockResolvedValue(cycle);
    storage.validate.mockReturnValue({
      mimeType: 'image/png',
      sizeBytes: 5,
      width: 320,
      height: 320,
    });
    storage.store.mockResolvedValue(`${context.organizationId}/scan.png`);
    ai.supportsCrop.mockResolvedValue(true);
    prisma.diseaseDetection.create.mockResolvedValue({ id: 'scan-1', status: 'UPLOADED' });
    prisma.diseaseDetection.update.mockImplementation(
      ({ data }: { data: Record<string, unknown> }) =>
        Promise.resolve({
          id: 'scan-1',
          diseaseCode: data.diseaseCode ?? null,
          confidence: data.confidence ?? null,
          ...data,
        }),
    );
    prisma.diseaseKnowledge.findFirst.mockResolvedValue({
      id: 'knowledge-1',
      name: 'Early blight',
    });
    ai.predict.mockResolvedValue({
      model: { name: 'test-model', version: '1', backend: 'mock' },
      cropCode: 'TOMATO',
      predictedClass: 'Tomato___Early_blight',
      diseaseCode: 'TOMATO_EARLY_BLIGHT',
      diseaseName: 'Early blight',
      isHealthy: false,
      confidence: 0.88,
      topPredictions: [
        {
          className: 'Tomato___Early_blight',
          diseaseCode: 'TOMATO_EARLY_BLIGHT',
          confidence: 0.88,
        },
      ],
      imageQuality: {
        acceptable: true,
        width: 320,
        height: 320,
        brightness: 100,
        sharpness: 20,
        reasons: [],
      },
    });
    service = new DiseaseDetectionsService(
      prisma as never,
      new ConfigService({ disease: { confidenceThreshold: 0.7, supportedCropCodes: ['TOMATO'] } }),
      storage as never,
      ai as never,
      audit as never,
    );
  });

  it('persists a confident model result with model provenance and reviewed knowledge', async () => {
    const result = await service.create(context, cycle.id, file);

    expect(result.status).toBe(DiseaseDetectionStatus.COMPLETED);
    expect(prisma.diseaseDetection.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          organizationId: context.organizationId,
          cropCycleId: cycle.id,
        }),
        select: expect.not.objectContaining({ storageKey: true }),
      }),
    );
    expect(prisma.diseaseKnowledge.findFirst).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({ diseaseCode: 'TOMATO_EARLY_BLIGHT' }),
      }),
    );
    expect(prisma.diseaseDetection.update).toHaveBeenLastCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          diseaseCode: 'TOMATO_EARLY_BLIGHT',
          knowledge: { connect: { id: 'knowledge-1' } },
          modelName: 'test-model',
        }),
      }),
    );
    expect(audit.record).toHaveBeenCalled();
  });

  it('keeps a low-confidence result explicitly uncertain', async () => {
    ai.predict.mockResolvedValueOnce({
      ...(await ai.predict()),
      confidence: 0.45,
    });

    const result = await service.create(context, cycle.id, file);

    expect(result.status).toBe(DiseaseDetectionStatus.COMPLETED);
    expect(result.diseaseCode).toBeNull();
    expect(result.failureCode).toBe('DISEASE_PREDICTION_LOW_CONFIDENCE');
    expect(prisma.diseaseKnowledge.findFirst).not.toHaveBeenCalled();
  });

  it('rejects and safely persists a crop-mismatched model response', async () => {
    ai.predict.mockResolvedValueOnce({
      ...(await ai.predict()),
      cropCode: 'POTATO',
    });

    await expect(service.create(context, cycle.id, file)).rejects.toMatchObject({
      response: expect.objectContaining({ code: 'DISEASE_CROP_MISMATCH' }),
    });
    expect(prisma.diseaseDetection.update).toHaveBeenLastCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          status: DiseaseDetectionStatus.REJECTED,
          failureCode: 'DISEASE_CROP_MISMATCH',
        }),
      }),
    );
  });

  it('rejects unsupported crops before storing an image', async () => {
    prisma.cropCycle.findFirst.mockResolvedValueOnce({
      ...cycle,
      crop: { id: 'crop-2', code: 'WHEAT', name: 'Wheat' },
    });

    await expect(service.create(context, cycle.id, file)).rejects.toMatchObject({
      response: expect.objectContaining({ code: 'DISEASE_CROP_UNSUPPORTED' }),
    });
    expect(storage.validate).not.toHaveBeenCalled();
    expect(storage.store).not.toHaveBeenCalled();
  });

  it('rejects non-active crop cycles', async () => {
    prisma.cropCycle.findFirst.mockResolvedValueOnce({ ...cycle, status: 'PLANNED' });

    await expect(service.create(context, cycle.id, file)).rejects.toMatchObject({
      response: expect.objectContaining({ code: 'DISEASE_CROP_CYCLE_NOT_ACTIVE' }),
    });
  });

  it('scopes detail access to the authenticated organization', async () => {
    prisma.diseaseDetection.findFirst.mockResolvedValueOnce(null);

    await expect(service.get(context, 'scan-elsewhere')).rejects.toMatchObject({
      response: expect.objectContaining({ code: 'DISEASE_DETECTION_NOT_FOUND' }),
    });
    expect(prisma.diseaseDetection.findFirst).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          id: 'scan-elsewhere',
          organizationId: context.organizationId,
          deletedAt: null,
        }),
      }),
    );
  });
});
