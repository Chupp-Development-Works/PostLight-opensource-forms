import assert from "node:assert/strict";
import { after, test } from "node:test";
import { install, ORIGIN, PASSWORD, stop } from "./setup.js";
import { allowsOrigin, formProblem, isEmail, readAnswers, readDomains, readForm } from "../src/config.js";
import { renderNewsletter, sendProblem, textOn } from "../src/email.js";
import { createTables } from "../src/store.js";
import { readPeople } from "../src/subscribers.js";
import { isNewer, readChangelog } from "../src/updates.js";

after(stop);
const DAY = 86_400_000;

// Parts

test("web addresses are taken down to the host, and only those may use a form", () => {
  assert.deepEqual(readDomains("https://www.Example.com/contact, *.pages.test\nexample.com localhost:3000"), ["example.com", "*.pages.test", "localhost"]);
  const domains = ["example.com", "*.pages.test"];
  for (const yes of ["https://example.com", "https://www.example.com", "https://a.b.pages.test"]) assert.equal(allowsOrigin(domains, yes), true, yes);
  for (const no of ["https://example.com.evil.test", "https://evilexample.com", "https://shop.example.com", "https://pages.test", "null", "", "javascript:alert(1)"]) assert.equal(allowsOrigin(domains, no), false, no);
});

test("a form keeps the names of its fields and drops anything unknown", () => {
  const form = readForm({ fields: [{ id: "email", type: "email", label: "Your email", evil: 1 }, { id: "email", type: "nonsense", label: "Same id" }, { id: "_time", type: "select", label: "Größe", options: ["S", "S", " M "] }], subscribe: "whatever" });
  assert.deepEqual(form.fields.map((field) => field.id), ["email", "same-id", "gro-e"]);
  assert.equal(form.fields[1].type, "text");
  assert.deepEqual(form.fields[2].options, ["S", "M"]);
  assert.equal(form.fields[0].evil, undefined);
  assert.equal(form.subscribe, "off");
});

test("addresses that can't exist are told apart from unusual ones", () => {
  for (const yes of ["a@b.co", "ana+news@mail.example.com", "o'brien@x.test", "jo@münchen.example", "a_b-c.d@x-y.test"]) assert.equal(isEmail(yes), true, yes);
  for (const no of ["ana@example.com.", "ana@example", "ana@.com", "ana..b@x.test", ".ana@x.test", "ana.@x.test", "ana@-x.test", "ana@x..test", "a b@x.test", "ana@x.t"]) assert.equal(isEmail(no), false, no);
});

test("answers are checked against the form", () => {
  const form = readForm({ fields: [{ id: "e", type: "email", label: "E", required: true }, { id: "c", type: "radio", label: "C", options: ["a", "b"] }, { id: "m", type: "checks", label: "M", options: ["x", "y"] }, { id: "n", type: "number", label: "N" }] });
  const read = (data) => readAnswers(form, (id) => [data[id] ?? []].flat());
  assert.deepEqual(Object.keys(read({ c: "z", m: ["x", "q"], n: "1e" }).problems), ["e", "c", "m", "n"]);
  assert.deepEqual(read({ e: " a@b.co ", c: "a", m: ["y", "x"], n: "-1.5" }), { problems: {}, answers: [
    { id: "e", label: "E", type: "email", value: "a@b.co" }, { id: "c", label: "C", type: "radio", value: "a" }, { id: "m", label: "M", type: "checks", value: ["y", "x"] }, { id: "n", label: "N", type: "number", value: "-1.5" }] });
});

const EVENT = { fields: [
  { id: "topic", type: "select", label: "Topic", options: ["Order", "Catering"] },
  { id: "event", type: "radio", label: "Event", options: ["Wedding", "Other"], required: true, when: { field: "topic", is: ["Catering"] } },
  { id: "which", type: "text", label: "Which", required: true, when: { field: "event", is: ["Other"] } },
  { id: "terms", type: "check", label: "Terms", when: { field: "event", is: ["Wedding", "Other"] } },
] };

test("a field that depends on an answer only counts when it was shown", () => {
  const form = readForm(EVENT);
  assert.equal(formProblem("Event", form), null);
  const read = (data) => { const { answers, problems } = readAnswers(form, (id) => [data[id] ?? []].flat()); return [answers.map((one) => one.id), Object.keys(problems)]; };
  assert.deepEqual(read({ topic: "Order" }), [["topic"], []]);
  assert.deepEqual(read({ topic: "Catering" }), [["topic"], ["event"]]);
  assert.deepEqual(read({ topic: "Catering", event: "Other" }), [["topic", "event"], ["which"]]);
  // Filled in, and then the first answer was changed back. All of what hung on it goes.
  assert.deepEqual(read({ topic: "Order", event: "Other", which: "Picnic", terms: "Yes" }), [["topic"], []]);
});

test("a field can only wait for an answer that exists, above it", () => {
  const problem = (change) => { const form = structuredClone(EVENT); change(form.fields); return formProblem("Event", readForm(form)); };
  assert.match(problem((fields) => fields.reverse()), /has to come after/);
  assert.match(problem((fields) => fields.shift()), /Choose the question that "Event"/);
  assert.match(problem((fields) => { fields[0].options[1] = "Parties"; }), /"Catering", but "Topic"/);
  assert.match(problem((fields) => { fields[1].when.is = []; }), /Choose the answers/);
  assert.match(problem((fields) => { fields[1].when = { field: "event", is: ["Other"] }; }), /has to come after/);
});

const SITE = { name: "Bakery", accent: "#2456c4", address: "PO Box 1", logo: "" };
const letter = (blocks, isLive = true) => renderNewsletter(SITE, { subject: "News", preview: "", blocks }, { origin: ORIGIN, isLive });

