import {
  BadRequestException,
  CanActivate,
  ExecutionContext,
  ForbiddenException,
  Injectable,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { Observable } from 'rxjs';
import { META_ROLES } from '../../decorators/role-protected.decorator';
import { RequestWithUser } from '../../interfaces';

@Injectable()
export class UserRoleGuard implements CanActivate {
  constructor(private readonly reflector: Reflector) {}

  canActivate(
    context: ExecutionContext,
  ): boolean | Promise<boolean> | Observable<boolean> {
    const validRoles: string[] = this.reflector.get(
      META_ROLES,
      context.getHandler(),
    );

    const req = context.switchToHttp().getRequest<RequestWithUser>();
    const user = req.user;

    if (!validRoles) return true;
    if (validRoles.length === 0) return true;

    if (!user) throw new BadRequestException('Usuario no encontrado');

    // user.role es un string (singular), no un array
    if (validRoles.includes(user.role)) {
      return true;
    }

    throw new ForbiddenException(
      `El usuario ${user.fullName} necesita uno de estos roles: [${validRoles.join(', ')}]`,
    );
  }
}
