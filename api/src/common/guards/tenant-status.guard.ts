import { CanActivate, ExecutionContext, ForbiddenException, Injectable } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { TenantStatus } from '@prisma/client';
import { IS_PUBLIC_KEY } from '../decorators/public.decorator';
import { AuthUser } from '../types/auth-user.type';

@Injectable()
export class TenantStatusGuard implements CanActivate {
  constructor(private readonly reflector: Reflector) {}

  canActivate(context: ExecutionContext): boolean {
    const isPublic = this.reflector.getAllAndOverride<boolean>(IS_PUBLIC_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);
    if (isPublic) return true;

    const request = context.switchToHttp().getRequest<{ user?: AuthUser }>();
    const user = request.user;
    if (!user) return true;

    // Platform-level users are not scoped to a tenant
    if (user.isPlatformRole && !user.tenantId) {
      return true;
    }

    if (!user.tenantId) {
      throw new ForbiddenException('User is not associated with an active ISP tenant');
    }

    if (user.tenantStatus === TenantStatus.SUSPENDED) {
      throw new ForbiddenException(
        'This ISP account is currently suspended. Please contact platform support.',
      );
    }

    if (user.tenantStatus === TenantStatus.CANCELLED) {
      throw new ForbiddenException('This ISP account has been cancelled.');
    }

    return true;
  }
}
