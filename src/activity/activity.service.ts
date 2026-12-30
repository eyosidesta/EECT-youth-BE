import { Injectable } from "@nestjs/common";
import type { SignedInUser } from "../auth/access.js";
import type { Db } from "../db/db.module.js";
import { activity } from "../db/schema.js";

@Injectable()
export class ActivityService {
  /** Pass the open transaction, so a change and its log entry are saved together. */
  async log(tx: Pick<Db, "insert">, user: Pick<SignedInUser, "id" | "name">, action: string) {
    await tx.insert(activity).values({ user_id: user.id, user_name: user.name, action });
  }
}