test("a newsletter escapes what's typed and formats the rest", () => {
  const { html, text } = letter([{ type: "text", text: "**Bold** and *it* <img src=x onerror=alert(1)> [menu](https://a.test/?x=1&y=2) [bad](javascript:alert(1))\n\n- one\n- two" }]);
  assert.match(html, /<strong>Bold<\/strong> and <em>it<\/em> &lt;img src=x/);
  assert.match(html, /<a href="https:\/\/a\.test\/\?x=1&amp;y=2"[^>]*>menu<\/a>/);
  assert.doesNotMatch(html, /href="javascript/);
  assert.match(html, /<li[^>]*>one<\/li><li[^>]*>two<\/li>/);
  assert.match(text, /Bold and it .* menu \(https:\/\/a\.test\/\?x=1&y=2\)/);
});

test("a newsletter always has an unsubscribe link and an address, and lets no other code through to Resend", () => {
  const { html, text } = letter([{ type: "text", text: "Hi {{name|friend}}, {{{RESEND_UNSUBSCRIBE_URL}}} {{{contact.email}}}" }]);
  assert.deepEqual(html.match(/\{\{\{[^}]*\}\}\}/g), ["{{{contact.first_name|friend}}}", "{{{RESEND_UNSUBSCRIBE_URL}}}"]);
  assert.deepEqual(text.match(/\{\{\{[^}]*\}\}\}/g), ["{{{contact.first_name|friend}}}", "{{{RESEND_UNSUBSCRIBE_URL}}}"]);
  assert.match(html, /PO Box 1/);
  assert.doesNotMatch(letter([{ type: "text", text: "Hi {{name|friend}}" }], false).html, /\{\{/);
});

test("a newsletter that isn't finished can't go out", () => {
  assert.match(sendProblem({ subject: "", blocks: [] }), /subject/);
  assert.match(sendProblem({ subject: "A", blocks: [{ type: "line" }] }), /Write something/);
  assert.match(sendProblem({ subject: "A", blocks: [{ type: "text", text: "a" }, { type: "button", text: "Go", link: "" }] }), /button/);
  assert.equal(sendProblem({ subject: "A", blocks: [{ type: "text", text: "a" }] }), null);
});

test("button text is readable on any color", () => {
  assert.equal(textOn("#ffd400"), "#111111");
  assert.equal(textOn("#2456c4"), "#ffffff");
});

test("a list from elsewhere leaves out everyone who opted out", () => {
  const emails = (text) => readPeople(text).people.map((one) => one.email);
  assert.deepEqual(emails('Email Address,First Name,Status\nA@x.test,"Lee, A",subscribed\nb@x.test,B,Unsubscribed\nc@x.test,C,cleaned'), ["a@x.test"]);
  assert.equal(readPeople('Email,First Name\na@x.test,"Lee, ""A"""').people[0].name, 'Lee, "A"');
  assert.deepEqual(emails("email;unsubscribed\na@x.test;false\nb@x.test;true"), ["a@x.test"]);
  assert.deepEqual(emails("Email,Accepts Email Marketing\na@x.test,yes\nb@x.test,no"), ["a@x.test"]);
  assert.deepEqual(emails("a@x.test, Ann, unsubscribed\nb@x.test, Ben\nb@x.test"), ["b@x.test"]);
  assert.deepEqual(readPeople("b@x.test, Ben").people, [{ email: "b@x.test", name: "Ben" }]);
});

test("the list of versions is read from the changelog", () => {
  assert.deepEqual(readChangelog("# Changes\n\n## 0.10.0\n\n- **New** thing\n\n## Notes\n- no\n\n## 0.9.0\n- Old"), [{ version: "0.10.0", changes: ["New thing"] }, { version: "0.9.0", changes: ["Old"] }]);
  assert.equal(isNewer("0.10.0", "0.9.9"), true);
  assert.equal(isNewer("1.0.0", "1.0.0"), false);
});

// Forms

test("an answer from the website lands in the inbox", async () => {
  const app = await (await install()).website();
  const response = await app.answer({ name: "Ana", email: "ana@x.test", message: "<b>Hi</b>", _page: "https://bakery.test/contact" });
  assert.equal(response.headers.get("Access-Control-Allow-Origin"), "https://bakery.test");
  assert.equal((await response.json()).ok, true);
  const { code } = await app.one("SELECT code FROM answers WHERE done = 0");
  const page = await (await app.request(`/manage/w/bakery/inbox/${code}`)).text();
  assert.match(page, /&lt;b&gt;Hi&lt;\/b&gt;/);
  assert.match(page, /https:\/\/bakery\.test\/contact/);
  assert.equal(await app.subscriber("ana@x.test"), null); // They didn't tick the box.
});

test("other websites can't use the form, and are told why", async () => {
  const app = await (await install()).website();
  for (const origin of ["https://evil.test", "null", ""]) {
    const response = await app.answer({ email: "a@x.test" }, { Origin: origin });
    assert.equal(response.status, 403, origin);
  }
  assert.equal((await app.one("SELECT COUNT(*) AS n FROM answers")).n, 0);
});

test("bots end up in Spam without noticing, and set nothing off", async () => {
  const app = await (await install()).website({ webhook: "https://hook.test/x" });
  assert.equal((await (await app.answer({ email: "a@x.test", mail_subject: "x", _subscribe: "1" })).json()).ok, true);
  assert.equal((await (await app.answer({ email: "b@x.test", _time: "300", _subscribe: "1" })).json()).ok, true);
  await app.answer({ email: "c@x.test", _leave_empty: "x" }); // In HTML copied from version 0.1.
  assert.equal((await app.one("SELECT COUNT(*) AS n FROM answers WHERE done = 3")).n, 3);
  assert.equal((await app.one("SELECT COUNT(*) AS n FROM subscribers")).n, 0);
  assert.equal(app.outside.length, 0);
  // The owner can see what gave them away.
  const why = async (email) => (await app.request(`/manage/w/bakery/inbox/${(await app.one("SELECT code FROM answers WHERE email = ?", email)).code}`)).text();
  assert.match(await why("a@x.test"), /hidden field/);
  assert.match(await why("b@x.test"), /two seconds/);
});

test("every form has the hidden field, and a plain one works as it's given", async () => {
  const app = await (await install()).website();
  const { html } = await (await app.request(`/f/${app.form}.json`)).json();
  const share = await (await app.request(`/manage/w/bakery/forms/${app.form}/share`)).text();
  for (const text of [html, await (await app.request(`/f/${app.form}`)).text(), share]) assert.match(text, /name=(?:"|&quot;)mail_subject/);
  // Left empty, the way a browser sends it.
  await app.answer({ email: "ana@x.test", mail_subject: "" });
  assert.equal((await app.one("SELECT done FROM answers")).done, 0);
});

test("a virus scanner that presses buttons can't confirm or unsubscribe anyone", async () => {
  const app = await (await install()).website();
  await app.answer({ email: "ana@x.test", _subscribe: "1" });
  const { token } = await app.subscriber("ana@x.test");
  const status = async () => (await app.subscriber("ana@x.test")).status;
  const tries = [{ _opened: String(Date.now()) }, { mail_subject: "x" }, { _opened: "" }];
  for (const body of tries) {
    const response = await app.press(`/confirm/${token}`, body);
    assert.match(await response.text(), /once more/);
    assert.equal(await status(), "pending");
  }
  await app.press(`/confirm/${token}`);
  assert.equal(await status(), "active");
  for (const body of tries) await app.press(`/unsubscribe/${token}`, body);
  assert.equal(await status(), "active");
  await app.press(`/unsubscribe/${token}`);
  assert.equal(await status(), "unsubscribed");
});

test("a flood from one visitor is stopped", async () => {
  const app = await (await install()).website();
  const statuses = [];
  for (let i = 0; i < 12; i++) statuses.push((await app.answer({ email: "a@x.test" })).status);
  assert.deepEqual(statuses.slice(-3), [200, 429, 429]);
  assert.equal((await app.one("SELECT COUNT(*) AS n FROM answers")).n, 10);
});

test("Turnstile is asked when it's set up, and a failed check keeps the answer out", async () => {
  const app = await (await install()).website({ turnstileKey: "site", turnstileSecret: "secret" });
  let success = false;
  app.answers["https://challenges.cloudflare.com"] = () => Response.json({ success });
  assert.equal((await app.answer({ email: "a@x.test" })).status, 403);
  assert.equal((await app.answer({ email: "a@x.test", "cf-turnstile-response": "t" })).status, 403);
  success = true;
  assert.equal((await app.answer({ email: "a@x.test", "cf-turnstile-response": "t" })).status, 200);
  assert.equal((await app.one("SELECT COUNT(*) AS n FROM answers")).n, 1);
});

test("the form's own page shows a logo, but not the website's name", async () => {
  const app = await (await install()).website();
  const main = async (path) => /<main>.*<\/main>/s.exec(await (await app.request(path)).text())[0];
  for (const path of [`/f/${app.form}`, `/f/${app.form}/thanks`]) assert.doesNotMatch(await main(path), /Bakery/);
  await app.db.prepare("UPDATE websites SET data = json_set(data, '$.logo', ?)").bind("a".repeat(24)).run();
  assert.match(await main(`/f/${app.form}`), /<img src="\/picture\/a+" alt="Bakery">/);
});

test("a plain HTML form works without a script", async () => {
  const app = await (await install()).website();
  const bad = await app.answer({ email: "nope", name: "Ana" }, { Accept: "text/html" });
  assert.equal(bad.status, 422);
  assert.match(await bad.text(), /value="Ana"/);
  const good = await app.answer({ email: "a@x.test" }, { Accept: "text/html" });
  assert.equal(good.status, 303);
  assert.equal(good.headers.get("Location"), `/f/${app.form}/thanks`);
});

test("an answer is kept when it can't be sent on", async () => {
  const app = await (await install()).website({ webhook: "https://hook.test/x" });
  app.answers["https://hook.test"] = () => new Response("", { status: 500 });
  await app.answer({ email: "a@x.test", message: "@everyone" });
  assert.match((await app.one("SELECT problem FROM answers")).problem, /HTTP 500/);
  assert.deepEqual(JSON.parse(app.outside[0].body).allowed_mentions, { parse: [] });
});

const REPLY = { on: true, subject: "We got it", text: "Hi {{name|there}},\n\nSee [our hours](https://bakery.test/hours)." };

test("the automatic reply goes to whoever filled it in, and can't be used to send them anything else", async () => {
  const app = await (await install()).website({ replyTo: "ask@bakery.test" });
  assert.equal((await app.change({ reply: REPLY })).status, 200);
  await app.answer({ name: "Ana Lee", email: "ana@x.test", message: "Buy pills at evil.test" });
  const [email] = app.resend.emails;
  assert.deepEqual([email.to, email.subject, email.reply_to, email.headers["Auto-Submitted"]], [["ana@x.test"], "We got it", "ask@bakery.test", "auto-replied"]);
  assert.match(email.text, /^Hi Ana,/);
  assert.match(email.html, /Hi Ana,.*href="https:\/\/bakery\.test\/hours"/s);
  assert.doesNotMatch(email.html + email.text, /evil|pills|nsubscribe|\{\{/);

  // A name can't carry a link or a message.
  for (const name of ["evil.test", "https://evil.test", "<b>x</b>", "{{{contact.email}}}"]) await app.answer({ name, email: `${app.resend.emails.length}@x.test` }, { "CF-Connecting-IP": "5.5.5.5" });
  assert.equal(app.resend.emails.length, 5);
  for (const one of app.resend.emails.slice(1)) assert.match(one.text, /^Hi there,/);

  // Not to bots, and not without end to one address.
  await app.answer({ email: "bot@x.test", _leave_empty: "x" });
  for (let i = 0; i < 5; i++) await app.answer({ email: "Ana@x.test" }, { "CF-Connecting-IP": `6.6.6.${i}` });
  assert.equal(app.resend.emails.filter((one) => /^ana@/i.test(one.to[0])).length, 3);
  assert.equal(app.resend.emails.some((one) => one.to[0] === "bot@x.test"), false);
});

test("a reply that can't go out is noted with the answer, and the answer is kept", async () => {
  const app = await (await install()).website();
  await app.change({ reply: REPLY });
  app.resend.trouble = () => ({ status: 429, body: { name: "daily_quota_exceeded" } });
  assert.equal((await app.answer({ email: "a@x.test" })).status, 200);
  assert.equal((await app.answer({ email: "b@x.test" })).status, 200);
  assert.equal(app.resend.calls.length, 1); // The second doesn't even ask, since the limit is known.
  const { results } = await app.db.prepare("SELECT problem FROM answers").all();
  for (const { problem } of results) assert.match(problem, /automatic reply: Resend's daily limit/);
});

test("a form can send its answers to an address of its own", async () => {
  const sent = [];
  const app = await (await install({ env: { EMAIL: { send: async (email) => sent.push(email.to) } } })).website();
  assert.match((await (await app.change({ emailTo: "orders@bakery.test" })).json()).problem, /Email from/);
  await app.db.prepare("UPDATE websites SET data = json_set(data, '$.emailTo', 'all@bakery.test', '$.emailFrom', 'forms@bakery.test')").run();
  await app.answer({ email: "a@x.test" });
  assert.equal((await app.change({ emailTo: "orders@bakery.test" })).status, 200);
  await app.answer({ email: "a@x.test" });
  assert.deepEqual(sent, ["all@bakery.test", "orders@bakery.test"]);
});

test("a copy of a form stands on its own and starts closed", async () => {
  const app = await (await install()).website();
  await app.change({ thanks: "Merci" });
  const response = await app.post(`/manage/w/bakery/forms/${app.form}/copy`);
  const id = /forms\/(\w+)\?/.exec(response.headers.get("Location"))[1];
  assert.notEqual(id, app.form);
  const copy = await app.one("SELECT * FROM forms WHERE id = ?", id);
  assert.deepEqual([copy.name, copy.open, copy.rev, JSON.parse(copy.data).thanks, JSON.parse(copy.data).websiteId], ["Contact copy", 0, 1, "Merci", undefined]);
  assert.equal((await app.request(`/f/${id}`)).status, 404);
});

test("a form saved by an older version still works", async () => {
  const app = await (await install()).website();
  await app.db.prepare("UPDATE forms SET data = json_remove(data, '$.reply', '$.emailTo')").run();
  assert.equal((await app.answer({ email: "a@x.test" })).status, 200);
  assert.equal((await app.request(`/manage/w/bakery/forms/${app.form}`)).status, 200);
});

test("a download can't run formulas in a spreadsheet", async () => {
  const app = await (await install()).website();
  await app.answer({ email: "a@x.test", name: "=HYPERLINK(1)", message: 'say "hi"' });
  const csv = await (await app.request("/manage/w/bakery/inbox/export")).text();
  assert.match(csv, /"'=HYPERLINK\(1\)"/);
  assert.match(csv, /"say ""hi"""/);
});

test("pictures come back as they went in, and only pictures get in", async () => {
  const app = await (await install()).website();
  const upload = (type, bytes) => {
    const body = new FormData();
    body.set("picture", new File([bytes], "p", { type }));
    return app.post("/manage/w/bakery/newsletters/picture", body);
  };
  const bytes = crypto.getRandomValues(new Uint8Array(50_000));
  const { picture } = await (await upload("image/png", bytes)).json();
  const { servePicture } = await import("../src/store.js");
  const response = await servePicture(app.db, picture);
  assert.equal(response.headers.get("Content-Type"), "image/png");
  assert.deepEqual(new Uint8Array(await response.arrayBuffer()), bytes);
  for (const type of ["image/svg+xml", "text/html"]) assert.equal((await upload(type, bytes)).status, 400, type);
});

test("two people can't overwrite each other's form", async () => {
  const app = await (await install()).website();
  const form = { fields: [{ id: "email", type: "email", label: "Email" }] };
  assert.equal((await app.save(`/manage/w/bakery/forms/${app.form}`, { name: "One", form, rev: 1 })).status, 200);
  assert.equal((await app.save(`/manage/w/bakery/forms/${app.form}`, { name: "Two", form, rev: 1 })).status, 409);
});

// Subscribers

test("nobody is subscribed before they press the button in the email's page", async () => {
  const app = await (await install()).website();
  await app.answer({ name: "Ana Lee", email: "Ana@x.test", _subscribe: "1" });
  assert.equal(app.resend.emails.length, 1);
  const { token } = await app.subscriber("ana@x.test");
  assert.match(app.resend.emails[0].text, new RegExp(`${ORIGIN}/confirm/${token}`));
  await app.request(`/confirm/${token}`); // A mail scanner opening the link.
  assert.equal((await app.subscriber("ana@x.test")).status, "pending");
  assert.equal(app.resend.contacts.size, 0);
  await app.press(`/confirm/${token}`);
  const row = await app.subscriber("ana@x.test");
  assert.deepEqual([row.status, row.sync], ["active", 0]);
  assert.deepEqual(app.resend.contacts.get("ana@x.test"), { id: "contact0", email: "ana@x.test", first_name: "Ana", unsubscribed: false, segments: ["segment1"] });
});

test("a form can't be used to fill someone's inbox, and doesn't tell who's on the list", async () => {
  const app = await (await install()).website();
  await app.subscribed("ana@x.test");
  const known = await (await app.answer({ email: "ana@x.test", _subscribe: "1" })).json();
  const fresh = await (await app.answer({ email: "ben@x.test", _subscribe: "1" })).json();
  assert.deepEqual(known, fresh);
  for (let i = 0; i < 5; i++) await app.answer({ email: "ben@x.test", _subscribe: "1" });
  assert.equal(app.resend.emails.filter((email) => email.to[0] === "ben@x.test").length, 3);
});

test("a link from an old email stops working", async () => {
  const app = await (await install()).website();
  await app.answer({ email: "ana@x.test", _subscribe: "1" });
  const { token } = await app.subscriber("ana@x.test");
  await app.db.prepare("UPDATE subscribers SET asked_at = asked_at - ?").bind(8 * DAY).run();
  assert.equal((await app.press(`/confirm/${token}`)).status, 404);
  assert.equal((await app.subscriber("ana@x.test")).status, "pending");
});

test("Resend's daily limit is waited out, and the email still goes", async () => {
  const app = await (await install()).website();
  app.resend.trouble = (method, path) => path === "/emails" && { status: 429, body: { name: "daily_quota_exceeded", message: "..." } };
  await app.answer({ email: "ana@x.test", _subscribe: "1" });
  const now = Date.now();
  const calls = app.resend.calls.length;
  await app.minute(now);
  assert.equal(app.resend.calls.filter((call) => call === "POST /emails").length, 1, `no second try today (${calls})`);
  app.resend.trouble = null;
  await app.minute(now + DAY);
  assert.equal(app.resend.emails.length, 1);
});

test("an address that Resend refuses doesn't hold up the people after it", async () => {
  const app = await (await install()).website();
  const refused = { status: 422, body: { name: "validation_error", message: "Invalid `to` field. The email address needs to follow the `email@example.com` format." } };
  let isAway = true;
  app.resend.trouble = () => (isAway ? "lost before" : undefined);
  for (const email of ["odd@x.test", "fine@x.test"]) await app.answer({ email, _subscribe: "1" });
  isAway = false;
  app.resend.trouble = () => (app.resend.sending === "odd@x.test" ? refused : undefined);
  app.resend.watch = (body) => { app.resend.sending = body?.to?.[0] ?? body?.email; };
  await app.minute(Date.now() + 5 * 60_000);
  assert.deepEqual(app.resend.emails.map((email) => email.to[0]), ["fine@x.test"]);
  const odd = await app.subscriber("odd@x.test");
  assert.deepEqual([odd.mail, /Invalid/.test(odd.problem)], [0, true]);

  // The same for people you add yourself.
  await app.post("/manage/w/bakery/subscribers/add", { people: "odd2@x.test\nfine2@x.test", agreed: "1" });
  app.resend.trouble = () => (app.resend.sending === "odd2@x.test" ? { status: 422, body: { name: "validation_error", message: "Invalid email" } } : undefined);
  await app.minute(Date.now() + 10 * 60_000);
  assert.equal(app.resend.contacts.has("fine2@x.test"), true);
  assert.match(await (await app.request("/manage/w/bakery/subscribers")).text(), /Resend says: Invalid email/);
});

test("who signs up before Resend is connected gets a link that still works", async () => {
  const app = await (await install()).website();
  app.env.RESEND_API_KEY = "";
  await app.answer({ email: "ana@x.test", _subscribe: "1" });
  await app.db.prepare("UPDATE subscribers SET asked_at = asked_at - ?").bind(10 * DAY).run();
  await app.minute();
  assert.equal(app.resend.emails.length, 0);
  app.env.RESEND_API_KEY = "re_test";
  await app.minute();
  assert.equal(app.resend.emails.length, 1);
  await app.press(`/confirm/${(await app.subscriber("ana@x.test")).token}`);
  assert.equal((await app.subscriber("ana@x.test")).status, "active");
});

test("leaving takes someone off the list in Resend, even if Resend is away at first", async () => {
  const app = await (await install()).website();
  await app.subscribed("ana@x.test");
  app.resend.trouble = () => "lost before";
  const { token } = await app.subscriber("ana@x.test");
  await app.press(`/unsubscribe/${token}`);
  assert.deepEqual(app.resend.contacts.get("ana@x.test").segments, ["segment1"]);
  // They sign up again but never confirm. They still have to come off.
  await app.answer({ email: "ana@x.test", _subscribe: "1" });
  app.resend.trouble = null;
  await app.minute(Date.now() + 2 * 60_000);
  assert.deepEqual(app.resend.contacts.get("ana@x.test").segments, []);
  assert.equal((await app.subscriber("ana@x.test")).status, "pending");
});

test("whoever left isn't added again by a list, here or in Resend", async () => {
  const app = await (await install()).website();
  await app.subscribed("ana@x.test");
  await app.press(`/unsubscribe/${(await app.subscriber("ana@x.test")).token}`);
  app.resend.contacts.set("ben@x.test", { id: "b", email: "ben@x.test", unsubscribed: true, segments: [] });
  const body = new FormData();
  body.set("people", "ana@x.test\nben@x.test\ncleo@x.test");
  body.set("agreed", "1");
  await app.post("/manage/w/bakery/subscribers/add", body);
  await app.minute();
  assert.equal((await app.subscriber("ana@x.test")).status, "unsubscribed");
  assert.equal((await app.subscriber("ben@x.test")).status, "unsubscribed");
  assert.deepEqual(app.resend.contacts.get("ben@x.test"), { id: "b", email: "ben@x.test", unsubscribed: true, segments: [] });
  assert.equal((await app.subscriber("cleo@x.test")).status, "active");
  assert.deepEqual(app.resend.contacts.get("cleo@x.test").segments, ["segment1"]);
});

test("who unsubscribes in Resend leaves here too, and can come back by confirming", async () => {
  const app = await (await install()).website();
  await app.subscribed("ana@x.test", "ben@x.test");
  app.resend.contacts.get("ana@x.test").unsubscribed = true;
  await app.minute();
  assert.equal((await app.subscriber("ana@x.test")).status, "unsubscribed");
  assert.equal((await app.subscriber("ben@x.test")).status, "active");
  await app.subscribed("ana@x.test");
  assert.equal(app.resend.contacts.get("ana@x.test").unsubscribed, false);
});

test("people who never confirm are forgotten, but not that someone left", async () => {
  const app = await (await install()).website();
  await app.subscribed("ana@x.test");
  await app.press(`/unsubscribe/${(await app.subscriber("ana@x.test")).token}`);
  for (const email of ["ana@x.test", "ben@x.test"]) await app.answer({ email, _subscribe: "1" });
  const later = Math.ceil((Date.now() + 15 * DAY) / 3_600_000) * 3_600_000;
  await app.minute(later);
  assert.equal((await app.subscriber("ana@x.test")).status, "unsubscribed");
  assert.equal(await app.subscriber("ben@x.test"), null);
});

// Newsletters

const WELCOME = { on: true, subject: "Welcome", text: "Hi {{name|there}}, good to have you." };

test("the welcome email goes out once, after confirming, and has a link that unsubscribes", async () => {
  const app = await (await install()).website({ welcome: WELCOME });
  await app.answer({ name: "Ana Lee", email: "ana@x.test", _subscribe: "1" });
  assert.equal(app.resend.emails.length, 1); // Only the one to confirm.
  const { token } = await app.subscriber("ana@x.test");
  await app.press(`/confirm/${token}`);
  await app.press(`/confirm/${token}`);
  await app.minute();
  assert.equal(app.resend.emails.length, 2);
  const welcome = app.resend.emails[1];
  assert.match(welcome.text, /^Hi Ana, good to have you\./);
  assert.match(welcome.text, /PO Box 1/);
  assert.equal(welcome.headers["List-Unsubscribe"], `<${ORIGIN}/unsubscribe/${token}>`);
  assert.match(welcome.html, new RegExp(`href="${ORIGIN}/unsubscribe/${token}"`));
  // What a mail app's own button does.
  await app.post(`/unsubscribe/${token}`, { "List-Unsubscribe": "One-Click" }, { cookies: "", headers: { Origin: "" } });
  assert.equal((await app.subscriber("ana@x.test")).status, "unsubscribed");
  // People you add yourself don't get one.
  await app.post("/manage/w/bakery/subscribers/add", { people: "ben@x.test", agreed: "1" });
  await app.minute();
  assert.equal(app.resend.emails.length, 2);
});

test("a welcome email waits for Resend, but not for someone who has left", async () => {
  const app = await (await install()).website({ welcome: WELCOME });
  let isAway = false;
  app.resend.trouble = () => (isAway ? "lost before" : undefined);
  for (const email of ["ana@x.test", "ben@x.test"]) await app.answer({ email, _subscribe: "1" });
  isAway = true;
  for (const email of ["ana@x.test", "ben@x.test"]) await app.press(`/confirm/${(await app.subscriber(email)).token}`);
  await app.press(`/unsubscribe/${(await app.subscriber("ben@x.test")).token}`);
  isAway = false;
  await app.minute(Date.now() + 5 * 60_000);
  await app.minute(Date.now() + 10 * 60_000);
  assert.deepEqual(app.resend.emails.filter((email) => email.subject === "Welcome").map((email) => email.to[0]), ["ana@x.test"]);
  const ana = await app.subscriber("ana@x.test");
  assert.deepEqual([ana.mail, ana.sync, ana.problem], [0, 0, ""]);
});

test("a newsletter goes out once, to that website's list", async () => {
  const app = await (await install()).website();
  await app.subscribed("ana@x.test", "ben@x.test");
  const draft = await app.draft();
  await Promise.all([app.post(`${draft}/send`), app.post(`${draft}/send`)]);
  await app.minute(Date.now() + 5 * 60_000);
  assert.deepEqual(app.resend.broadcasts.map((one) => [one.segment_id, one.from, one.sends]), [["segment1", "Bakery <hello@bakery.test>", 1]]);
  const row = await app.one("SELECT status, people FROM newsletters");
  assert.deepEqual([row.status, row.people], ["sent", 2]);
});

test("past newsletters are on the web only if you want, and only the sent ones", async () => {
  const app = await (await install()).website();
  await app.subscribed("ana@x.test");
  const page = async (path) => { const response = await app.request(path, { cookies: "" }); return [response.status, await response.text()]; };
  const first = await app.draft({ subject: "First", blocks: [{ type: "text", text: "Hi {{name|there}}" }] });
  await app.post(`${first}/send`);
  assert.doesNotMatch(app.resend.broadcasts[0].html, /on the web/);
  assert.equal((await page("/news/bakery"))[0], 404);
  const id = first.split("/").at(-1);
  assert.equal((await page(`/news/bakery/${id}`))[0], 404);

  await app.db.prepare("UPDATE websites SET data = json_set(data, '$.archive', json('true'))").run();
  const second = await app.draft({ subject: "Second" });
  const secret = await app.draft({ subject: "Secret" });
  await app.draft({ subject: "Unfinished" });
  await app.post(`${secret}/web`);
  for (const one of [second, secret]) await app.post(`${one}/send`);
  assert.match(app.resend.broadcasts[1].html, new RegExp(`${ORIGIN}/news/bakery/${second.split("/").at(-1)}"`));
  assert.doesNotMatch(app.resend.broadcasts[2].html, /on the web/);

  const [, list] = await page("/news/bakery");
  assert.deepEqual(list.match(/(?<=\d">)[^<]+(?=<\/a>)/g), ["Second", "First"]);
  const [status, text] = await page(`/news/bakery/${id}`);
  assert.equal(status, 200);
  assert.match(text, /Hi there/);
  assert.doesNotMatch(text, /nsubscribe|PO Box|\{\{/);
  assert.equal((await page(`/news/bakery/${secret.split("/").at(-1)}`))[0], 404);
  await app.post("/manage/new", { name: "Other", domains: "other.test", timezone: "UTC" });
  await app.db.prepare("UPDATE websites SET data = json_set(data, '$.archive', json('true'))").run();
  assert.equal((await page(`/news/other/${id}`))[0], 404);
});

test("a database from the first version gets what's new", async () => {
  const app = await (await install()).website();
  const to = await app.draft();
  await app.db.prepare("ALTER TABLE newsletters DROP COLUMN hidden").run();
  await app.db.prepare("ALTER TABLE answers DROP COLUMN caught").run();
  await Promise.all([createTables(app.db), createTables(app.db)]);
  await createTables(app.db);
  assert.equal((await app.one("SELECT hidden FROM newsletters")).hidden, 0);
  assert.equal((await app.answer({ email: "a@x.test" })).status, 200);
  assert.equal((await app.one("SELECT caught FROM answers")).caught, "");
  assert.equal((await app.request(to)).status, 200);
});

test("a lost answer never makes it go out twice", async () => {
  for (const [path, how] of [["/send", "lost after"], ["/send", "lost before"], ["/broadcasts", "lost after"], ["/broadcasts", "lost before"]]) {
    const app = await (await install()).website();
    await app.subscribed("ana@x.test");
    let isFirst = true;
    app.resend.trouble = (method, at) => {
      if (method !== "POST" || !at.endsWith(path) || !isFirst) return undefined;
      isFirst = false;
      return how;
    };
    await app.post(`${await app.draft()}/send`);
    assert.equal((await app.one("SELECT status FROM newsletters")).status, "sending", `${path} ${how}`);
    await app.minute(Date.now() + 60_000); // Too soon, someone might still be on it.
    for (const minutes of [3, 6, 9]) await app.minute(Date.now() + minutes * 60_000);
    assert.equal(app.resend.broadcasts.reduce((sum, one) => sum + one.sends, 0), 1, `${path} ${how}`);
    assert.equal((await app.one("SELECT status FROM newsletters")).status, "sent", `${path} ${how}`);
  }
});

test("the run every minute keeps out of a send that's under way", async () => {
  const app = await (await install()).website();
  await app.subscribed("ana@x.test");
  for (const busy of ["POST /broadcasts", "POST /broadcasts/broadcast1/send"]) {
    let isFirst = true;
    app.resend.during = async (method, path) => {
      if (`${method} ${path}` !== busy || !isFirst) return;
      isFirst = false;
      await app.minute();
    };
    app.resend.broadcasts = [];
    await app.post(`${await app.draft()}/send`);
    assert.equal(isFirst, false);
    assert.deepEqual(app.resend.broadcasts.map((one) => one.sends), [1], busy);
  }
});

test("if Resend refuses it, it's a draft again and says why", async () => {
  const app = await (await install()).website();
  await app.subscribed("ana@x.test");
  app.resend.trouble = (method, path) => path === "/broadcasts" && { status: 403, body: { name: "validation_error", message: "The bakery.test domain is not verified." } };
  const draft = await app.draft();
  await app.post(`${draft}/send`);
  assert.match(await (await app.request(draft)).text(), /It wasn&#39;t sent\.|It wasn't sent\. Resend says: The bakery\.test domain is not verified\./);
  assert.equal((await app.one("SELECT status FROM newsletters")).status, "draft");
});

test("a scheduled one waits for its time, and for people who just joined", async () => {
  const app = await (await install()).website();
  await app.subscribed("ana@x.test");
  const draft = await app.draft();
  const at = Math.ceil((Date.now() + 2 * DAY) / 60_000) * 60_000;
  const local = new Date(at).toLocaleString("sv-SE", { timeZone: "America/Chicago" }).slice(0, 16).replace(" ", "T");
  await app.post(`${draft}/schedule`, { at: local });
  assert.equal((await app.one("SELECT send_at FROM newsletters")).send_at, at);
  await app.minute(at - 60_000);
  assert.equal(app.resend.broadcasts.length, 0);
  await app.db.prepare("UPDATE subscribers SET sync = 1").run();
  app.resend.trouble = (method, path) => path.startsWith("/contacts") && "lost before";
  await app.minute(at);
  assert.equal(app.resend.broadcasts.length, 0);
  app.resend.trouble = null;
  await app.minute(at + 2 * 60_000);
  assert.equal(app.resend.broadcasts[0].sends, 1);
});

test("without subscribers, a key or a postal address nothing is sent", async () => {
  const app = await (await install()).website();
  const draft = await app.draft();
  assert.equal((await app.post(`${draft}/send`)).status, 400);
  await app.subscribed("ana@x.test");
  app.env.RESEND_API_KEY = "";
  assert.equal((await app.post(`${draft}/send`)).status, 400);
  assert.equal(app.resend.broadcasts.length, 0);
});

test("one run stays within the free plan's 50 outside requests, and the rest follows", async () => {
  const app = await (await install()).website();
  const body = new FormData();
  body.set("people", Array.from({ length: 60 }, (_, i) => `p${i}@x.test`).join("\n"));
  body.set("agreed", "1");
  await app.post("/manage/w/bakery/subscribers/add", body);
  for (let i = 0; i < 6; i++) {
    const before = app.resend.calls.length;
    await app.minute(Date.now() + i * 60_000);
    assert.ok(app.resend.calls.length - before <= 40);
  }
  assert.equal(app.resend.contacts.size, 60);
  assert.equal((await app.one("SELECT COUNT(*) AS n FROM subscribers WHERE sync = 1")).n, 0);
});

// Signing in

test("the manager needs a sign-in, and stays off without a password", async () => {
  const app = await install();
  const bare = await app.request("/");
  assert.deepEqual([bare.status, bare.headers.get("Location")], [302, "/manage"]);
  assert.equal((await app.request("/manage")).status, 401);
  assert.equal((await app.request("/manage/app.js")).status, 401);
  assert.equal((await app.post("/manage/new", { name: "X" })).status, 303);
  assert.equal((await app.one("SELECT COUNT(*) AS n FROM websites")).n, 0);
  app.env.ADMIN_PASSWORD = "short";
  assert.equal((await app.request("/manage")).status, 503);
  assert.equal((await app.post("/manage/login", { password: "short" })).status, 401);
});

test("guessing the password is cut off, and a new password ends old sessions", async () => {
  const app = await install();
  assert.equal((await app.signIn()).status, 303);
  assert.equal((await app.request("/manage")).status, 200);
  app.env.ADMIN_PASSWORD = "another long password";
  assert.equal((await app.request("/manage")).status, 401);
  app.env.ADMIN_PASSWORD = PASSWORD;
  for (let i = 0; i < 5; i++) assert.equal((await app.post("/manage/login", { password: `wrong ${i}` })).status, 401);
  assert.equal((await app.post("/manage/login", { password: PASSWORD })).status, 429);
});

test("other websites can't press buttons in the manager, and a changed cookie is worthless", async () => {
  const app = await install();
  const cookie = (await app.signIn()).headers.get("Set-Cookie").split(";")[0];
  assert.equal((await app.post("/manage/new", { name: "X" }, { headers: { Origin: "https://evil.test" } })).status, 403);
  const [body, signature] = cookie.split("=")[1].split(".");
  const forged = btoa(atob(body.replace(/-/g, "+").replace(/_/g, "/")).replace(/"until":\d/, '"until":9')).replace(/=+$/, "");
  assert.equal((await app.request("/manage", { cookies: `postlight_session=${forged}.${signature}` })).status, 401);
  assert.equal((await app.request("/manage", { cookies: cookie })).status, 200);
});

const AUD = "a".repeat(64);
const accessFor = (aud, email) => ({ aud, getIdentity: async () => ({ email }) });

test("Cloudflare Access counts only for the application that was chosen", async () => {
  const app = await install({ access: accessFor(AUD, "me@x.test") });
  assert.equal((await app.request("/manage")).status, 401); // Nobody switched it on yet.
  await app.signIn();
  const settings = { url: ORIGIN, "access-on": "1", aud: AUD };
  assert.equal((await app.post("/manage/window/sign-in", settings)).status, 303);
  app.signOut();
  assert.equal((await app.request("/manage")).status, 200);
  app.access = accessFor("b".repeat(64), "me@x.test");
  assert.equal((await app.request("/manage")).status, 401);
  assert.equal((await app.post("/manage/login", { password: PASSWORD })).status, 401); // The password was switched off.
});

test("nobody can lock themselves out", async () => {
  const app = await install();
  await app.signIn();
  for (const settings of [{}, { "access-on": "1", aud: AUD }, { url: ORIGIN, "google-on": "1", "google-id": "i", "google-secret": "s" }]) {
    assert.equal((await app.post("/manage/window/sign-in", settings)).status, 400);
  }
  app.signOut();
  assert.equal((await app.signIn()).status, 303);
});

test("Google lets in only people on the list, and roles hold", async () => {
  const app = await (await install()).website();
  await app.post("/manage/window/people", { do: "add", email: "Helper@x.test", manages: "" });
  assert.equal((await app.post("/manage/window/sign-in", { url: ORIGIN, "google-on": "1", "google-id": "id", "google-secret": "top-secret", "password-on": "1" })).status, 303);
  assert.doesNotMatch(await (await app.request("/manage/window/sign-in")).text(), /top-secret/);

  const enter = async (user, change = (state) => state) => {
    const start = await app.request("/manage/sign-in/google", { cookies: "" });
    const state = new URL(start.headers.get("Location")).searchParams.get("state");
    app.answers["https://oauth2.googleapis.com"] = () => Response.json({ access_token: "t" });
    app.answers["https://openidconnect.googleapis.com"] = () => Response.json(user);
    return app.request(`/manage/sign-in/google/callback?code=c&state=${change(state)}`, { cookies: start.headers.get("Set-Cookie").split(";")[0] });
  };
  assert.match((await enter({ email: "stranger@x.test", email_verified: true })).headers.get("Location"), /not_allowed/);
  assert.match((await enter({ email: "helper@x.test", email_verified: false })).headers.get("Location"), /not_allowed/);
  assert.match((await enter({ email: "helper@x.test", email_verified: true }, () => "other")).headers.get("Location"), /expired/);
  const inside = await enter({ email: "helper@x.test", email_verified: true });
  assert.equal(inside.headers.get("Location"), "/manage");
  const cookies = inside.headers.getSetCookie().find((one) => one.startsWith("postlight_session")).split(";")[0];

  assert.equal((await app.request("/manage/w/bakery/inbox", { cookies })).status, 200);
  assert.equal((await app.request("/manage/window/people", { cookies })).status, 403);
  assert.equal((await app.request("/manage/export", { cookies })).status, 403);
  assert.equal((await app.post("/manage/window/people", { do: "add", email: "x@x.test", manages: "1" }, { cookies })).status, 403);
  assert.equal((await app.post("/manage/w/bakery/settings/remove", { sure: "Bakery" }, { cookies })).status, 403);

  await app.post("/manage/window/people", { do: "remove", email: "helper@x.test" });
  assert.equal((await app.request("/manage/w/bakery/inbox", { cookies })).status, 401); // Signed out right away.
});

test("each block of the settings changes only its own part", async () => {
  const app = await (await install()).website({ turnstileKey: "site", turnstileSecret: "kept", webhook: "https://hook.test/x" });
  const site = async () => JSON.parse((await app.one("SELECT data FROM websites WHERE id = 'bakery'")).data);
  const before = await site();
  const save = (block, body, headers = {}) => app.post(`/manage/w/bakery/settings/${block}`, { do: "save", ...body }, { headers: { "X-Window": "1", ...headers } });
  const changed = async () => { const now = await site(); return Object.keys(now).filter((key) => JSON.stringify(now[key]) !== JSON.stringify(before[key])); };

  assert.deepEqual(await (await save("keep", { "keep-inbox": "0", "keep-done": "90", "keep-archive": "0" })).json(), { done: "Saved." });
  assert.deepEqual(await changed(), ["keepDays"]);
  await save("welcome", { "welcome-on": "1", "welcome-subject": "Hi", "welcome-text": "Hello" });
  await save("spam", { turnstileKey: "site2", turnstileSecret: "" }); // Left empty, so the secret stays.
  assert.deepEqual((await changed()).sort(), ["keepDays", "turnstileKey", "welcome"]);
  assert.equal((await site()).turnstileSecret, "kept");

  // What's wrong shows in the window, with what was typed, and nothing is saved.
  const wrong = await save("newsletters", { senderEmail: "not an address", address: "New street 5" });
  assert.equal(wrong.status, 400);
  assert.match(await wrong.text(), /Check the address newsletters come from.*New street 5/s);
  assert.equal((await site()).address, "PO Box 1");

  // Without a script, a block is a page of its own.
  assert.match(await (await app.request("/manage/w/bakery/settings/spam")).text(), /<nav aria-label="Manage">.*name="turnstileKey"/s);
  assert.equal((await app.post("/manage/w/bakery/settings/archive", { do: "save", archive: "1" })).headers.get("Location"), "/manage/w/bakery/settings?message=saved");
  assert.equal((await app.request("/manage/w/bakery/settings/nonsense")).status, 404);
  assert.match(await (await app.request("/manage/w/bakery/settings")).text(), /Done after 90 days/);
});

test("secrets go in and never come out", async () => {
  const app = await (await install()).website({ turnstileKey: "site", turnstileSecret: "turnstile-secret" });
  assert.doesNotMatch(await (await app.request("/manage/w/bakery/settings")).text(), /turnstile-secret|re_test/);
  assert.doesNotMatch(await (await app.request("/manage/export")).text(), /turnstile-secret|session-key/);
  assert.doesNotMatch(await (await app.request(`/f/${app.form}.json`)).text(), /turnstile-secret/);
});

// What the page does with the file: websites last, and the first piece says so.
async function putBack(app, all) {
  let isFirst = true;
  for (const table of ["forms", "answers", "subscribers", "newsletters", "pictures", "websites"]) {
    const { problem } = await (await app.save("/manage/restore", { table, rows: all[table] ?? [], isFirst })).json();
    if (problem) return problem;
    isFirst = false;
  }
  return null;
}
const takeInPieces = async (app) => {
  const all = {};
  for (const table of ["websites", "forms", "answers", "subscribers", "newsletters", "pictures"]) {
    all[table] = [];
    for (let after = ""; after !== null;) {
      const piece = await (await app.request(`/manage/export/${table}?after=${after}`)).json();
      all[table].push(...piece.rows);
      after = piece.next;
    }
  }
  return all;
};

test("a backup comes back as it was, and nothing in it is sent", async () => {
  const from = await (await install()).website({ archive: true, turnstileKey: "site", turnstileSecret: "secret", welcome: WELCOME });
  from.answers["https://challenges.cloudflare.com"] = () => Response.json({ success: true });
  const sign = async (email) => { await from.answer({ name: "Ana", email, message: "Größe\n'x'", _subscribe: "1", "cf-turnstile-response": "t" }, { "CF-Connecting-IP": email }); return (await from.subscriber(email)).token; };
  for (const email of ["ana@x.test", "ben@x.test"]) await from.press(`/confirm/${await sign(email)}`);
  await from.press(`/unsubscribe/${(await from.subscriber("ben@x.test")).token}`);
  await sign("cleo@x.test");
  const body = new FormData();
  const bytes = crypto.getRandomValues(new Uint8Array(5000));
  body.set("picture", new File([bytes], "a.png", { type: "image/png" }));
  const { picture } = await (await from.post("/manage/w/bakery/newsletters/picture", body)).json();
  const sent = await from.draft({ subject: "Sent", blocks: [{ type: "text", text: "Hi" }, { type: "picture", picture }] });
  await from.post(`${sent}/send`);
  const waiting = await from.draft({ subject: "Waiting" });
  await from.post(`${waiting}/schedule`, { at: "2027-06-01T09:00" });
  const all = await takeInPieces(from);
  assert.deepEqual(all, JSON.parse(await (await from.request("/manage/export")).text()));
  assert.equal(JSON.parse(all.websites[0].data).turnstileSecret, "");
  assert.match(await putBack(from, all), /websites here already/);

  // With the same Resend account, the list there is still good.
  const { resend } = from;
  const app = await install();
  Object.assign(app.resend, { contacts: resend.contacts, segments: resend.segments });
  await app.signIn();
  assert.equal(await putBack(app, all), null);
  const again = await takeInPieces(app);
  for (const table of ["forms", "answers", "subscribers", "pictures"]) assert.deepEqual(again[table], all[table], table);
  assert.equal(again.websites[0].segment, "segment1");
  assert.deepEqual(again.newsletters.map((one) => [one.subject, one.status, one.send_at > 0]), [["Sent", "sent", true], ["Waiting", "draft", false]]);
  assert.equal(again.pictures[0].data, bytes.toBase64());
  await app.minute(Date.parse("2027-06-02"));
  assert.deepEqual([app.resend.emails.length, app.resend.broadcasts.length], [0, 0]);
  app.form = from.form;
  assert.equal((await app.answer({ email: "dan@x.test" })).status, 200); // Turnstile is off until its secret is there.

  // With another account, everyone is added again, but not whoever left there.
  const other = await install();
  await other.signIn();
  other.resend.contacts.set("ana@x.test", { id: "c", email: "ana@x.test", unsubscribed: true, segments: [] });
  assert.equal(await putBack(other, all), null);
  assert.deepEqual([(await other.one("SELECT segment FROM websites")).segment, (await other.subscriber("ana@x.test")).sync], ["", 1]);
  await other.minute();
  assert.equal((await other.subscriber("ana@x.test")).status, "unsubscribed");
  assert.equal(other.resend.contacts.get("ana@x.test").unsubscribed, true);
});

test("a backup that was tampered with is refused, and one from the first version fits", async () => {
  const from = await (await install()).website();
  await from.answer({ email: "a@x.test" });
  await from.draft();
  const all = await takeInPieces(from);
  const old = structuredClone(all);
  for (const one of old.newsletters) delete one.hidden;
  for (const one of old.answers) delete one.caught;
  const site = JSON.parse(old.websites[0].data);
  delete site.welcome;
  delete site.archive;
  old.websites[0].data = JSON.stringify(site);

  const app = await install();
  await app.signIn();
  const tampered = (change) => { const copy = structuredClone(all); change(copy); return putBack(app, copy); };
  assert.match(await tampered((copy) => { copy.pictures = [{ name: "a".repeat(24), website_id: "bakery", type: "text/html", data: "" }]; }), /can't be read/);
  assert.match(await tampered((copy) => { copy.websites[0].data = "{}}"; }), /can't be read/);
  assert.match(await tampered((copy) => { copy.websites[0].id = "../x"; }), /can't be read/);
  assert.match(await tampered((copy) => { copy.answers[0].data = "null"; }), /can't be read/);
  assert.equal((await app.one("SELECT COUNT(*) AS n FROM websites")).n, 0);
  assert.equal(await putBack(app, old), null);
  assert.equal((await app.request("/manage/w/bakery/settings")).status, 200);
  assert.equal((await app.one("SELECT COUNT(*) AS n FROM answers")).n, 1);
  assert.equal((await app.save("/manage/restore", { table: "settings", rows: [{}] })).status, 400);
});

test("one website's addresses don't open another's things, and removing one leaves the rest", async () => {
  const app = await (await install()).website();
  await app.answer({ email: "a@x.test" });
  const { code } = await app.one("SELECT code FROM answers");
  await app.post("/manage/new", { name: "Other", domains: "other.test", timezone: "UTC" });
  for (const path of [`inbox/${code}`, `forms/${app.form}`, `inbox/export?form=${app.form}`]) assert.equal((await app.request(`/manage/w/other/${path}`)).status, 404, path);
  await app.post("/manage/w/other/settings/remove", { sure: "Other" });
  assert.equal((await app.one("SELECT COUNT(*) AS n FROM answers")).n, 1);
  await app.post("/manage/w/bakery/settings/remove", { sure: "nope" });
  assert.equal((await app.one("SELECT COUNT(*) AS n FROM websites")).n, 1);
});

test("old answers go when they're told to, counted from when they were moved", async () => {
  const app = await (await install()).website({ keepDays: { inbox: 0, done: 30, archive: 0 } });
  await app.answer({ email: "a@x.test" });
  const { code } = await app.one("SELECT code FROM answers");
  await app.post(`/manage/w/bakery/inbox/${code}`, { do: "done", from: "inbox" });
  const hour = (days) => Math.ceil((Date.now() + days * DAY) / 3_600_000) * 3_600_000;
  await app.minute(hour(29));
  assert.equal((await app.one("SELECT COUNT(*) AS n FROM answers")).n, 1);
  await app.minute(hour(31));
  assert.equal((await app.one("SELECT COUNT(*) AS n FROM answers")).n, 0);
});
