import { createHmac, randomBytes, randomUUID, timingSafeEqual } from 'node:crypto';
import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import type { AuthContext } from '../../common/interfaces/auth-context.interface';
import { parseDuration } from './auth-cookie.service';

@Injectable()
export class TokenService {
  constructor(
    private readonly config: ConfigService,
    private readonly jwt: JwtService,
  ) {}

  createAccessToken(context: AuthContext): Promise<string> {
    return this.jwt.signAsync(
      {
        sub: context.userId,
        organizationId: context.organizationId,
        memberId: context.memberId,
      },
      {
        secret: this.config.getOrThrow<string>('auth.accessSecret'),
        expiresIn: this.config.get<string>('auth.accessExpiresIn', '15m') as never,
      },
    );
  }

  createOpaqueToken(): { id: string; token: string; tokenHash: string; expiresAt: Date } {
    const id = randomUUID();
    const token = `${id}.${randomBytes(32).toString('base64url')}`;
    return {
      id,
      token,
      tokenHash: this.hashOpaqueToken(token),
      expiresAt: new Date(
        Date.now() + parseDuration(this.config.get<string>('auth.refreshExpiresIn', '30d')),
      ),
    };
  }

  hashOpaqueToken(token: string): string {
    return createHmac('sha256', this.config.getOrThrow<string>('auth.refreshSecret'))
      .update(token)
      .digest('hex');
  }

  verifyOpaqueToken(token: string, expectedHash: string): boolean {
    const actual = Buffer.from(this.hashOpaqueToken(token));
    const expected = Buffer.from(expectedHash);
    return actual.length === expected.length && timingSafeEqual(actual, expected);
  }

  parseOpaqueTokenId(token: string): string | null {
    const [id, secret, ...extra] = token.split('.');
    return id &&
      secret &&
      extra.length === 0 &&
      /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(id)
      ? id
      : null;
  }
}
