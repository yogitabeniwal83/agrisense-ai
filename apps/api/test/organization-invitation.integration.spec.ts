import { ValidationPipe, type INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import cookieParser from 'cookie-parser';
import request from 'supertest';
import { AppModule } from '../src/app.module';
import { ApiExceptionFilter } from '../src/common/filters/api-exception.filter';
import { PrismaService } from '../src/database/prisma/prisma.service';
import { EmailService } from '../src/modules/email/email.service';

describe('Organization invitation integration', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let ownerAccessToken: string;
  let organizationId: string;
  const stamp = `${Date.now()}-${Math.random().toString(36).slice(2)}`;
  const ownerEmail = `invitation-owner-${stamp}@example.test`;
  const createdEmails = new Set([ownerEmail]);
  const sendInvitation = jest.fn().mockResolvedValue(undefined);

  beforeAll(async () => {
    process.env.NODE_ENV = 'test';
    process.env.AUTH_COOKIE_SECURE = 'false';
    process.env.AUTH_COOKIE_SAME_SITE = 'lax';
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(EmailService)
      .useValue({ sendOrganizationInvitation: sendInvitation })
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

    const registration = await request(app.getHttpServer())
      .post('/api/v1/auth/register')
      .send({
        firstName: 'Invitation',
        lastName: 'Owner',
        email: ownerEmail,
        organizationName: `Invitation Farm ${stamp}`,
        password: 'AgriSense#2026',
      })
      .expect(201);
    ownerAccessToken = registration.body.data.accessToken as string;
    organizationId = registration.body.data.organization.id as string;
  });

  beforeEach(() => {
    sendInvitation.mockReset();
    sendInvitation.mockResolvedValue(undefined);
  });

  afterAll(async () => {
    const users = await prisma.user.findMany({
      where: { email: { in: [...createdEmails] } },
      select: { id: true },
    });
    const userIds = users.map(({ id }) => id);
    const memberships = await prisma.organizationMember.findMany({
      where: { organizationId },
      select: { id: true },
    });
    await prisma.auditLog.deleteMany({
      where: { OR: [{ organizationId }, { actorUserId: { in: userIds } }] },
    });
    await prisma.refreshToken.deleteMany({ where: { userId: { in: userIds } } });
    await prisma.farmerProfile.deleteMany({ where: { userId: { in: userIds } } });
    await prisma.memberRole.deleteMany({
      where: { memberId: { in: memberships.map(({ id }) => id) } },
    });
    await prisma.organizationMember.deleteMany({ where: { organizationId } });
    await prisma.organizationInvitation.deleteMany({ where: { organizationId } });
    await prisma.organization.deleteMany({ where: { id: organizationId } });
    await prisma.user.deleteMany({ where: { id: { in: userIds } } });
    await app.close();
  });

  it('creates a pending invitation and calls email delivery with its raw token', async () => {
    const email = inviteeEmail('delivery');
    const response = await createInvitation(email);

    expect(response.body.data).toMatchObject({ email, status: 'PENDING', emailSent: true });
    expect(sendInvitation).toHaveBeenCalledWith(
      expect.objectContaining({
        to: email,
        organizationName: `Invitation Farm ${stamp}`,
        inviterName: 'Invitation Owner',
        roleName: 'Farm Staff',
        token: response.body.data.invitationToken,
      }),
    );
    const stored = await prisma.organizationInvitation.findUnique({
      where: { id: response.body.data.id },
    });
    expect(stored?.status).toBe('PENDING');
  });

  it('keeps the invitation pending and reports delivery failure without exposing SMTP details', async () => {
    const email = inviteeEmail('email-failure');
    sendInvitation.mockRejectedValueOnce(new Error('SMTP authentication failed for secret-user'));
    const response = await createInvitation(email);

    expect(response.body.data.emailSent).toBe(false);
    expect(response.body).not.toHaveProperty('error');
    expect(
      await prisma.organizationInvitation.findUnique({
        where: { id: response.body.data.id },
        select: { status: true },
      }),
    ).toEqual({ status: 'PENDING' });
  });

  it('rejects invalid and expired invitation tokens', async () => {
    await request(app.getHttpServer())
      .post('/api/v1/auth/accept-invitation')
      .send({
        token: 'not-an-invitation-token',
        firstName: 'Invalid',
        lastName: 'Invitee',
        password: 'AgriSense#2026',
      })
      .expect(400)
      .expect(({ body }) => expect(body.code).toBe('INVITATION_INVALID'));

    const response = await createInvitation(inviteeEmail('expired'));
    await prisma.organizationInvitation.update({
      where: { id: response.body.data.id },
      data: { expiresAt: new Date(Date.now() - 1_000) },
    });
    await request(app.getHttpServer())
      .post('/api/v1/auth/accept-invitation')
      .send({
        token: response.body.data.invitationToken,
        firstName: 'Expired',
        lastName: 'Invitee',
        password: 'AgriSense#2026',
      })
      .expect(410)
      .expect(({ body }) => expect(body.code).toBe('INVITATION_EXPIRED'));
  });

  it('accepts an invitation once and creates the assigned membership', async () => {
    const email = inviteeEmail('accepted');
    const invitation = await createInvitation(email, 'FARM_MANAGER');
    const acceptance = await request(app.getHttpServer())
      .post('/api/v1/auth/accept-invitation')
      .send({
        token: invitation.body.data.invitationToken,
        firstName: 'Accepted',
        lastName: 'Invitee',
        password: 'AgriSense#2026',
      })
      .expect(200);

    expect(acceptance.body.data.accessToken).toEqual(expect.any(String));
    expect(acceptance.headers['set-cookie']?.[0]).toContain('agrisense_refresh=');
    expect(
      await prisma.organizationInvitation.findUnique({
        where: { id: invitation.body.data.id },
        select: { status: true, acceptedAt: true },
      }),
    ).toMatchObject({ status: 'ACCEPTED', acceptedAt: expect.any(Date) });
    const membership = await prisma.organizationMember.findFirst({
      where: { organizationId, user: { email } },
      include: { roles: { include: { role: true } } },
    });
    expect(membership?.roles.map(({ role }) => role.code)).toContain('FARM_MANAGER');

    await request(app.getHttpServer())
      .post('/api/v1/auth/accept-invitation')
      .send({
        token: invitation.body.data.invitationToken,
        firstName: 'Accepted',
        lastName: 'Invitee',
        password: 'AgriSense#2026',
      })
      .expect(409)
      .expect(({ body }) => expect(body.code).toBe('INVITATION_ALREADY_USED'));
  });

  function inviteeEmail(label: string) {
    const email = `invitation-${label}-${stamp}@example.test`;
    createdEmails.add(email);
    return email;
  }

  function createInvitation(email: string, roleCode = 'FARM_STAFF') {
    return request(app.getHttpServer())
      .post('/api/v1/organizations/current/invitations')
      .set('Authorization', `Bearer ${ownerAccessToken}`)
      .send({ email, roleCode })
      .expect(201);
  }
});
