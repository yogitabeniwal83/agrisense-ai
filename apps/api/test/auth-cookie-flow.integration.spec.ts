import { ValidationPipe, type INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import cookieParser from 'cookie-parser';
import request from 'supertest';
import { AppModule } from '../src/app.module';
import { ApiExceptionFilter } from '../src/common/filters/api-exception.filter';
import { PrismaService } from '../src/database/prisma/prisma.service';

describe('Authentication refresh-cookie integration', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  const stamp = `${Date.now()}-${Math.random().toString(36).slice(2)}`;
  const email = `cookie-flow-${stamp}@example.test`;
  const password = 'AgriSense#2026';

  beforeAll(async () => {
    process.env.NODE_ENV = 'test';
    process.env.AUTH_COOKIE_SECURE = 'false';
    process.env.AUTH_COOKIE_SAME_SITE = 'lax';
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = moduleRef.createNestApplication();
    app.setGlobalPrefix('api/v1');
    app.use(cookieParser());
    app.useGlobalFilters(new ApiExceptionFilter());
    app.useGlobalPipes(
      new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true, transform: true }),
    );
    app.enableCors({ origin: ['http://localhost:3000'], credentials: true });
    await app.init();
    prisma = app.get(PrismaService);

    await request(app.getHttpServer())
      .post('/api/v1/auth/register')
      .send({
        firstName: 'Cookie',
        lastName: 'Farmer',
        email,
        organizationName: `Cookie Farm ${stamp}`,
        password,
      })
      .expect(201);
  });

  afterAll(async () => {
    const user = await prisma.user.findUnique({ where: { email } });
    if (user) {
      const memberships = await prisma.organizationMember.findMany({
        where: { userId: user.id },
        select: { id: true, organizationId: true },
      });
      const organizationIds = memberships.map(({ organizationId }) => organizationId);
      await prisma.auditLog.deleteMany({
        where: { OR: [{ actorUserId: user.id }, { organizationId: { in: organizationIds } }] },
      });
      await prisma.refreshToken.deleteMany({ where: { userId: user.id } });
      await prisma.farmerProfile.deleteMany({ where: { userId: user.id } });
      await prisma.memberRole.deleteMany({
        where: { memberId: { in: memberships.map(({ id }) => id) } },
      });
      await prisma.organizationMember.deleteMany({ where: { userId: user.id } });
      await prisma.organization.deleteMany({ where: { id: { in: organizationIds } } });
      await prisma.user.delete({ where: { id: user.id } });
    }
    await app.close();
  });

  it('sets, reads, and rotates the HttpOnly refresh cookie while restoring protected access', async () => {
    const agent = request.agent(app.getHttpServer());
    const login = await agent
      .post('/api/v1/auth/login')
      .set('Origin', 'http://localhost:3000')
      .send({ email, password })
      .expect(200)
      .expect('Access-Control-Allow-Credentials', 'true');

    const loginCookie = login.headers['set-cookie']?.[0] ?? '';
    expect(login.headers['access-control-allow-origin']).toBe('http://localhost:3000');
    expect(login.body.data.accessToken).toEqual(expect.any(String));
    expect(loginCookie).toContain('agrisense_refresh=');
    expect(loginCookie).toContain('HttpOnly');
    expect(loginCookie).toContain('Path=/api/v1/auth');
    expect(loginCookie).toContain('SameSite=Lax');
    expect(loginCookie).not.toContain('Secure');

    const refresh = await agent.post('/api/v1/auth/refresh').send({}).expect(200);
    expect(refresh.body.data.accessToken).toEqual(expect.any(String));
    const rotatedCookie = refresh.headers['set-cookie']?.[0] ?? '';
    expect(rotatedCookie).toContain('agrisense_refresh=');
    expect(rotatedCookie).not.toBe(loginCookie);

    await agent
      .patch('/api/v1/farmers/me')
      .set('Authorization', `Bearer ${refresh.body.data.accessToken}`)
      .send({ preferredLanguage: 'HINDI', state: 'Haryana', district: 'Karnal' })
      .expect(200);

    const reloadSession = await agent.post('/api/v1/auth/refresh').send({}).expect(200);
    const accessToken = reloadSession.body.data.accessToken as string;
    const profile = await agent
      .get('/api/v1/farmers/me')
      .set('Authorization', `Bearer ${accessToken}`)
      .expect(200);
    expect(profile.body.data.profile).toMatchObject({
      preferredLanguage: 'HINDI',
      state: 'Haryana',
      district: 'Karnal',
    });

    await agent.get('/api/v1/farms').set('Authorization', `Bearer ${accessToken}`).expect(200);
  });
});
