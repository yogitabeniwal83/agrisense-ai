import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import { TokenService } from '../src/modules/auth/token.service';

describe('TokenService', () => {
  const config = new ConfigService({
    auth: {
      accessSecret: 'access-secret-that-is-long-enough-for-tests',
      refreshSecret: 'refresh-secret-that-is-long-enough-for-tests',
      accessExpiresIn: '15m',
      refreshExpiresIn: '30d',
    },
  });
  const service = new TokenService(config, new JwtService());

  it('creates opaque refresh tokens and verifies only the exact secret', () => {
    const created = service.createOpaqueToken();
    expect(service.parseOpaqueTokenId(created.token)).toBe(created.id);
    expect(service.verifyOpaqueToken(created.token, created.tokenHash)).toBe(true);
    expect(service.verifyOpaqueToken(`${created.id}.wrong`, created.tokenHash)).toBe(false);
  });

  it('keeps access-token claims tenant-scoped and minimal', async () => {
    const token = await service.createAccessToken({
      userId: 'user',
      organizationId: 'org',
      memberId: 'member',
      roles: ['ignored'],
      permissions: ['ignored'],
    });
    const payload = new JwtService().decode(token) as Record<string, unknown>;
    expect(payload).toMatchObject({ sub: 'user', organizationId: 'org', memberId: 'member' });
    expect(payload).not.toHaveProperty('roles');
    expect(payload).not.toHaveProperty('permissions');
  });
});
