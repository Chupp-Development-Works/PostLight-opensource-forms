import { readFileSync } from "node:fs";
import { registerHooks } from "node:module";
import { fileURLToPath } from "node:url";
import { getPlatformProxy } from "wrangler";

// Wrangler bundles fonts, pictures and browser code as text or data. Node needs
// to be told how.
registerHooks({
  load(url, context, next) {
    if (!/\.(woff2|png|svg|client\.js)$/.test(url)) return next(url, context);
    const text = /\.(svg|client\.js)$/.test(url);
    return { format: "module", shortCircuit: true, source: `export default ${JSON.stringify(readFileSync(fileURLToPath(url), text ? "utf8" : "base64"))};` };
  },
});

// Workers have these, but Node only does from version 25.
Uint8Array.prototype.toBase64 ??= function () { return Buffer.from(this).toString("base64"); };
Uint8Array.fromBase64 ??= (text) => new Uint8Array(Buffer.from(text, "base64"));

const { default: worker } = await import("../src/index.js");
const { ensureSchema } = await import("../src/store.js");
export const ORIGIN = "https://forms.test";
export const PASSWORD = "a long test password";
const TABLES = ["settings", "websites", "forms", "answers", "subscribers", "newsletters", "pictures", "activity", "attempts"];

// Stands in for Resend, and does what its documentation says.
class FakeResend {
  contacts = new Map();
  segments = [];
  broadcasts = [];
  emails = [];
  calls = [];
  trouble = null; // (method, path) => { status, body } | "lost before" | "lost after" | undefined

  answer(method, path, body) {
    const ok = (data) => ({ status: 200, body: data });
    const missing = { status: 404, body: { name: "not_found", message: "Not found" } };
    if (path === "/emails") return ok({ id: `email${this.emails.push(body)}` });
    if (path === "/segments") return ok({ id: `segment${this.segments.push(body)}` });
    if (path === "/contacts" && method === "POST") {
      this.contacts.set(body.email, { id: `contact${this.contacts.size}`, email: body.email, first_name: body.first_name, unsubscribed: body.unsubscribed, segments: body.segments.map((one) => one.id) });
      return ok({ id: "contact" });
    }
    if (path.startsWith("/contacts?")) {
      const segment = new URLSearchParams(path.split("?")[1]).get("segment_id");
      return ok({ has_more: false, data: [...this.contacts.values()].filter((one) => one.segments.includes(segment)) });
    }
    if (/^\/segments\/segment\d+$/.test(path)) return this.segments[Number(path.slice(17)) - 1] ? ok({ id: path.slice(10) }) : missing;
    const [, email, segment] = /^\/contacts\/([^/]+)(?:\/segments\/(.+))?$/.exec(path) ?? [];
    if (email) {
      const contact = this.contacts.get(email);
      if (!contact) return missing;
      if (method === "PATCH") Object.assign(contact, body);
      if (segment && method === "POST") contact.segments = [...new Set([...contact.segments, segment])];
      if (segment && method === "DELETE") contact.segments = contact.segments.filter((one) => one !== segment);
      return ok(contact);
    }
    if (path === "/broadcasts") {
      const id = `broadcast${this.broadcasts.length + 1}`;
      this.broadcasts.push({ ...body, id, status: "draft", sends: 0 });
      return ok({ id });
    }
    const [, id, isSend] = /^\/broadcasts\/(\w+)(\/send)?$/.exec(path) ?? [];
    const broadcast = this.broadcasts.find((one) => one.id === id);
    if (!broadcast) return missing;
    if (!isSend) return ok(broadcast);
    broadcast.sends++;
    broadcast.status = "queued";
    return ok({ id });
  }

  async fetch(url, init = {}) {
    const method = init.method ?? "GET";
    const path = decodeURIComponent(String(url).replace("https://api.resend.com", ""));
    this.calls.push(`${method} ${path}`);
    this.watch?.(init.body && JSON.parse(init.body));
    await this.during?.(method, path); // Something else happens while this call is on its way.
    const trouble = this.trouble?.(method, path);
    if (trouble === "lost before") throw new TypeError("connection lost");
    if (trouble?.status) return Response.json(trouble.body, { status: trouble.status });
    const { status, body } = this.answer(method, path, init.body && JSON.parse(init.body));
    if (trouble === "lost after") throw new TypeError("connection lost");
    return Response.json(body, { status });
  }
}

const platform = await getPlatformProxy({ persist: false });
export const stop = () => platform.dispose();

