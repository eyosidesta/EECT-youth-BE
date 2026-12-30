import { ForbiddenException } from "@nestjs/common";
import { and, eq } from "drizzle-orm";
import type { events, retreats } from "../db/schema.js";
import { hasRole, type SignedInUser } from "./access.js";

/** Editors may only save drafts. */
export function checkCanSave(user: SignedInUser, { published }: { published: boolean }) {
  if (published && !hasRole(user, "admin")) throw new ForbiddenException("Editors can only save drafts. Ask an admin to publish it.");
}

/** Matches the row only if this leader may change it: an editor cannot touch what is already published. */
export function savableBy(user: SignedInUser, table: typeof events | typeof retreats, id: string) {
  return hasRole(user, "admin") ? eq(table.id, id) : and(eq(table.id, id), eq(table.published, false));
}
