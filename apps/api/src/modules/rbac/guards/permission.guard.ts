import { CanActivate, ExecutionContext, Injectable } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import type { AuthenticatedRequest } from '../../../common/interfaces/authenticated-request.interface';
import { ApiException } from '../../../common/exceptions/api.exception';
import { HttpStatus } from '@nestjs/common';
import type { PermissionCode } from '../constants/rbac.constants';
import { REQUIRED_PERMISSIONS_KEY } from '../decorators/require-permissions.decorator';

@Injectable()
export class PermissionGuard implements CanActivate {
  constructor(private readonly reflector: Reflector) {}

  canActivate(context: ExecutionContext): boolean {
    const required = this.reflector.getAllAndOverride<PermissionCode[]>(REQUIRED_PERMISSIONS_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);
    if (!required?.length) return true;

    const request = context.switchToHttp().getRequest<AuthenticatedRequest>();
    if (
      !request.user ||
      !required.every((permission) => request.user.permissions.includes(permission))
    ) {
      throw new ApiException(
        'You do not have permission to perform this action',
        'AUTH_FORBIDDEN',
        HttpStatus.FORBIDDEN,
      );
    }
    return true;
  }
}
