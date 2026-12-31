import { ValidationPipe, type INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { Prisma } from '@prisma/client';
import cookieParser from 'cookie-parser';
import request from 'supertest';
import { AppModule } from '../src/app.module';
import { ApiExceptionFilter } from '../src/common/filters/api-exception.filter';
import { PrismaService } from '../src/database/prisma/prisma.service';
import { CropCyclesService } from '../src/modules/crop-cycles/crop-cycles.service';
import { EmailService } from '../src/modules/email/email.service';

jest.setTimeout(60_000);

describe('Crop lifecycle integration', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let ownerToken: string;
  let otherToken: string;
  let staffToken: string;
  let organizationId: string;
  let otherOrganizationId: string;
  let farmId: string;
  let fieldId: string;
  let concurrencyFieldId: string;
  let wheatId: string;
  let wheatVarietyId: string;
  let activeCycleId: string;
  let cropWithoutStagesId: string;
  const stamp = `${Date.now()}-${Math.random().toString(36).slice(2)}`;
  const emails = [
    `crop-owner-${stamp}@example.test`,
    `crop-other-${stamp}@example.test`,
    `crop-staff-${stamp}@example.test`,
  ];

  beforeAll(async () => {
    process.env.NODE_ENV = 'test';
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(EmailService)
      .useValue({ sendOrganizationInvitation: jest.fn().mockResolvedValue(undefined) })
      .compile();
    app = moduleRef.createNestApplication();
    app.setGlobalPrefix('api/v1');
    app.use(cookieParser());
    app.useGlobalFilters(new ApiExceptionFilter());
    app.useGlobalPipes(
      new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true, transform: true }),
    );
    await app.init();
    prisma = app.get(PrismaService);

    const owner = await register(emails[0]!, `Crop Farm ${stamp}`);
    ownerToken = owner.body.data.accessToken;
    organizationId = owner.body.data.organization.id;
    const other = await register(emails[1]!, `Other Crop Farm ${stamp}`);
    otherToken = other.body.data.accessToken;
    otherOrganizationId = other.body.data.organization.id;

    farmId = (
      await request(app.getHttpServer())
        .post('/api/v1/farms')
        .set('Authorization', `Bearer ${ownerToken}`)
        .send({ name: 'Crop Test Farm', totalArea: '20', areaUnit: 'ACRE', state: 'Haryana' })
        .expect(201)
    ).body.data.id;
    fieldId = await createField('Lifecycle Field', '10');
    concurrencyFieldId = await createField('Concurrency Field', '10');
  });

  afterAll(async () => {
    try {
      const users = await prisma.user.findMany({
        where: { email: { in: emails } },
        select: { id: true },
      });
      const userIds = users.map(({ id }) => id);
      const discoveredOrganizations = await prisma.organization.findMany({
        where: { createdByUserId: { in: userIds } },
        select: { id: true },
      });
      const organizations = [
        organizationId,
        otherOrganizationId,
        ...discoveredOrganizations.map(({ id }) => id),
      ].filter((id, index, values): id is string => Boolean(id) && values.indexOf(id) === index);
      const members = await prisma.organizationMember.findMany({
        where: { organizationId: { in: organizations } },
        select: { id: true },
      });
      await prisma.auditLog.deleteMany({
        where: {
          OR: [{ organizationId: { in: organizations } }, { actorUserId: { in: userIds } }],
        },
      });
      await prisma.financialAttachment.deleteMany({
        where: { organizationId: { in: organizations } },
      });
      await prisma.financialTransaction.deleteMany({
        where: { organizationId: { in: organizations } },
      });
      await prisma.cropActivity.deleteMany({ where: { organizationId: { in: organizations } } });
      await prisma.cropCycleStage.deleteMany({ where: { organizationId: { in: organizations } } });
      await prisma.cropCycle.deleteMany({ where: { organizationId: { in: organizations } } });
      await prisma.organizationInvitation.deleteMany({
        where: { organizationId: { in: organizations } },
      });
      await prisma.refreshToken.deleteMany({ where: { userId: { in: userIds } } });
      await prisma.farmerProfile.deleteMany({ where: { userId: { in: userIds } } });
      await prisma.memberRole.deleteMany({
        where: { memberId: { in: members.map(({ id }) => id) } },
      });
      await prisma.organizationMember.deleteMany({
        where: { organizationId: { in: organizations } },
      });
      await prisma.field.deleteMany({ where: { organizationId: { in: organizations } } });
      await prisma.farm.deleteMany({ where: { organizationId: { in: organizations } } });
      await prisma.organization.deleteMany({ where: { id: { in: organizations } } });
      await prisma.user.deleteMany({ where: { id: { in: userIds } } });
      if (cropWithoutStagesId) {
        await prisma.crop.delete({ where: { id: cropWithoutStagesId } });
      }
    } finally {
      await app?.close();
    }
  });

  it('returns crop master data and only varieties belonging to that crop', async () => {
    const crops = await request(app.getHttpServer())
      .get('/api/v1/crops?limit=100')
      .set('Authorization', `Bearer ${ownerToken}`)
      .expect(200);
    const wheat = crops.body.data.items.find((crop: { code: string }) => crop.code === 'WHEAT');
    expect(wheat).toBeDefined();
    wheatId = wheat.id;
    const varieties = await request(app.getHttpServer())
      .get(`/api/v1/crops/${wheatId}/varieties`)
      .set('Authorization', `Bearer ${ownerToken}`)
      .expect(200);
    expect(varieties.body.data).toEqual(
      expect.arrayContaining([expect.objectContaining({ cropId: wheatId, code: 'HD-2967' })]),
    );
    wheatVarietyId = varieties.body.data[0].id;

    const mustard = crops.body.data.items.find((crop: { code: string }) => crop.code === 'MUSTARD');
    const mustardVarieties = await request(app.getHttpServer())
      .get(`/api/v1/crops/${mustard.id}/varieties`)
      .set('Authorization', `Bearer ${ownerToken}`)
      .expect(200);
    expect(mustardVarieties.body.data).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ cropId: mustard.id, code: 'PUSA-BOLD', name: 'Pusa Bold' }),
      ]),
    );
    const mustardStages = await request(app.getHttpServer())
      .get(`/api/v1/crops/${mustard.id}/stages`)
      .set('Authorization', `Bearer ${ownerToken}`)
      .expect(200);
    expect(mustardStages.body.data).toHaveLength(8);
    expect(
      mustardStages.body.data.map(
        ({ code, name, sequence }: { code: string; name: string; sequence: number }) => ({
          code,
          name,
          sequence,
        }),
      ),
    ).toEqual([
      { code: 'SOWING', name: 'Sowing', sequence: 1 },
      { code: 'GERMINATION', name: 'Germination', sequence: 2 },
      { code: 'ESTABLISHMENT', name: 'Seedling / establishment', sequence: 3 },
      { code: 'VEGETATIVE', name: 'Vegetative growth', sequence: 4 },
      { code: 'FLOWERING', name: 'Flowering', sequence: 5 },
      { code: 'POD_DEVELOPMENT', name: 'Pod / siliqua development', sequence: 6 },
      { code: 'MATURITY', name: 'Maturity', sequence: 7 },
      { code: 'HARVEST', name: 'Harvest', sequence: 8 },
    ]);
    expect(
      mustardStages.body.data.every(
        (stage: { typicalStartDay: number | null; typicalEndDay: number | null }) =>
          stage.typicalStartDay === null && stage.typicalEndDay === null,
      ),
    ).toBe(true);
    expect(
      mustardStages.body.data.filter((stage: { isHarvestStage: boolean }) => stage.isHarvestStage),
    ).toEqual([expect.objectContaining({ code: 'HARVEST', sequence: 8 })]);
  });

  it('enforces overlapping allocation but permits non-overlapping historical seasons', async () => {
    await request(app.getHttpServer())
      .post(`/api/v1/fields/${fieldId}/crop-cycles`)
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({
        ...cycleBody('Missing expected yield unit', '6', '2026-11-10', '2027-04-10'),
        expectedYield: '20',
      })
      .expect(400)
      .expect(({ body }) => expect(body.code).toBe('EXPECTED_YIELD_UNIT_REQUIRED'));

    const first = await request(app.getHttpServer())
      .post(`/api/v1/fields/${fieldId}/crop-cycles`)
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({
        ...cycleBody('Wheat allocation', '6', '2026-11-10', '2027-04-10'),
        expectedYield: '20',
        expectedYieldUnit: 'QUINTAL',
      })
      .expect(201);
    expect(first.body.data).toEqual(
      expect.objectContaining({ expectedYield: '20', expectedYieldUnit: 'QUINTAL' }),
    );
    activeCycleId = first.body.data.id;

    const detail = await request(app.getHttpServer())
      .get(`/api/v1/crop-cycles/${activeCycleId}`)
      .set('Authorization', `Bearer ${ownerToken}`)
      .expect(200);
    expect(detail.body.data).toEqual(
      expect.objectContaining({ expectedYield: '20', expectedYieldUnit: 'QUINTAL' }),
    );

    await createCycle(fieldId, 'Over allocated mustard', '5', '2027-01-01', '2027-03-01', 422);
    await createCycle(fieldId, 'Future wheat', '10', '2027-06-01', '2027-10-01');
  });

  it('protects crop cycles from cross-tenant access', async () => {
    await request(app.getHttpServer())
      .get(`/api/v1/crop-cycles/${activeCycleId}`)
      .set('Authorization', `Bearer ${otherToken}`)
      .expect(404);
    await request(app.getHttpServer())
      .patch(`/api/v1/crop-cycles/${activeCycleId}`)
      .set('Authorization', `Bearer ${otherToken}`)
      .send({ notes: 'Cross tenant mutation' })
      .expect(404);
  });

  it('starts with the first configured stage and is idempotent', async () => {
    // Activation must precede the fixture's first observed stage on November 20.
    jest.useFakeTimers({
      now: new Date('2026-11-10T00:00:00Z'),
      doNotFake: [
        'nextTick', 'queueMicrotask', 'setImmediate', 'clearImmediate',
        'setTimeout', 'clearTimeout', 'setInterval', 'clearInterval', 'performance', 'hrtime',
      ],
    });
    const started = await Promise.resolve(
      request(app.getHttpServer())
        .post(`/api/v1/crop-cycles/${activeCycleId}/start`)
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({})
        .expect(201),
    ).finally(() => jest.useRealTimers());
    expect(started.body.data.status).toBe('ACTIVE');
    expect(started.body.data.currentStageDefinition).toEqual(
      expect.objectContaining({ cropId: wheatId, sequence: 1 }),
    );
    expect(started.body.data._count.stageHistory).toBe(1);

    const repeated = await request(app.getHttpServer())
      .post(`/api/v1/crop-cycles/${activeCycleId}/start`)
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({})
      .expect(201);
    expect(repeated.body.data.status).toBe('ACTIVE');
    expect(repeated.body.data.currentStageDefinition.id).toBe(
      started.body.data.currentStageDefinition.id,
    );

    const history = await request(app.getHttpServer())
      .get(`/api/v1/crop-cycles/${activeCycleId}/stages`)
      .set('Authorization', `Bearer ${ownerToken}`)
      .expect(200);
    expect(history.body.data).toHaveLength(1);
    expect(history.body.data[0].stageDefinition.sequence).toBe(1);

    const detail = await request(app.getHttpServer())
      .get(`/api/v1/crop-cycles/${activeCycleId}`)
      .set('Authorization', `Bearer ${ownerToken}`)
      .expect(200);
    expect(detail.body.data.status).toBe('ACTIVE');
    expect(detail.body.data.currentStageDefinition.id).toBe(
      started.body.data.currentStageDefinition.id,
    );
    expect(detail.body.data._count.stageHistory).toBe(1);
  });

  it('starts a crop without configured stages without inventing a stage', async () => {
    const crop = await prisma.crop.create({
      data: {
        code: `NO_STAGE_${stamp}`,
        name: `No-stage crop ${stamp}`,
        category: 'OTHER',
        status: 'ACTIVE',
      },
    });
    cropWithoutStagesId = crop.id;
    const cycle = await request(app.getHttpServer())
      .post(`/api/v1/fields/${fieldId}/crop-cycles`)
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({
        ...cycleBody('No-stage cycle', '1', '2031-01-01', '2031-04-01'),
        cropId: crop.id,
        cropVarietyId: undefined,
      })
      .expect(201);

    await request(app.getHttpServer())
      .post(`/api/v1/crop-cycles/${cycle.body.data.id}/harvest`)
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({ actualHarvestDate: '2031-04-01' })
      .expect(409)
      .expect(({ body }) => expect(body.code).toBe('CROP_CYCLE_TRANSITION_INVALID'));

    const started = await request(app.getHttpServer())
      .post(`/api/v1/crop-cycles/${cycle.body.data.id}/start`)
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({})
      .expect(201);
    expect(started.body.data.status).toBe('ACTIVE');
    expect(started.body.data.currentStageDefinition).toBeNull();
    expect(started.body.data._count.stageHistory).toBe(0);

    await request(app.getHttpServer())
      .post(`/api/v1/crop-cycles/${cycle.body.data.id}/harvest`)
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({ actualHarvestDate: '2031-04-01' })
      .expect(409)
      .expect(({ body }) => expect(body.code).toBe('CROP_HARVEST_STAGE_NOT_CONFIGURED'));

    await request(app.getHttpServer())
      .post(`/api/v1/crop-cycles/${cycle.body.data.id}/start`)
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({})
      .expect(201);
    const history = await request(app.getHttpServer())
      .get(`/api/v1/crop-cycles/${cycle.body.data.id}/stages`)
      .set('Authorization', `Bearer ${ownerToken}`)
      .expect(200);
    expect(history.body.data).toEqual([]);
    const detail = await request(app.getHttpServer())
      .get(`/api/v1/crop-cycles/${cycle.body.data.id}`)
      .set('Authorization', `Bearer ${ownerToken}`)
      .expect(200);
    expect(detail.body.data).toEqual(
      expect.objectContaining({ status: 'ACTIVE', actualHarvestDate: null }),
    );
  });

  it('allows new activities only for active crop cycles', async () => {
    const activityCycle = await createCycle(
      concurrencyFieldId,
      'Activity lifecycle cycle',
      '1',
      '2036-01-10',
      '2036-05-01',
    );
    const activityCycleId = activityCycle.body.data.id;
    const activityUrl = `/api/v1/crop-cycles/${activityCycleId}/activities`;

    await request(app.getHttpServer())
      .post(activityUrl)
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({ type: 'INSPECTION', title: 'Planned inspection', activityDate: '2036-01-10' })
      .expect(409)
      .expect(({ body }) => expect(body.code).toBe('CROP_CYCLE_NOT_ACTIVE'));

    await request(app.getHttpServer())
      .post(`/api/v1/crop-cycles/${activityCycleId}/start`)
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({})
      .expect(201);

    await request(app.getHttpServer())
      .post(activityUrl)
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({ type: 'INSPECTION', title: 'Early inspection', activityDate: '2036-01-09' })
      .expect(400)
      .expect(({ body }) => expect(body.code).toBe('CROP_ACTIVITY_DATE_INVALID'));

    const created = await request(app.getHttpServer())
      .post(activityUrl)
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({
        type: 'FERTILIZER',
        title: 'Base fertilizer',
        description: 'Applied after starting the crop cycle.',
        activityDate: '2036-01-10',
        quantity: '2.5',
        unit: 'KG',
        cost: '125.5',
        currency: 'inr',
      })
      .expect(201);
    expect(created.body.data).toEqual(
      expect.objectContaining({
        cropCycleId: activityCycleId,
        organizationId,
        quantity: '2.5',
        cost: '125.5',
        currency: 'INR',
        recordedByUserId: expect.any(String),
      }),
    );
    const persisted = await prisma.cropActivity.findUniqueOrThrow({
      where: { id: created.body.data.id },
    });
    expect(persisted.quantity?.toString()).toBe('2.5');
    expect(persisted.cost?.toString()).toBe('125.5');
    expect(persisted.currency).toBe('INR');
    expect(persisted.recordedByUserId).toBe(created.body.data.recordedByUserId);
    expect(
      await prisma.financialTransaction.findUnique({
        where: { cropActivityId: persisted.id },
      }),
    ).toEqual(
      expect.objectContaining({
        organizationId,
        cropCycleId: activityCycleId,
        cropActivityId: persisted.id,
        type: 'EXPENSE',
        source: 'CROP_ACTIVITY',
        amount: new Prisma.Decimal('125.5'),
      }),
    );
    expect(
      await prisma.auditLog.findFirst({
        where: {
          action: 'CROP_ACTIVITY_CREATED',
          entityType: 'CropActivity',
          entityId: created.body.data.id,
          organizationId,
        },
      }),
    ).toEqual(expect.objectContaining({ actorUserId: created.body.data.recordedByUserId }));

    await request(app.getHttpServer())
      .post(`/api/v1/crop-cycles/${activityCycleId}/harvest`)
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({ actualHarvestDate: '2036-04-30' })
      .expect(201);
    await request(app.getHttpServer())
      .post(activityUrl)
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({ type: 'INSPECTION', title: 'Harvested inspection', activityDate: '2036-04-30' })
      .expect(409)
      .expect(({ body }) => expect(body.code).toBe('CROP_CYCLE_NOT_ACTIVE'));

    await request(app.getHttpServer())
      .patch(`/api/v1/crop-activities/${created.body.data.id}`)
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({ title: 'Corrected base fertilizer' })
      .expect(200)
      .expect(({ body }) => expect(body.data.title).toBe('Corrected base fertilizer'));
    await expect(
      prisma.financialTransaction.findUniqueOrThrow({
        where: { cropActivityId: created.body.data.id },
      }),
    ).resolves.toEqual(expect.objectContaining({ title: 'Corrected base fertilizer' }));

    const failedCycle = await createCycle(
      concurrencyFieldId,
      'Failed activity cycle',
      '1',
      '2037-01-10',
      '2037-05-01',
    );
    await request(app.getHttpServer())
      .post(`/api/v1/crop-cycles/${failedCycle.body.data.id}/start`)
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({})
      .expect(201);
    await request(app.getHttpServer())
      .post(`/api/v1/crop-cycles/${failedCycle.body.data.id}/fail`)
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({ date: '2037-02-01', reason: 'Weather damage' })
      .expect(201);
    await request(app.getHttpServer())
      .post(`/api/v1/crop-cycles/${failedCycle.body.data.id}/activities`)
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({ type: 'INSPECTION', title: 'Failed inspection', activityDate: '2037-02-01' })
      .expect(409)
      .expect(({ body }) => expect(body.code).toBe('CROP_CYCLE_NOT_ACTIVE'));

    const cancelledCycle = await createCycle(
      concurrencyFieldId,
      'Cancelled activity cycle',
      '1',
      '2038-01-10',
      '2038-05-01',
    );
    await request(app.getHttpServer())
      .post(`/api/v1/crop-cycles/${cancelledCycle.body.data.id}/cancel`)
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({})
      .expect(201);
    await request(app.getHttpServer())
      .post(`/api/v1/crop-cycles/${cancelledCycle.body.data.id}/activities`)
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({ type: 'INSPECTION', title: 'Cancelled inspection', activityDate: '2038-01-10' })
      .expect(409)
      .expect(({ body }) => expect(body.code).toBe('CROP_CYCLE_NOT_ACTIVE'));

    await request(app.getHttpServer())
      .delete(`/api/v1/crop-cycles/${cancelledCycle.body.data.id}`)
      .set('Authorization', `Bearer ${ownerToken}`)
      .expect(200);
    await request(app.getHttpServer())
      .post(`/api/v1/crop-cycles/${cancelledCycle.body.data.id}/activities`)
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({ type: 'INSPECTION', title: 'Archived inspection', activityDate: '2038-01-10' })
      .expect(404)
      .expect(({ body }) => expect(body.code).toBe('CROP_CYCLE_NOT_FOUND'));
  });

  it('persists failure details, retains lifecycle history and enforces terminal behavior', async () => {
    const planned = await createCycle(
      fieldId,
      'Failed wheat cycle',
      '2',
      '2032-01-01',
      '2032-05-01',
    );
    const failureCycleId = planned.body.data.id;
    await request(app.getHttpServer())
      .post(`/api/v1/crop-cycles/${failureCycleId}/start`)
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({})
      .expect(201);

    const failed = await request(app.getHttpServer())
      .post(`/api/v1/crop-cycles/${failureCycleId}/fail`)
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({
        date: '2032-02-15',
        reason: 'Pest attack',
        notes: 'Severe pest infestation damaged the crop.',
      })
      .expect(201);
    expect(failed.body.data).toEqual(
      expect.objectContaining({
        status: 'FAILED',
        failedAt: '2032-02-15T00:00:00.000Z',
        failureReason: 'Pest attack',
        failureNotes: 'Severe pest infestation damaged the crop.',
      }),
    );

    const detail = await request(app.getHttpServer())
      .get(`/api/v1/crop-cycles/${failureCycleId}`)
      .set('Authorization', `Bearer ${ownerToken}`)
      .expect(200);
    expect(detail.body.data).toEqual(
      expect.objectContaining({
        status: 'FAILED',
        failureReason: 'Pest attack',
        failureNotes: 'Severe pest infestation damaged the crop.',
      }),
    );

    const history = await request(app.getHttpServer())
      .get(`/api/v1/crop-cycles/${failureCycleId}/stages`)
      .set('Authorization', `Bearer ${ownerToken}`)
      .expect(200);
    expect(history.body.data).toHaveLength(1);
    expect(history.body.data[0]).toEqual(
      expect.objectContaining({ endedAt: '2032-02-15T00:00:00.000Z' }),
    );

    await request(app.getHttpServer())
      .post(`/api/v1/crop-cycles/${failureCycleId}/activities`)
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({ type: 'INSPECTION', title: 'Late inspection', activityDate: '2032-02-16' })
      .expect(409)
      .expect(({ body }) => expect(body.code).toBe('CROP_CYCLE_NOT_ACTIVE'));
    await request(app.getHttpServer())
      .post(`/api/v1/crop-cycles/${failureCycleId}/harvest`)
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({ actualHarvestDate: '2032-05-01' })
      .expect(409);

    const failedList = await request(app.getHttpServer())
      .get('/api/v1/crop-cycles?status=FAILED&limit=100')
      .set('Authorization', `Bearer ${ownerToken}`)
      .expect(200);
    expect(failedList.body.data.items.map(({ id }: { id: string }) => id)).toContain(
      failureCycleId,
    );
    const activeList = await request(app.getHttpServer())
      .get('/api/v1/crop-cycles?status=ACTIVE&limit=100')
      .set('Authorization', `Bearer ${ownerToken}`)
      .expect(200);
    expect(activeList.body.data.items.map(({ id }: { id: string }) => id)).not.toContain(
      failureCycleId,
    );
    const allList = await request(app.getHttpServer())
      .get('/api/v1/crop-cycles?limit=100')
      .set('Authorization', `Bearer ${ownerToken}`)
      .expect(200);
    expect(allList.body.data.items.map(({ id }: { id: string }) => id)).toContain(failureCycleId);
    const harvestedList = await request(app.getHttpServer())
      .get('/api/v1/crop-cycles?status=HARVESTED&limit=100')
      .set('Authorization', `Bearer ${ownerToken}`)
      .expect(200);
    expect(harvestedList.body.data.items.map(({ id }: { id: string }) => id)).not.toContain(
      failureCycleId,
    );
  });

  it('advances stages, records an activity and harvests with history preserved', async () => {
    const definitions = await request(app.getHttpServer())
      .get(`/api/v1/crops/${wheatId}/stages`)
      .set('Authorization', `Bearer ${ownerToken}`)
      .expect(200);
    const harvestStage = definitions.body.data.find(
      (stage: { isHarvestStage: boolean }) => stage.isHarvestStage,
    );
    expect(harvestStage).toBeDefined();

    await request(app.getHttpServer())
      .post(`/api/v1/crop-cycles/${activeCycleId}/stages`)
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({ stageDefinitionId: definitions.body.data[1].id })
      .expect(400);
    await request(app.getHttpServer())
      .post(`/api/v1/crop-cycles/${activeCycleId}/stages`)
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({ stageDefinitionId: definitions.body.data[2].id, startedAt: '2026-11-20' })
      .expect(409);
    await request(app.getHttpServer())
      .post(`/api/v1/crop-cycles/${activeCycleId}/stages`)
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({ stageDefinitionId: definitions.body.data[1].id, startedAt: '2026-11-09' })
      .expect(400);

    const advanced = await request(app.getHttpServer())
      .post(`/api/v1/crop-cycles/${activeCycleId}/stages`)
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({
        stageDefinitionId: definitions.body.data[1].id,
        startedAt: '2026-11-20',
        notes: 'Healthy progression',
      })
      .expect(201);
    expect(advanced.body.data).toEqual(
      expect.objectContaining({
        stageDefinitionId: definitions.body.data[1].id,
        startedAt: '2026-11-20T00:00:00.000Z',
        notes: 'Healthy progression',
      }),
    );

    await request(app.getHttpServer())
      .post(`/api/v1/crop-cycles/${activeCycleId}/stages`)
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({ stageDefinitionId: definitions.body.data[1].id, startedAt: '2026-11-20' })
      .expect(409);
    await request(app.getHttpServer())
      .post(`/api/v1/crop-cycles/${activeCycleId}/stages`)
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({ stageDefinitionId: definitions.body.data[2].id, startedAt: '2026-11-19' })
      .expect(400);

    const detail = await request(app.getHttpServer())
      .get(`/api/v1/crop-cycles/${activeCycleId}`)
      .set('Authorization', `Bearer ${ownerToken}`)
      .expect(200);
    expect(detail.body.data.currentStageDefinitionId).toBe(definitions.body.data[1].id);
    expect(detail.body.data._count.stageHistory).toBe(2);

    const activeHistory = await request(app.getHttpServer())
      .get(`/api/v1/crop-cycles/${activeCycleId}/stages`)
      .set('Authorization', `Bearer ${ownerToken}`)
      .expect(200);
    expect(activeHistory.body.data).toHaveLength(2);
    expect(activeHistory.body.data[0].endedAt).toBe('2026-11-20T00:00:00.000Z');
    expect(activeHistory.body.data[1]).toEqual(
      expect.objectContaining({
        startedAt: '2026-11-20T00:00:00.000Z',
        endedAt: null,
        notes: 'Healthy progression',
      }),
    );

    await request(app.getHttpServer())
      .post(`/api/v1/crop-cycles/${activeCycleId}/activities`)
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({ type: 'IRRIGATION', title: 'First irrigation', activityDate: '2026-11-20' })
      .expect(201);

    await request(app.getHttpServer())
      .post(`/api/v1/crop-cycles/${activeCycleId}/harvest`)
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({ actualHarvestDate: '2026-11-09' })
      .expect(400)
      .expect(({ body }) => expect(body.code).toBe('CROP_DATE_INVALID'));
    await request(app.getHttpServer())
      .post(`/api/v1/crop-cycles/${activeCycleId}/harvest`)
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({ actualHarvestDate: '2026-11-15' })
      .expect(400)
      .expect(({ body }) => expect(body.code).toBe('CROP_HARVEST_DATE_INVALID'));

    const harvested = await request(app.getHttpServer())
      .post(`/api/v1/crop-cycles/${activeCycleId}/harvest`)
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({ actualHarvestDate: '2027-04-08', actualYield: '22.5', actualYieldUnit: 'QUINTAL' })
      .expect(201);
    expect(harvested.body.data).toEqual(
      expect.objectContaining({
        status: 'HARVESTED',
        actualHarvestDate: '2027-04-08T00:00:00.000Z',
        expectedYield: '20',
        expectedYieldUnit: 'QUINTAL',
        actualYield: '22.5',
        actualYieldUnit: 'QUINTAL',
        currentStageDefinitionId: harvestStage.id,
        currentStageDefinition: expect.objectContaining({
          id: harvestStage.id,
          code: 'HARVEST',
          isHarvestStage: true,
        }),
      }),
    );

    const harvestedDetail = await request(app.getHttpServer())
      .get(`/api/v1/crop-cycles/${activeCycleId}`)
      .set('Authorization', `Bearer ${ownerToken}`)
      .expect(200);
    expect(harvestedDetail.body.data).toEqual(
      expect.objectContaining({
        status: 'HARVESTED',
        actualHarvestDate: '2027-04-08T00:00:00.000Z',
        expectedYield: '20',
        expectedYieldUnit: 'QUINTAL',
        actualYield: '22.5',
        actualYieldUnit: 'QUINTAL',
        currentStageDefinitionId: harvestStage.id,
        currentStageDefinition: expect.objectContaining({
          id: harvestStage.id,
          code: 'HARVEST',
          isHarvestStage: true,
        }),
      }),
    );

    await request(app.getHttpServer())
      .post(`/api/v1/crop-cycles/${activeCycleId}/harvest`)
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({ actualHarvestDate: '2027-04-08', actualYield: '22.5', actualYieldUnit: 'QUINTAL' })
      .expect(409)
      .expect(({ body }) => expect(body.code).toBe('CROP_CYCLE_TRANSITION_INVALID'));
    await request(app.getHttpServer())
      .post(`/api/v1/crop-cycles/${activeCycleId}/start`)
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({})
      .expect(409);
    await request(app.getHttpServer())
      .post(`/api/v1/crop-cycles/${activeCycleId}/fail`)
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({ date: '2027-04-08', reason: 'Invalid terminal transition' })
      .expect(409);
    await request(app.getHttpServer())
      .post(`/api/v1/crop-cycles/${activeCycleId}/stages`)
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({ stageDefinitionId: definitions.body.data[2].id, startedAt: '2027-01-01' })
      .expect(409);
    const history = await request(app.getHttpServer())
      .get(`/api/v1/crop-cycles/${activeCycleId}/stages`)
      .set('Authorization', `Bearer ${ownerToken}`)
      .expect(200);
    expect(history.body.data).toHaveLength(3);
    expect(
      history.body.data.map(
        (stage: { stageDefinition: { sequence: number } }) => stage.stageDefinition.sequence,
      ),
    ).toEqual([
      definitions.body.data[0].sequence,
      definitions.body.data[1].sequence,
      harvestStage.sequence,
    ]);
    expect(
      history.body.data.slice(0, -1).every((stage: { endedAt: string | null }) => stage.endedAt),
    ).toBe(true);
    expect(history.body.data.at(-1)).toEqual(
      expect.objectContaining({
        stageDefinitionId: harvestStage.id,
        startedAt: '2027-04-08T00:00:00.000Z',
        endedAt: null,
        stageDefinition: expect.objectContaining({ code: 'HARVEST', isHarvestStage: true }),
      }),
    );
  });

  it('rolls back lifecycle changes when harvest-stage creation fails', async () => {
    const cycle = await createCycle(
      concurrencyFieldId,
      'Harvest rollback crop',
      '1',
      '2041-01-01',
      '2041-05-01',
    );
    const cycleId = cycle.body.data.id;
    await request(app.getHttpServer())
      .post(`/api/v1/crop-cycles/${cycleId}/start`)
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({})
      .expect(201);

    const before = await prisma.cropCycle.findUniqueOrThrow({ where: { id: cycleId } });
    const beforeHistory = await prisma.cropCycleStage.findMany({ where: { cropCycleId: cycleId } });
    expect(beforeHistory).toHaveLength(1);
    expect(beforeHistory[0]!.endedAt).toBeNull();

    await expect(
      app.get(CropCyclesService).harvest(
        {
          userId: '00000000-0000-4000-8000-000000000001',
          organizationId,
          memberId: '00000000-0000-4000-8000-000000000002',
          roles: [],
          permissions: [],
        },
        cycleId,
        {
          actualHarvestDate: '2041-04-30',
          actualYield: '10',
          actualYieldUnit: 'QUINTAL',
        },
      ),
    ).rejects.toBeDefined();

    const after = await prisma.cropCycle.findUniqueOrThrow({ where: { id: cycleId } });
    const afterHistory = await prisma.cropCycleStage.findMany({ where: { cropCycleId: cycleId } });
    expect(after).toEqual(
      expect.objectContaining({
        status: 'ACTIVE',
        currentStageDefinitionId: before.currentStageDefinitionId,
        actualHarvestDate: null,
        actualYield: null,
        actualYieldUnit: null,
      }),
    );
    expect(afterHistory).toHaveLength(1);
    expect(afterHistory[0]).toEqual(
      expect.objectContaining({ id: beforeHistory[0]!.id, endedAt: null }),
    );
  });

  it('keeps the final lifecycle stage active until harvest is recorded', async () => {
    const cycle = await createCycle(
      concurrencyFieldId,
      'Final stage crop',
      '2',
      '2035-01-01',
      '2035-12-31',
    );
    const cycleId = cycle.body.data.id;
    const definitions = (
      await request(app.getHttpServer())
        .get(`/api/v1/crops/${wheatId}/stages`)
        .set('Authorization', `Bearer ${ownerToken}`)
        .expect(200)
    ).body.data;

    await request(app.getHttpServer())
      .post(`/api/v1/crop-cycles/${cycleId}/start`)
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({})
      .expect(201);
    for (let index = 1; index < definitions.length; index += 1) {
      await request(app.getHttpServer())
        .post(`/api/v1/crop-cycles/${cycleId}/stages`)
        .set('Authorization', `Bearer ${ownerToken}`)
        .send({
          stageDefinitionId: definitions[index].id,
          startedAt: `2035-${String(index + 1).padStart(2, '0')}-01`,
        })
        .expect(201);
    }

    const atFinalStage = await request(app.getHttpServer())
      .get(`/api/v1/crop-cycles/${cycleId}`)
      .set('Authorization', `Bearer ${ownerToken}`)
      .expect(200);
    expect(atFinalStage.body.data.status).toBe('ACTIVE');
    expect(atFinalStage.body.data.currentStageDefinitionId).toBe(definitions.at(-1).id);
    expect(atFinalStage.body.data._count.stageHistory).toBe(definitions.length);

    await request(app.getHttpServer())
      .post(`/api/v1/crop-cycles/${cycleId}/harvest`)
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({ actualHarvestDate: '2035-12-01', actualYield: '10', actualYieldUnit: 'QUINTAL' })
      .expect(201)
      .expect(({ body }) => {
        expect(body.data.status).toBe('HARVESTED');
        expect(body.data.currentStageDefinitionId).toBe(definitions.at(-1).id);
      });
    const harvestedHistory = await request(app.getHttpServer())
      .get(`/api/v1/crop-cycles/${cycleId}/stages`)
      .set('Authorization', `Bearer ${ownerToken}`)
      .expect(200);
    expect(harvestedHistory.body.data).toHaveLength(definitions.length);
    expect(harvestedHistory.body.data.at(-1)).toEqual(
      expect.objectContaining({
        stageDefinitionId: definitions.at(-1).id,
        endedAt: '2035-12-01T00:00:00.000Z',
      }),
    );
  });

  it('makes concurrent field allocation safe', async () => {
    const responses = await Promise.all([
      createCycle(concurrencyFieldId, 'Concurrent A', '6', '2028-01-01', '2028-05-01', null),
      createCycle(concurrencyFieldId, 'Concurrent B', '6', '2028-01-01', '2028-05-01', null),
    ]);
    expect(responses.map(({ status }) => status).sort()).toEqual([201, 422]);
  });

  it('enforces staff permissions while allowing activity creation', async () => {
    const staffActivityCycle = await createCycle(
      fieldId,
      'Staff activity cycle',
      '1',
      '2033-01-01',
      '2033-05-01',
    );
    await request(app.getHttpServer())
      .post(`/api/v1/crop-cycles/${staffActivityCycle.body.data.id}/start`)
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({})
      .expect(201);
    const invitation = await request(app.getHttpServer())
      .post('/api/v1/organizations/current/invitations')
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({ email: emails[2], roleCode: 'FARM_STAFF' })
      .expect(201);
    const accepted = await request(app.getHttpServer())
      .post('/api/v1/auth/accept-invitation')
      .send({
        token: invitation.body.data.invitationToken,
        firstName: 'Crop',
        lastName: 'Staff',
        password: 'AgriSense#2026',
      })
      .expect(200);
    staffToken = accepted.body.data.accessToken;
    await request(app.getHttpServer())
      .get('/api/v1/crop-cycles')
      .set('Authorization', `Bearer ${staffToken}`)
      .expect(200);
    await request(app.getHttpServer())
      .post(`/api/v1/crop-cycles/${staffActivityCycle.body.data.id}/activities`)
      .set('Authorization', `Bearer ${staffToken}`)
      .send({ type: 'INSPECTION', title: 'Staff inspection', activityDate: '2033-04-01' })
      .expect(201);
    await request(app.getHttpServer())
      .post(`/api/v1/fields/${fieldId}/crop-cycles`)
      .set('Authorization', `Bearer ${staffToken}`)
      .send(cycleBody('Forbidden staff cycle', '1', '2029-01-01', '2029-03-01'))
      .expect(403);
  });

  it('includes real crop aggregates in the farmer dashboard', async () => {
    const response = await request(app.getHttpServer())
      .get('/api/v1/dashboard/farmer-summary')
      .set('Authorization', `Bearer ${ownerToken}`)
      .expect(200);
    expect(response.body.data.crops).toEqual(
      expect.objectContaining({ planned: expect.any(Number), harvested: expect.any(Number) }),
    );
    expect(response.body.data.recentCrops.length).toBeGreaterThan(0);
  });

  function register(email: string, organizationName: string) {
    return request(app.getHttpServer()).post('/api/v1/auth/register').send({
      firstName: 'Crop',
      lastName: 'Owner',
      email,
      organizationName,
      password: 'AgriSense#2026',
    });
  }

  async function createField(name: string, area: string) {
    return (
      await request(app.getHttpServer())
        .post(`/api/v1/farms/${farmId}/fields`)
        .set('Authorization', `Bearer ${ownerToken}`)
        .send({ name, area, areaUnit: 'ACRE' })
        .expect(201)
    ).body.data.id;
  }

  function cycleBody(name: string, area: string, sowingDate: string, expectedHarvestDate: string) {
    return {
      cropId: wheatId,
      cropVarietyId: wheatVarietyId,
      name,
      season: 'RABI',
      seasonYear: sowingDate.slice(0, 4),
      sowingDate,
      expectedHarvestDate,
      cultivationArea: area,
      areaUnit: 'ACRE',
    };
  }

  function createCycle(
    targetFieldId: string,
    name: string,
    area: string,
    sowingDate: string,
    expectedHarvestDate: string,
    expectedStatus: number | null = 201,
  ) {
    const call = request(app.getHttpServer())
      .post(`/api/v1/fields/${targetFieldId}/crop-cycles`)
      .set('Authorization', `Bearer ${ownerToken}`)
      .send(cycleBody(name, area, sowingDate, expectedHarvestDate));
    return expectedStatus === null ? call : call.expect(expectedStatus);
  }
});
