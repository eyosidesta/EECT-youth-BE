import { Body, Controller, Get, HttpCode, Post, Req, Res } from "@nestjs/common";
import { Throttle } from "@nestjs/throttler";
import { Transform } from "class-transformer";
import { IsEmail, IsNotEmpty, IsString, Length, MaxLength } from "class-validator";
import type { Request, Response } from "express";
import { CurrentUser, MinRole, Public, type SignedInUser } from "./access.js";
import { AuthService } from "./auth.service.js";
import { clearSessionCookie, readSessionCookie, setSessionCookie } from "./cookie.js";

const Trim = () => Transform(({ value }) => (typeof value === "string" ? value.trim() : value));
export const Email = () => Transform(({ value }) => (typeof value === "string" ? value.trim().toLowerCase() : value));
const PASSWORD_LENGTH = { message: "Please choose a password with at least 10 characters." };
const SLOW = { default: { ttl: 60_000, limit: 10 } };

class SignInDto {
  @Email() @IsEmail() email: string;
  @IsString() @MaxLength(200) password: string;
}
class InviteTokenDto {
  @IsString() @MaxLength(100) token: string;
}
class AcceptInviteDto extends InviteTokenDto {
  @Trim() @IsString() @IsNotEmpty({ message: "Please enter your name." }) @MaxLength(100) name: string;
  @IsString() @Length(10, 200, PASSWORD_LENGTH) password: string;
}
class ChangePasswordDto {
  @IsString() @MaxLength(200) current: string;
  @IsString() @Length(10, 200, PASSWORD_LENGTH) next: string;
}

@Controller("auth")
export class AuthController {
  constructor(private readonly auth: AuthService) {}

  /** Who is signed in on this browser, or null. */
  @Get("me")
  @Public()
  async me(@Req() req: Request, @Res({ passthrough: true }) res: Response) {
    res.setHeader("Cache-Control", "no-store");
    return { user: await this.auth.userForSession(readSessionCookie(req)) };
  }

  @Post("login")
  @Public()
  @HttpCode(200)
  @Throttle(SLOW)
  async signIn(@Body() dto: SignInDto, @Res({ passthrough: true }) res: Response) {
    const { token, user } = await this.auth.signIn(dto.email, dto.password);
    setSessionCookie(res, token);
    return { user };
  }

  @Post("logout")
  @Public()
  @HttpCode(204)
  async signOut(@Req() req: Request, @Res({ passthrough: true }) res: Response) {
    await this.auth.signOut(readSessionCookie(req));
    clearSessionCookie(res);
  }

  @Post("password")
  @MinRole("editor")
  @HttpCode(204)
  @Throttle(SLOW)
  changePassword(@CurrentUser() user: SignedInUser, @Body() dto: ChangePasswordDto, @Req() req: Request) {
    return this.auth.changePassword(user, dto.current, dto.next, readSessionCookie(req));
  }

  @Post("invite/check")
  @Public()
  @HttpCode(200)
  @Throttle(SLOW)
  checkInvite(@Body() dto: InviteTokenDto) {
    return this.auth.checkInvite(dto.token);
  }

  @Post("invite/accept")
  @Public()
  @HttpCode(200)
  @Throttle(SLOW)
  async acceptInvite(@Body() dto: AcceptInviteDto, @Res({ passthrough: true }) res: Response) {
    const { token, user } = await this.auth.acceptInvite(dto.token, dto.name, dto.password);
    setSessionCookie(res, token);
    return { user };
  }
}