// A fresh install. The database is the real thing, only running locally.
export async function install({ env: extra = {}, access } = {}) {
  const db = platform.env.DB;
  await ensureSchema(db);
  await db.batch(TABLES.map((table) => db.prepare(`DELETE FROM ${table}`)));
  const resend = new FakeResend();
  const outside = []; // Every other request that leaves the Worker.
  const answers = {}; // What other addresses answer: { "https://...": () => Response }
  globalThis.fetch = async (url, init) => {
    if (String(url).startsWith("https://api.resend.com")) return resend.fetch(url, init);
    outside.push({ url: String(url), body: init?.body });
    const key = Object.keys(answers).find((start) => String(url).startsWith(start));
    return key ? answers[key](init) : new Response("", { status: 404 });
  };
  const env = { DB: db, ADMIN_PASSWORD: PASSWORD, RESEND_API_KEY: "re_test", ...extra };
  let cookie = "";
  const app = {
    db, env, resend, outside, answers, access,
    async request(path, { method = "GET", body, headers = {}, cookies = cookie } = {}) {
      const waiting = [];
      const isForm = body && !(typeof body === "string") && !(body instanceof FormData);
      const sent = typeof body === "string" ? body : isForm ? new URLSearchParams(body) : body;
      const request = new Request(ORIGIN + path, {
        method, body: sent, redirect: "manual",
        headers: { Origin: ORIGIN, ...(cookies && { Cookie: cookies }), ...(body && { "Content-Length": "1000" }), ...headers },
      });
      const response = await worker.fetch(request, env, { access: app.access, waitUntil: (work) => waiting.push(work) });
      await Promise.all(waiting);
      return response;
    },
    post: (path, body = {}, options = {}) => app.request(path, { method: "POST", body, ...options }),
    // Someone reads the page behind a link and presses its button.
    press: (path, more = {}) => app.request(path, { method: "POST", body: { _opened: String(Date.now() - 4000), ...more }, cookies: "" }),
    save: (path, data) => app.request(path, { method: "POST", body: JSON.stringify(data), headers: { "Content-Type": "application/json" } }),
    async signIn() {
      const response = await app.post("/manage/login", { password: PASSWORD });
      cookie = response.headers.get("Set-Cookie")?.split(";")[0] ?? "";
      return response;
    },
    signOut() { cookie = ""; },
    minute: (at = Date.now()) => worker.scheduled({ scheduledTime: at }, env, {}),
    one: (sql, ...values) => db.prepare(sql).bind(...values).first(),
    // A website that can send newsletters, with a contact form.
    async website(more = {}) {
      await app.signIn();
      await app.post("/manage/new", { name: "Bakery", domains: "bakery.test", timezone: "America/Chicago" });
      const row = await app.one("SELECT data FROM websites WHERE id = 'bakery'");
      await db.prepare("UPDATE websites SET data = ? WHERE id = 'bakery'").bind(JSON.stringify({ ...JSON.parse(row.data), senderEmail: "hello@bakery.test", address: "PO Box 1", ...more })).run();
      const answer = await (await app.save("/manage/w/bakery/forms/new", {
        name: "Contact", open: true,
        form: { fields: [{ id: "name", type: "name", label: "Name" }, { id: "email", type: "email", label: "Email", required: true }, { id: "message", type: "textarea", label: "Message" }], subscribe: "ask" },
      })).json();
      app.form = /forms\/(\w+)\/share/.exec(answer.to)[1];
      return app;
    },
    // Changes that form, keeping the rest of it.
    async change(changes, form = app.form) {
      const row = await app.one("SELECT name, data, rev FROM forms WHERE id = ?", form);
      return app.save(`/manage/w/bakery/forms/${form}`, { name: row.name, open: true, rev: row.rev, form: { ...JSON.parse(row.data), ...changes } });
    },
    // Someone fills in that form on the bakery's own website.
    answer: (body, headers = {}) => app.post(`/f/${app.form}`, { _time: "9000", ...body }, { cookies: "", headers: { Origin: "https://bakery.test", Accept: "application/json", "CF-Connecting-IP": "1.2.3.4", ...headers } }),
    subscriber: (email) => app.one("SELECT * FROM subscribers WHERE email = ?", email),
    async subscribed(...emails) {
      for (const email of emails) {
        await app.answer({ email, _subscribe: "1" }, { "CF-Connecting-IP": email });
        await app.press(`/confirm/${(await app.subscriber(email)).token}`);
      }
    },
    async draft(more = {}) {
      const { to } = await (await app.save("/manage/w/bakery/newsletters/new", { subject: "News", blocks: [{ type: "text", text: "Hello" }], ...more })).json();
      return to;
    },
  };
  return app;
}
