import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { after, before, beforeEach, test } from "node:test";
import { promisify } from "node:util";
import { NestFactory } from "@nestjs/core";
import pg from "pg";
import { AppModule } from "../.test-build/app.module.js";
import { hashPassword, hashToken, newToken } from "../.test-build/auth/crypto.js";
import { configureApp } from "../.test-build/configure-app.js";

const pool = new pg.Pool({ connectionString: process.env.DATABASE_URL });
const PASSWORD = "correct horse battery";
const ROLES = ["super_admin", "admin", "editor"];
let app, base, hash, caller = 0;

before(async () => {
  app = await NestFactory.create(AppModule, { logger: ["error"] });
  configureApp(app);
  await app.listen(0, "127.0.0.1");
  base = `http://127.0.0.1:${app.getHttpServer().address().port}/api`;
  hash = await hashPassword(PASSWORD);
});
after(async () => { await app.close(); await pool.end(); });

const ids = {}, cookies = {};
beforeEach(async () => {
  await pool.query("truncate events, retreats, users, invites, activity cascade");
  for (const role of ROLES) {
    ids[role] = (await pool.query("insert into users (email, name, role, password_hash) values ($1, $2, $3, $4) returning id", [`${role}@example.com`, role, role, hash])).rows[0].id;
    const token = newToken();
    await pool.query("insert into sessions (token_hash, user_id, expires_at) values ($1, $2, now() + interval '1 day')", [hashToken(token), ids[role]]);
    cookies[role] = `eect_session=${token}`;
  }
});

async function call(method, path, { as, body, cookie = cookies[as], from = `10.1.${caller >> 8}.${caller++ & 255}` } = {}) {
  const res = await fetch(base + path, {
    method, body: body && JSON.stringify(body),
    headers: { "x-forwarded-for": from, ...(body && { "content-type": "application/json" }), ...(cookie && { cookie }) },
  });
  const text = await res.text();
  return { status: res.status, data: text ? JSON.parse(text) : null, cookie: res.headers.get("set-cookie")?.split(";")[0], setCookie: res.headers.get("set-cookie") };
}
const login = (email, password = PASSWORD, options) => call("POST", "/auth/login", { body: { email, password }, ...options });
const me = async (cookie) => (await call("GET", "/auth/me", { cookie })).data.user;

const EVENT = {
  title: "Dinner", description: "", starts_at: "2030-01-05T23:00:00.000Z", ends_at: null, location: "", audience: "all", category: "event", published: false, featured: false,
  registration_enabled: true, registration_deadline: null, capacity: null, form_fields: [{ id: "name", label: "Full name", type: "text", required: true, options: [] }],
};
const RETREAT = { title: "Summer", year: 2026, theme: "", verse: "", dates: "", location: "", attendees: null, summary: "", highlights: [], guests: [], testimonies: [], photos: [], videos: [], published: false };
const WEEKLY = { weekly_enabled: true, weekly_title: "Saturday", weekly_day: 6, weekly_time: "17:00", weekly_end_time: "19:00", weekly_location: "Hall" };

test("signs in with a protected cookie, and signs out", async () => {
  const res = await login(" ADMIN@example.com ");
  assert.equal(res.status, 200);
  assert.match(res.setCookie, /HttpOnly/);
  assert.match(res.setCookie, /SameSite=Lax/);
  assert.ok(!JSON.stringify(res.data).includes("hash"));
  assert.equal((await me(res.cookie)).role, "admin");
  await call("POST", "/auth/logout", { cookie: res.cookie });
  assert.equal(await me(res.cookie), null);
  assert.equal(await me("eect_session=made-up"), null);
});

test("ends expired sessions", async () => {
  await pool.query("update sessions set expires_at = now() - interval '1 minute' where user_id = $1", [ids.admin]);
  assert.equal(await me(cookies.admin), null);
});

test("gives the same answer for a wrong password and an unknown email", async () => {
  const wrong = await login("admin@example.com", "wrong"), unknown = await login("nobody@example.com", "wrong");
  assert.deepEqual([wrong.status, wrong.data.message], [unknown.status, unknown.data.message]);
  assert.equal(wrong.status, 401);
});

test("pauses an account after 10 wrong passwords, even for the right one", async () => {
  for (let i = 0; i < 10; i++) await login("admin@example.com", "wrong");
  assert.equal((await login("admin@example.com")).status, 401);
  assert.equal((await login("editor@example.com")).status, 200);
  await pool.query("update users set locked_until = now() - interval '1 second' where role = 'admin'");
  assert.equal((await login("admin@example.com")).status, 200);
});

test("limits how fast one address can try passwords", async () => {
  const statuses = [];
  for (let i = 0; i < 11; i++) statuses.push((await login(`x${i}@example.com`, "wrong", { from: "203.0.113.7" })).status);
  assert.equal(statuses.at(-1), 429);
});

