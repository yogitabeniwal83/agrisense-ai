import type { ExecutionContext } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { FarmsController } from '../src/modules/farms/farms.controller';
import { PermissionGuard } from '../src/modules/rbac/guards/permission.guard';

describe('Farm domain RBAC', () => {
  const guard = new PermissionGuard(new Reflector());

  it('allows owner/manager farm.create and rejects staff without it', () => {
    expect(guard.canActivate(contextWith(['farm.create']))).toBe(true);
    expect(guard.canActivate(contextWith(['farm.read', 'farm.create', 'farm.update']))).toBe(true);
    expect(() => guard.canActivate(contextWith(['farm.read']))).toThrow(
      'You do not have permission to perform this action',
    );
  });
});

function contextWith(permissions: string[]): ExecutionContext {
  return {
    getHandler: () => FarmsController.prototype.create,
    getClass: () => FarmsController,
    switchToHttp: () => ({
      getRequest: () => ({
        user: { userId: 'user', organizationId: 'org', memberId: 'member', roles: [], permissions },
      }),
      getResponse: () => undefined,
      getNext: () => undefined,
    }),
    getArgs: () => [],
    getArgByIndex: () => undefined,
    switchToRpc: () => undefined as never,
    switchToWs: () => undefined as never,
    getType: () => 'http',
  } as ExecutionContext;
}
