import { Body, Controller, HttpCode, Ip, Post, Req, Res } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import type { Request, Response } from 'express';
import type { AuthenticatedRequest } from '../../common/interfaces/authenticated-request.interface';
import { CurrentAuth } from './decorators/current-auth.decorator';
import { Public } from './decorators/public.decorator';
import type { AuthContext } from '../../common/interfaces/auth-context.interface';
import { AuthCookieService } from './auth-cookie.service';
import { AuthService } from './auth.service';
import { AcceptInvitationDto } from './dto/accept-invitation.dto';
import { LoginDto } from './dto/login.dto';
import { RefreshDto } from './dto/refresh.dto';
import { RegisterDto } from './dto/register.dto';

@ApiTags('Authentication')
@Controller('auth')
export class AuthController {
  constructor(
    private readonly auth: AuthService,
    private readonly cookies: AuthCookieService,
  ) {}

  @Public()
  @Post('register')
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  @ApiOperation({ summary: 'Create a farmer account and owner organization' })
  register(
    @Body() dto: RegisterDto,
    @Ip() ip: string,
    @Req() request: Request,
    @Res({ passthrough: true }) response: Response,
  ) {
    return this.respondWithSession(this.auth.register(dto, this.metadata(ip, request)), response);
  }

  @Public()
  @Post('login')
  @HttpCode(200)
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  @ApiOperation({ summary: 'Sign in with email and password' })
  login(
    @Body() dto: LoginDto,
    @Ip() ip: string,
    @Req() request: Request,
    @Res({ passthrough: true }) response: Response,
  ) {
    return this.respondWithSession(this.auth.login(dto, this.metadata(ip, request)), response);
  }

  @Public()
  @Post('refresh')
  @HttpCode(200)
  @ApiOperation({ summary: 'Rotate a refresh token and return a new access token' })
  refresh(
    @Body() dto: RefreshDto,
    @Ip() ip: string,
    @Req() request: Request,
    @Res({ passthrough: true }) response: Response,
  ) {
    const token = request.cookies?.[this.cookies.cookieName] as string | undefined;
    return this.respondWithSession(
      this.auth.refresh(token ?? dto.refreshToken, this.metadata(ip, request)),
      response,
    );
  }

  @ApiBearerAuth('access-token')
  @Post('logout')
  @HttpCode(200)
  async logout(
    @Req() request: AuthenticatedRequest,
    @Ip() ip: string,
    @Res({ passthrough: true }) response: Response,
  ) {
    const token = request.cookies?.[this.cookies.cookieName] as string | undefined;
    await this.auth.logout(request.user.userId, token, this.metadata(ip, request));
    this.cookies.clearRefreshCookie(response);
    return { success: true, message: 'Signed out successfully' };
  }

  @ApiBearerAuth('access-token')
  @Post('logout-all')
  @HttpCode(200)
  async logoutAll(
    @CurrentAuth() context: AuthContext,
    @Ip() ip: string,
    @Req() request: Request,
    @Res({ passthrough: true }) response: Response,
  ) {
    await this.auth.logoutAll(context, this.metadata(ip, request));
    this.cookies.clearRefreshCookie(response);
    return { success: true, message: 'Signed out from all devices' };
  }

  @Public()
  @Post('accept-invitation')
  @HttpCode(200)
  acceptInvitation(
    @Body() dto: AcceptInvitationDto,
    @Ip() ip: string,
    @Req() request: Request,
    @Res({ passthrough: true }) response: Response,
  ) {
    return this.respondWithSession(
      this.auth.acceptInvitation(dto, this.metadata(ip, request)),
      response,
    );
  }

  private async respondWithSession(
    sessionPromise: ReturnType<AuthService['login']>,
    response: Response,
  ) {
    const { refreshToken, ...data } = await sessionPromise;
    this.cookies.setRefreshCookie(response, refreshToken);
    return { success: true, data };
  }

  private metadata(ip: string, request: Request) {
    return { ipAddress: ip, userAgent: request.get('user-agent') };
  }
}