test("allows each role only what it should do", async () => {
  const { rows: [event] } = await pool.query("insert into events (title, starts_at, published) values ('Live', now() + interval '5 days', true) returning id");
  const { rows: [reg] } = await pool.query("insert into registrations (event_id, name) values ($1, 'Abel') returning id", [event.id]);
  const { rows: [retreat] } = await pool.query("insert into retreats (title, published) values ('Live', true) returning id");
  const any = crypto.randomUUID();
  // [request, expected status for: signed out, editor, admin, super admin]
  const rules = [
    ["GET /events/all", 401, 200, 200, 200],
    ["POST /events", 401, 201, 201, 201, EVENT],
    ["POST /events", 401, 403, 201, 201, { ...EVENT, published: true }],
    [`PUT /events/${event.id}`, 401, 403, 200, 200, { ...EVENT, published: true }],
    [`GET /events/${event.id}/registrations`, 401, 403, 200, 200],
    [`DELETE /events/${event.id}/registrations/${any}`, 401, 403, 404, 404],
    [`DELETE /events/${any}`, 401, 403, 404, 404],
    ["GET /retreats/all", 401, 200, 200, 200],
    ["POST /retreats", 401, 201, 201, 201, RETREAT],
    ["POST /retreats", 401, 403, 201, 201, { ...RETREAT, published: true }],
    [`PUT /retreats/${retreat.id}`, 401, 403, 200, 200, { ...RETREAT, published: true }],
    [`DELETE /retreats/${any}`, 401, 403, 404, 404],
    ["PUT /settings", 401, 403, 200, 200, WEEKLY],
    ["GET /messages", 401, 403, 200, 200],
    [`PATCH /messages/${any}`, 401, 403, 404, 404, { done: true }],
    [`DELETE /messages/${any}`, 401, 403, 404, 404],
    ["GET /team", 401, 403, 403, 200],
    ["POST /team/invites", 401, 403, 403, 201, { email: "new@example.com", role: "editor" }],
    [`DELETE /team/invites/${any}`, 401, 403, 403, 404],
    [`PATCH /team/${any}`, 401, 403, 403, 404, { role: "editor" }],
    [`POST /team/${any}/reset`, 401, 403, 403, 404],
    [`DELETE /team/${any}`, 401, 403, 403, 404],
    ["GET /activity", 401, 403, 403, 200],
  ];
  for (const [request, out, editor, admin, superAdmin, body] of rules) {
    const [method, path] = request.split(" ");
    const got = [];
    for (const as of [undefined, "editor", "admin", "super_admin"]) got.push((await call(method, path, { as, body })).status);
    assert.deepEqual(got, [out, editor, admin, superAdmin], request);
  }
  assert.equal((await pool.query("select 1 from registrations where id = $1", [reg.id])).rowCount, 1);
});

test("lets an editor change a draft, but not something published or unpublish it", async () => {
  const { data: draft } = await call("POST", "/events", { as: "editor", body: EVENT });
  assert.equal((await call("PUT", `/events/${draft.id}`, { as: "editor", body: { ...EVENT, title: "Better" } })).data.title, "Better");
  await call("PUT", `/events/${draft.id}`, { as: "admin", body: { ...EVENT, published: true } });
  assert.equal((await call("PUT", `/events/${draft.id}`, { as: "editor", body: { ...EVENT, title: "Hacked" } })).status, 404);
  const [live] = (await call("GET", "/events")).data;
  assert.equal(live.title, "Dinner");
});

test("rejects invalid events and retreats", async () => {
  const field = EVENT.form_fields[0];
  for (const bad of [
    { title: " " }, { starts_at: null }, { ends_at: "2029-01-01T00:00:00Z" }, { capacity: 0 }, { audience: "x" }, { form_fields: [] }, { published: "yes" }, { id: crypto.randomUUID() },
    { form_fields: [field, field] }, { form_fields: [{ ...field, type: "select" }] }, { form_fields: [{ ...field, id: "__proto__" }] }, { form_fields: [{ ...field, label: "" }] },
  ]) assert.equal((await call("POST", "/events", { as: "admin", body: { ...EVENT, ...bad } })).status, 400, JSON.stringify(bad));
  for (const bad of [{ title: "" }, { videos: [{ url: "javascript:alert(1)", youtube: "", title: "x" }] }, { photos: [{ src: "data:image/png;base64,x", caption: "" }] }])
    assert.equal((await call("POST", "/retreats", { as: "admin", body: { ...RETREAT, ...bad } })).status, 400, JSON.stringify(bad));
  assert.equal((await pool.query("select 1 from events union all select 1 from retreats")).rowCount, 0);
});

test("invites a leader with a link that works once", async () => {
  const { data } = await call("POST", "/team/invites", { as: "super_admin", body: { email: "New@Example.com", role: "editor" } });
  assert.ok(!JSON.stringify((await call("GET", "/team", { as: "super_admin" })).data).includes(data.token));
  assert.deepEqual((await call("POST", "/auth/invite/check", { body: { token: data.token } })).data, { email: "new@example.com", role: "editor", name: "", is_reset: false });
  const accept = (password = PASSWORD) => call("POST", "/auth/invite/accept", { body: { token: data.token, name: "Sara", password } });
  assert.equal((await accept("short")).status, 400);
  const both = await Promise.all([accept(), accept()]);
  assert.deepEqual(both.map((r) => r.status).sort(), [200, 400]);
  assert.equal((await me(both.find((r) => r.status === 200).cookie)).role, "editor");
  assert.equal((await login("new@example.com")).status, 200);
});

