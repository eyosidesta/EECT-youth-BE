import type { CookieOptions, Request, Response } from "express";

const NAME = "eect_session";
export const SESSION_DAYS = 14;

// "lax" stops other websites from acting as a signed-in leader
const options = (): CookieOptions => ({ httpOnly: true, sameSite: "lax", secure: process.env.NODE_ENV === "production", path: "/api" });

export function readSessionCookie(req: Request) {
  const pair = (req.headers.cookie ?? "").split(";").map((c) => c.trim()).find((c) => c.startsWith(`${NAME}=`));
  return pair?.slice(NAME.length + 1);
}
export const setSessionCookie = (res: Response, token: string) => res.cookie(NAME, token, { ...options(), maxAge: SESSION_DAYS * 86_400_000 });
export const clearSessionCookie = (res: Response) => res.clearCookie(NAME, options());
