// Fills an empty database with the sample events and retreats, for trying the site out.
import "dotenv/config";
import { count } from "drizzle-orm";
import { drizzle } from "drizzle-orm/node-postgres";
import pg from "pg";
import { DINNER_FORM, RETREAT_FORM, SAMPLE_RETREATS } from "./sample-data.js";
import { events, retreats } from "./schema.js";

const pool = new pg.Pool({ connectionString: process.env.DATABASE_URL, max: 1 });
const db = drizzle(pool);
try {
  const [{ n }] = await db.select({ n: count() }).from(events);
  const [{ r }] = await db.select({ r: count() }).from(retreats);
  if (n || r) {
    console.log("The database already has events or retreats, so nothing was added.");
  } else {
    await db.insert(events).values([
      {
        title: "Amharic Fellowship Service", description: "Our monthly service in Amharic: prayer, worship and the Word.",
        starts_at: new Date("2027-01-09T17:00-05:00"), ends_at: new Date("2027-01-09T19:00-05:00"),
        location: "Main Sanctuary", audience: "ya", published: true,
      },
      {
        title: "Youth Dinner Night", description: "An evening of Ethiopian food, worship and games. Bring a friend!",
        starts_at: new Date("2027-01-30T18:00-05:00"), ends_at: new Date("2027-01-30T22:00-05:00"),
        location: "Church Fellowship Hall", published: true, featured: true, registration_enabled: true,
        registration_deadline: new Date("2027-01-27T23:59-05:00"), capacity: 120, form_fields: DINNER_FORM,
      },
      {
        title: "Youth Winter Retreat 2027", category: "retreat", description: "Three days away to rest, worship and grow. Cost includes meals, lodging and transport.",
        starts_at: new Date("2027-02-12T17:00-05:00"), ends_at: new Date("2027-02-14T15:00-05:00"),
        location: "Camp (to be announced)", published: true, featured: true, registration_enabled: true,
        registration_deadline: new Date("2027-01-31T23:59-05:00"), capacity: 60, form_fields: RETREAT_FORM,
      },
    ]);
    await db.insert(retreats).values(SAMPLE_RETREATS.map((s) => ({ ...s, published: true })));
    console.log("Sample events and retreats added.");
  }
} finally {
  await pool.end();
}