test("refuses invites that are cancelled, replaced, expired, for existing leaders or for a super admin", async () => {
  const invite = (body) => call("POST", "/team/invites", { as: "super_admin", body });
  const works = async (token) => (await call("POST", "/auth/invite/check", { body: { token } })).status === 200;
  const first = (await invite({ email: "a@example.com", role: "editor" })).data.token;
  const second = (await invite({ email: "a@example.com", role: "admin" })).data.token;
  assert.deepEqual([await works(first), await works(second)], [false, true]);
  const [{ id }] = (await call("GET", "/team", { as: "super_admin" })).data.invites;
  assert.equal((await call("DELETE", `/team/invites/${id}`, { as: "super_admin" })).status, 204);
  assert.equal(await works(second), false);
  const third = (await invite({ email: "a@example.com", role: "admin" })).data.token;
  await pool.query("update invites set expires_at = now()");
  assert.equal(await works(third), false);
  assert.equal((await invite({ email: "admin@example.com", role: "editor" })).status, 409);
  assert.equal((await invite({ email: "b@example.com", role: "super_admin" })).status, 400);
});

test("applies role changes and removals at once, and protects the super admin", async () => {
  const as = "super_admin";
  await call("PATCH", `/team/${ids.admin}`, { as, body: { role: "editor" } });
  assert.equal((await me(cookies.admin)).role, "editor");
  assert.equal((await call("DELETE", `/team/${ids.admin}`, { as })).status, 204);
  assert.equal(await me(cookies.admin), null);
  assert.equal((await login("admin@example.com")).status, 401);
  assert.equal((await call("DELETE", `/team/${ids.super_admin}`, { as })).status, 404);
  assert.equal((await call("PATCH", `/team/${ids.super_admin}`, { as, body: { role: "editor" } })).status, 404);
  const log = (await call("GET", "/activity", { as })).data.map((a) => a.action);
  assert.deepEqual(log, ["Removed admin from the team", "Changed admin's role to editor"]);
});

test("a password change or reset signs out other devices", async () => {
  const other = (await login("editor@example.com")).cookie;
  const change = (current) => call("POST", "/auth/password", { as: "editor", body: { current, next: "a brand new password" } });
  assert.equal((await change("wrong")).status, 400);
  assert.equal((await change(PASSWORD)).status, 204);
  assert.equal(await me(other), null);
  assert.equal((await me(cookies.editor)).role, "editor");

  const { token } = (await call("POST", `/team/${ids.editor}/reset`, { as: "super_admin" })).data;
  const reset = await call("POST", "/auth/invite/accept", { body: { token, name: "ignored", password: PASSWORD } });
  assert.equal(reset.data.user.name, "editor");
  assert.equal(await me(cookies.editor), null);
  assert.equal((await login("editor@example.com")).status, 200);
});

test("the super-admin command makes a working link, and only for one super admin", async () => {
  const run = (email) => promisify(execFile)("node", [".test-build/db/super-admin.js", email]);
  await assert.rejects(run("other@example.com"), /already a super admin/);
  await pool.query("delete from users");
  const token = (await run("Boss@example.com")).stdout.match(/#invite=(\S+)/)[1];
  const { data } = await call("POST", "/auth/invite/accept", { body: { token, name: "Boss", password: PASSWORD } });
  assert.deepEqual([data.user.role, data.user.email], ["super_admin", "boss@example.com"]);
  assert.match((await run("boss@example.com")).stdout, /1 day/);
});

test("saves a message from anyone, and lets an admin finish and delete it", async () => {
  await pool.query("truncate messages");
  const good = { name: " Sara ", email: "Sara@Example.com", phone: "", topic: "bible", team: "", message: "I would like to join" };
  assert.equal((await call("POST", "/messages", { body: good })).status, 204);
  for (const bad of [{ name: " " }, { email: "x" }, { topic: "spam" }, { message: "x".repeat(4001) }, { done: true }])
    assert.equal((await call("POST", "/messages", { body: { ...good, ...bad } })).status, 400, JSON.stringify(bad).slice(0, 30));
  const list = async () => (await call("GET", "/messages", { as: "admin" })).data;
  const [saved, ...rest] = await list();
  assert.deepEqual([saved.name, saved.email, saved.topic, saved.done, rest.length], ["Sara", "sara@example.com", "bible", false, 0]);
  await call("PATCH", `/messages/${saved.id}`, { as: "admin", body: { done: true } });
  assert.equal((await list())[0].done, true);
  assert.equal((await call("DELETE", `/messages/${saved.id}`, { as: "admin" })).status, 204);
  assert.equal((await list()).length, 0);
});

test("refuses a weekly program that ends before it starts", async () => {
  assert.equal((await call("PUT", "/settings", { as: "admin", body: { ...WEEKLY, weekly_end_time: "16:00" } })).status, 400);
});
