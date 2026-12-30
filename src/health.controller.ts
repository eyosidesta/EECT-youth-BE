import { Controller, Get } from "@nestjs/common";
import { SkipThrottle } from "@nestjs/throttler";
import { Public } from "./auth/access.js";

/** DigitalOcean calls this every few seconds. It must not touch the database, or Neon could never go to sleep. */
@Controller("health")
@SkipThrottle()
@Public()
export class HealthController {
  @Get()
  check() {
    return { ok: true };
  }
}
