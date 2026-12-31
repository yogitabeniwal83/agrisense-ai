import { INestApplication, ValidationPipe } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { DiseaseDetectionsController } from '../src/modules/disease-detections/disease-detections.controller';
import { DiseaseDetectionsService } from '../src/modules/disease-detections/disease-detections.service';

describe('DiseaseDetectionsController', () => {
  const detections = {
    list: jest.fn(),
    get: jest.fn(),
    image: jest.fn(),
    archive: jest.fn(),
    create: jest.fn(),
  };
  let app: INestApplication;

  beforeAll(async () => {
    const module = await Test.createTestingModule({
      controllers: [DiseaseDetectionsController],
      providers: [{ provide: DiseaseDetectionsService, useValue: detections }],
    }).compile();
    app = module.createNestApplication();
    app.setGlobalPrefix('api/v1');
    app.useGlobalPipes(new ValidationPipe({ transform: true, whitelist: true }));
    await app.init();
  });

  beforeEach(() => jest.clearAllMocks());
  afterAll(async () => app.close());

  it.each([
    ['GET', '/api/v1/disease-detections/not-a-uuid', 'get'],
    ['GET', '/api/v1/disease-detections/not-a-uuid/image', 'image'],
    ['DELETE', '/api/v1/disease-detections/not-a-uuid', 'archive'],
  ] as const)(
    'rejects malformed UUIDs for %s %s before the service',
    async (method, path, name) => {
      const response =
        method === 'GET'
          ? await request(app.getHttpServer()).get(path)
          : await request(app.getHttpServer()).delete(path);
      expect(response.status).toBe(400);
      expect(detections[name]).not.toHaveBeenCalled();
    },
  );
});
