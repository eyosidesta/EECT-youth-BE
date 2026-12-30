import { type CanActivate, createParamDecorator, type ExecutionContext, ForbiddenException, Injectable, SetMetadata, UnauthorizedException } from "@nestjs/common";
import { Reflector } from "@nestjs/core";
import type { Request, Response } from "express";
import { ROLES, type Role } from "../db/schema.js";
import { AuthService } from "./auth.service.js";
import { readSessionCookie } from "./cookie.js";

export interface SignedInUser {
  id: string;
  name: string;
  email: string;
  role: Role;
}

const ACCESS = "access";
/** Anyone may call this route. */
export const Public = () => SetMetadata(ACCESS, "public");
/** Only leaders with this role, or a higher one, may call this route. */
export const MinRole = (role: Role) => SetMetadata(ACCESS, role);
export const hasRole = (user: SignedInUser, role: Role) => ROLES.indexOf(user.role) >= ROLES.indexOf(role);

export const CurrentUser = createParamDecorator((_: unknown, ctx: ExecutionContext) => ctx.switchToHttp().getRequest().user as SignedInUser);

/** Runs on every request. A route without @Public() or @MinRole() is refused, so none can be left open by mistake. */
@Injectable()
export class AccessGuard implements CanActivate {
  constructor(private readonly reflector: Reflector, private readonly auth: AuthService) {}

  async canActivate(ctx: ExecutionContext) {
    const access = this.reflector.getAllAndOverride<Role | "public" | undefined>(ACCESS, [ctx.getHandler(), ctx.getClass()]);
    if (access === "public") return true;
    if (!access) throw new ForbiddenException("You do not have access to this.");

    const req = ctx.switchToHttp().getRequest<Request & { user?: SignedInUser }>();
    const user = await this.auth.userForSession(readSessionCookie(req));
    if (!user) throw new UnauthorizedException("Please sign in again.");
    if (!hasRole(user, access)) throw new ForbiddenException("Your role does not allow this.");
    req.user = user;
    ctx.switchToHttp().getResponse<Response>().setHeader("Cache-Control", "no-store");
    return true;
  }
}
