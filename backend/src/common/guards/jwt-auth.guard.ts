import {
  type CanActivate,
  type ExecutionContext,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { JwtService } from '@nestjs/jwt';
import type { Request } from 'express';
import { ACCESS_TOKEN_COOKIE } from '../../auth/auth.constants.js';
import { UsersService } from '../../users/users.service.js';
import type { AuthUser, JwtPayload } from '../auth-user.js';
import { IS_PUBLIC_KEY } from '../decorators/public.decorator.js';

export function extractToken(req: Request): string | undefined {
  const cookieToken = (req.cookies as Record<string, string> | undefined)?.[
    ACCESS_TOKEN_COOKIE
  ];
  if (cookieToken) return cookieToken;
  const [scheme, value] = req.headers.authorization?.split(' ') ?? [];
  return scheme?.toLowerCase() === 'bearer' && value ? value : undefined;
}

/**
 * Global guard. Accepts the token from the httpOnly cookie (browser) or a
 * Bearer header (API clients, Swagger). The user is re-read from the database
 * so that role changes and deleted accounts take effect immediately rather
 * than when the token expires.
 */
@Injectable()
export class JwtAuthGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly jwt: JwtService,
    private readonly users: UsersService,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    if (context.getType() !== 'http') return true;
    const req = context
      .switchToHttp()
      .getRequest<Request & { user?: AuthUser }>();
    const isPublic = this.reflector.getAllAndOverride<boolean>(IS_PUBLIC_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);

    const user = await this.resolveUser(req);
    if (user) req.user = user;
    if (isPublic) return true;
    if (!user) throw new UnauthorizedException('Authentication required');
    return true;
  }

  private async resolveUser(req: Request): Promise<AuthUser | null> {
    const token = extractToken(req);
    if (!token) return null;
    try {
      const payload = await this.jwt.verifyAsync<JwtPayload>(token);
      return await this.users.findAuthUser(payload.sub);
    } catch {
      return null;
    }
  }
}
