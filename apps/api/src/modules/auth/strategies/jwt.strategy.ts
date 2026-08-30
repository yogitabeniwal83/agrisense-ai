import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { PassportStrategy } from '@nestjs/passport';
import { ExtractJwt, Strategy } from 'passport-jwt';
import type { AuthContext } from '../../../common/interfaces/auth-context.interface';
import { RbacService } from '../../rbac/rbac.service';

interface AccessTokenPayload {
  sub: string;
  organizationId: string;
  memberId: string;
}

@Injectable()
export class JwtStrategy extends PassportStrategy(Strategy) {
  constructor(
    config: ConfigService,
    private readonly rbacService: RbacService,
  ) {
    super({
      jwtFromRequest: ExtractJwt.fromAuthHeaderAsBearerToken(),
      ignoreExpiration: false,
      secretOrKey: config.getOrThrow<string>('auth.accessSecret'),
    });
  }

  validate(payload: AccessTokenPayload): Promise<AuthContext> {
    return this.rbacService.loadAuthorizationContext(payload);
  }
}
