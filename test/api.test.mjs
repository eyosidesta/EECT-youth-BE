import assert from "node:assert/strict";
import { after, before, beforeEach, test } from "node:test";
import { NestFactory } from "@nestjs/core";
import pg from "pg";
import { AppModule } from "../.test-build/app.module.js";
import { configureApp } from "../.test-build/configure-app.js";

const pool = new pg.Pool({ connectionString: process.env.DATABASE_URL });
const DAY = 86_400_000;
const inDays = (n) => new Date(Date.now() + n * DAY);
const FORM = [
  { id: "name", label: "Full name", type: "text", required: true, options: [] },
  { id: "email", label: "Email", type: "email", required: true, options: [] },
  { id: "size", label: "T-shirt size", type: "select", required: false, options: ["S", "M"] },
  { id: "food", label: "Dietary needs", type: "checkbox", required: false, options: ["Vegetarian", "ጾም"] },
];
const GOOD = { name: " Abel ", email: "abel@example.com", size: "M", food: ["ጾም"] };
let app, base, visitor = 0;

before(async () => {
  app = await NestFactory.create(AppModule, { logger: ["error"] });
  configureApp(app);
  await app.listen(0, "127.0.0.1");
  base = `http://127.0.0.1:${app.getHttpServer().address().port}`;
});
after(async () => { await app.close(); await pool.end(); });
beforeEach(() => pool.query("truncate events cascade; truncate retreats"));

async function addEvent(values = {}) {
  const row = { title: "Dinner", starts_at: inDays(5), published: true, registration_enabled: true, form_fields: JSON.stringify(FORM), ...values };
  const keys = Object.keys(row);
  const { rows } = await pool.query(`insert into events (${keys}) values (${keys.map((_, i) => `$${i + 1}`)}) returning id`, Object.values(row));
  return rows[0].id;
}
// Each call comes from its own address, so only the rate-limit test meets the limit
async function signUp(id, answers = GOOD, { body = { answers }, from = `10.0.${visitor >> 8}.${visitor++ & 255}` } = {}) {
  const res = await fetch(`${base}/api/events/${id}/registrations`, {
    method: "POST", headers: { "content-type": "application/json", "x-forwarded-for": from }, body: JSON.stringify(body),
  });
  return { status: res.status, ...(await res.json()) };
}
const get = async (path) => (await fetch(base + path)).json();
const saved = async () => (await pool.query("select * from registrations")).rows;

test("lists only published events, with a sign-up count and no personal details", async () => {
  const id = await addEvent();
  await addEvent({ title: "Draft", published: false });
  await signUp(id);
  const list = await get("/api/events");
  assert.equal(list.length, 1);
  assert.equal(list[0].registered_count, 1);
  assert.ok(!JSON.stringify(list).includes("abel@example.com"));
});

test("saves a sign-up with cleaned answers, name and email", async () => {
  const id = await addEvent();
  const res = await signUp(id, { ...GOOD, unknown: "x" });
  assert.equal(res.status, 201);
  const [row] = await saved();
  assert.deepEqual([row.name, row.email], ["Abel", "abel@example.com"]);
  assert.deepEqual(row.answers, { name: "Abel", email: "abel@example.com", size: "M", food: ["ጾም"] });
});

test("rejects invalid answers and saves nothing", async () => {
  const id = await addEvent();
  for (const bad of [{ name: "" }, { email: "nope" }, { size: "XXL" }, { food: ["Pizza"] }, { food: "ጾም" }, { name: { a: 1 } }, { name: "x".repeat(301) }])
    assert.equal((await signUp(id, { ...GOOD, ...bad })).status, 400, JSON.stringify(bad).slice(0, 40));
  assert.equal((await signUp(id, GOOD, { body: {} })).status, 400);
  assert.equal((await saved()).length, 0);
});

test("rejects drafts, unknown events, and events that are closed or take no sign-ups", async () => {
  assert.equal((await signUp(await addEvent({ published: false }))).status, 404);
  assert.equal((await signUp(crypto.randomUUID())).status, 404);
  assert.equal((await signUp("not-an-id")).status, 400);
  assert.equal((await signUp(await addEvent({ registration_enabled: false }))).status, 409);
  assert.equal((await signUp(await addEvent({ registration_deadline: inDays(-1) }))).status, 409);
  assert.equal((await signUp(await addEvent({ starts_at: inDays(-1) }))).status, 409);
});

test("never goes over the maximum when many people sign up at once", async () => {
  const id = await addEvent({ capacity: 3 });
  const results = await Promise.all(Array.from({ length: 25 }, () => signUp(id)));
  assert.equal(results.filter((r) => r.status === 201).length, 3);
  assert.equal(results.filter((r) => r.status === 409 && /full/.test(r.message)).length, 22);
  assert.equal((await saved()).length, 3);
});

test("limits how fast one address can sign up", async () => {
  const id = await addEvent();
  const statuses = [];
  for (let i = 0; i < 31; i++) statuses.push((await signUp(id, GOOD, { from: "203.0.113.9" })).status);
  assert.equal(statuses.filter((s) => s === 201).length, 30);
  assert.equal(statuses.at(-1), 429);
});

test("serves settings and published retreats, and no files", async () => {
  await pool.query("insert into retreats (title, year, published) values ('Old', 2024, true), ('New', 2026, true), ('Draft', 2027, false)");
  assert.equal((await get("/api/settings")).weekly_title, "Saturday Youth Program");
  assert.deepEqual((await get("/api/retreats")).map((r) => r.title), ["New", "Old"]);
  for (const path of ["/", "/.env", "/package.json", "/..%2f.env"]) assert.ok((await fetch(base + path)).status >= 400, path);
});

test("the health check answers without using the database", async () => {
  const queries = async () => (await pool.query("select count(*)::int n from pg_stat_activity where datname = current_database() and query = 'select 1'")).rows[0].n;
  assert.deepEqual(await get("/api/health"), { ok: true });
  assert.equal(await queries(), 0);
});
