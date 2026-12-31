import { Module } from "@nestjs/common";
import { ConfigModule } from "@nestjs/config";
import { APP_GUARD } from "@nestjs/core";
import { ThrottlerGuard, ThrottlerModule } from "@nestjs/throttler";
import { ActivityModule } from "./activity/activity.module.js";
import { AccessGuard } from "./auth/access.js";
import { AuthModule } from "./auth/auth.module.js";
import { DbModule } from "./db/db.module.js";
import { EventsModule } from "./events/events.module.js";
import { HealthController } from "./health.controller.js";
import { MessagesModule } from "./messages/messages.module.js";
import { RetreatsModule } from "./retreats/retreats.module.js";
import { SettingsModule } from "./settings/settings.module.js";
import { TeamModule } from "./team/team.module.js";

@Module({
  imports: [
    ConfigModule.forRoot({ isGlobal: true }),
    ThrottlerModule.forRoot([{ ttl: 60_000, limit: 300 }]),
    DbModule,
    ActivityModule,
    AuthModule,
    TeamModule,
    EventsModule,
    RetreatsModule,
    MessagesModule,
    SettingsModule,
  ],
  controllers: [HealthController],
  // In this order: rate limit first, then who may do what
  providers: [
    { provide: APP_GUARD, useClass: ThrottlerGuard },
    { provide: APP_GUARD, useClass: AccessGuard },
  ],
})
export class AppModule {}
