import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { Response } from 'express';
import type { CookieSameSite } from '../../config/auth.config';

@Injectable()
export class AuthCookieService {
  constructor(private readonly config: ConfigService) {}

  get cookieName() {
    return this.config.get<string>('auth.cookieName', 'agrisense_refresh');
  }

  setRefreshCookie(response: Response, token: string) {
    response.cookie(this.cookieName, token, {
      httpOnly: true,
      secure: this.config.get<boolean>('auth.cookieSecure', false),
      sameSite: this.config.get<CookieSameSite>('auth.cookieSameSite', 'lax'),
      path: '/api/v1/auth',
      maxAge: parseDuration(this.config.get<string>('auth.refreshExpiresIn', '30d')),
    });
  }

  clearRefreshCookie(response: Response) {
    response.clearCookie(this.cookieName, {
      httpOnly: true,
      secure: this.config.get<boolean>('auth.cookieSecure', false),
      sameSite: this.config.get<CookieSameSite>('auth.cookieSameSite', 'lax'),
      path: '/api/v1/auth',
    });
  }
}

export function parseDuration(value: string): number {
  const match = /^(\d+)([smhd])$/.exec(value.trim());
  if (!match) throw new Error(`Invalid duration: ${value}`);
  const amount = Number(match[1]);
  const unit = match[2];
  return amount * ({ s: 1_000, m: 60_000, h: 3_600_000, d: 86_400_000 }[unit!] ?? 1);
}
