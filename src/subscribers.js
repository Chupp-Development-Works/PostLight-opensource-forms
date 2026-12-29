import { isEmail } from "./config.js";
import { confirmEmail, renderNote, signedUp } from "./email.js";
import { isTrapped, trap } from "./form-view.js";
import { html } from "./html.js";
import { OutOfBudget, senderOf, setupProblem } from "./resend.js";
import { siteError, sitePage } from "./site-page.js";
import { DAY_MS, loadSetting, loadWebsite, markChanged, mayTry, newToken, saveSetting } from "./store.js";

const CONFIRM_MS = 7 * DAY_MS;
const FORGET_MS = 14 * DAY_MS;

export const STATUS = { active: "Subscribed", pending: "Waiting to confirm", unsubscribed: "Unsubscribed" };

// Someone signed up. Nobody gets a newsletter before they've confirmed, so the
// worst a stranger can do with your address is send you one short email.
// Returns the row that a confirmation has to go to, or null.
export async function subscribe(db, website, { email, name, source, origin }, now) {
  const address = email.toLowerCase();
  const known = await db.prepare("SELECT status FROM subscribers WHERE website_id = ? AND email = ?").bind(website.id, address).first();
  // The visitor gets the same answer either way, so a form doesn't give away
  // who is on the list.
  if (known?.status === "active") return null;
  // Counted for the address and not the website, so many forms can't be used
  // together to fill someone's inbox.
  if (!(await mayTry(db, `confirm:${address}`, 3, DAY_MS, now))) return null;
  // `sync` stays as it is: if Resend still has to hear that they left, that's
  // true until they confirm again.
  return db.prepare(`INSERT INTO subscribers (website_id, email, name, status, token, source, origin, created_at, asked_at, mail) VALUES (?1, ?2, ?3, 'pending', ?4, ?5, ?6, ?7, ?7, 1)
    ON CONFLICT (website_id, email) DO UPDATE SET status = 'pending', name = CASE WHEN ?3 = '' THEN name ELSE ?3 END, token = ?4, source = ?5, origin = ?6, asked_at = ?7, mail = 1, problem = '' RETURNING *`)
    .bind(website.id, address, name.slice(0, 100), newToken(20), source.slice(0, 200), origin, now).first();
}

// When Resend says no for a reason that takes time, there's no use in asking
// again every minute.
export async function waitAfter(db, kind, result, now) {
  const until = result.isQuota ? (Math.floor(now / DAY_MS) + 1) * DAY_MS : result.isSure ? now + 15 * 60_000 : now + 60_000;
  await saveSetting(db, `wait-${kind}`, { until, problem: result.problem });
}
// Returns why it's waiting, or null if it isn't.
export async function isWaiting(db, kind, now) {
  const wait = await loadSetting(db, `wait-${kind}`);
  return wait?.until > now ? wait.problem : null;
}
export const stopWaiting = (db) => db.prepare("DELETE FROM settings WHERE name IN ('wait-mail', 'wait-sync')").run();

// An address that Resend won't take is given up on, or everyone after it would
// wait for it forever. Anything else is tried again later. Returns whether the
// next one can go ahead.
async function setAside(db, kind, row, result, now) {
  await db.prepare(`UPDATE subscribers SET problem = ?, ${kind} = ? WHERE id = ?`).bind(result.problem, result.isTheirs ? 0 : row[kind], row.id).run();
  if (!result.isTheirs) await waitAfter(db, kind, result, now);
  return result.isTheirs === true;
}

// Returns false if it's no use going on with the next one right now.
export async function sendConfirmation(db, resend, website, row, now) {
  const link = `${row.origin}/confirm/${row.token}`;
  const result = await resend.call("POST", "/emails", { from: senderOf(website), to: [row.email], ...(website.replyTo && { reply_to: website.replyTo }), ...confirmEmail(website, link, row.origin) });
  if (result.ok) {
    // The 7 days start now, and not when they signed up. With no key or a used up
    // limit, a lot of time may have passed in between.
    await db.prepare("UPDATE subscribers SET mail = 0, asked_at = ?, problem = '' WHERE id = ? AND token = ?").bind(now, row.id, row.token).run();
    return true;
  }
  return setAside(db, "mail", row, result, now);
}

// The same for the welcome email. It's marked as sent first and only put back if
// it fails, so two runs at once can't send it twice.
export async function sendWelcome(db, resend, website, { id }, now) {
  const row = await db.prepare("UPDATE subscribers SET mail = 0 WHERE id = ? AND mail = 2 RETURNING *").bind(id).first();
  if (!row || !website.welcome.on) return true; // Leaving takes the mark away as well.
  const result = await resend.call("POST", "/emails", { to: [row.email], ...welcomeEmail(website, { origin: row.origin, name: row.name, leave: `${row.origin}/unsubscribe/${row.token}` }) });
  if (!result.ok) return setAside(db, "mail", { id, mail: 2 }, result, now);
  await db.prepare("UPDATE subscribers SET problem = '' WHERE id = ? AND sync = 0").bind(id).run();
  return true;
}

export const welcomeEmail = (website, { origin, name, leave }) => ({
  from: senderOf(website),
  ...(website.replyTo && { reply_to: website.replyTo }),
  ...renderNote(website, website.welcome, { origin, name, leave, why: signedUp(website) }),
  // Lets mail apps show their own button to unsubscribe.
  headers: { "List-Unsubscribe": `<${leave}>`, "List-Unsubscribe-Post": "List-Unsubscribe=One-Click" },
});

// Tells Resend about one person: that they're on this website's list, or that
// they've left it. Returns false if it's no use going on right now.
export async function syncSubscriber(db, resend, website, row, now) {
  const contact = `/contacts/${encodeURIComponent(row.email)}`;
  const isActive = row.status === "active";
  let result = { ok: true };
  let status = row.status;

  if (isActive) {
    const segment = await ensureSegment(db, resend, website);
    if (!segment.ok) result = segment;
    else {
      const known = await resend.call("GET", contact);
      if (known.ok && known.data.unsubscribed && row.added_by) {
        // You added them, but they've told Resend they want no more email. That
        // counts for more.
        status = "unsubscribed";
      } else if (known.ok) {
        // They confirmed again themselves after leaving.
        if (known.data.unsubscribed) result = await resend.call("PATCH", contact, { unsubscribed: false });
        if (result.ok) result = await resend.call("POST", `${contact}/segments/${segment.id}`);
      } else if (known.status === 404) {
        result = await resend.call("POST", "/contacts", { email: row.email, ...(row.name && { first_name: row.name.split(/[\s,]+/)[0] }), unsubscribed: false, segments: [{ id: segment.id }] });
      } else result = known;
    }
  } else if (website.segment) {
    result = await resend.call("DELETE", `${contact}/segments/${website.segment}`);
    if (result.status === 404) result = { ok: true }; // Resend never had them.
  }

  if (result.ok) {
    // Only if nothing changed meanwhile. Otherwise it has to be told again.
    await db.prepare("UPDATE subscribers SET sync = 0, problem = '', status = ?, left_at = CASE WHEN ? THEN ? ELSE left_at END WHERE id = ? AND status = ?")
      .bind(status, status !== row.status ? 1 : 0, now, row.id, row.status).run();
    return true;
  }
  return setAside(db, "sync", row, result, now);
}

// Each website has its own list in Resend, which calls it a segment.
export async function ensureSegment(db, resend, website) {
  if (website.segment) return { ok: true, id: website.segment };
  const made = await resend.call("POST", "/segments", { name: website.name });
  if (!made.ok) return made;
  await db.prepare("UPDATE websites SET segment = ? WHERE id = ? AND segment = ''").bind(made.data.id, website.id).run();
  website.segment = (await loadWebsite(db, website.id)).segment;
  return { ok: true, id: website.segment };
}

// Everything that has to happen after a change someone is waiting for. If it
// fails, the row stays marked and the next run picks it up.
export async function quietly(work) {
  try {
    await work();
  } catch (error) {
    if (!(error instanceof OutOfBudget)) console.error("Left for the next run", error);
  }
}

// Every minute

export async function catchUp(db, env, resend, websites, now) {
  const ready = new Map(websites.filter((website) => !setupProblem(env, website)).map((website) => [website.id, website]));
  if (ready.size === 0) return;
  const mine = JSON.stringify([...ready.keys()]);
  const jobs = [["mail", 1, 10, sendConfirmation], ["mail", 2, 10, sendWelcome], ["sync", 1, 15, syncSubscriber]];
  for (const [kind, value, limit, work] of jobs) {
    const { results } = await db.prepare(`SELECT * FROM subscribers WHERE ${kind} = ${value} AND website_id IN (SELECT value FROM json_each(?)) ORDER BY id LIMIT ?`).bind(mine, limit).all();
    if (results.length === 0 || (await isWaiting(db, kind, now))) continue;
    for (const row of results) if (!(await work(db, resend, ready.get(row.website_id), row, now))) break;
    await markChanged(db, now);
  }
}

// Once an hour, it asks Resend who has left through the link in a newsletter.
// Resend already keeps them out of everything it sends, so this only keeps the
// list here right. Long lists take a few runs.
export async function pullUnsubscribed(db, resend, websites, now) {
  const HOUR_MS = DAY_MS / 24;
  let pull = (await loadSetting(db, "pull")) ?? { at: 0, left: [], after: "" };
  if (pull.left.length === 0) {
    if (now - pull.at < HOUR_MS) return;
    pull = { at: now, left: websites.filter((website) => website.segment).map((website) => website.id), after: "" };
  }
  while (pull.left.length > 0 && resend.left > 0) {
    const website = websites.find((one) => one.id === pull.left[0]);
    const page = website?.segment ? await resend.call("GET", `/contacts?segment_id=${website.segment}&limit=100${pull.after && `&after=${pull.after}`}`) : null;
    if (page && !page.ok && !page.isSure) break;
    const people = page?.ok ? page.data.data ?? [] : [];
    const left = people.filter((person) => person.unsubscribed).map((person) => person.email.toLowerCase());
    if (left.length) {
      const { meta } = await db.prepare("UPDATE subscribers SET status = 'unsubscribed', left_at = ? WHERE website_id = ? AND status = 'active' AND sync = 0 AND email IN (SELECT value FROM json_each(?))").bind(now, website.id, JSON.stringify(left)).run();
      if (meta.changes) await markChanged(db, now);
    }
    pull = page?.ok && page.data.has_more && people.length ? { ...pull, after: people.at(-1).id } : { ...pull, left: pull.left.slice(1), after: "" };
  }
  await saveSetting(db, "pull", pull);
}

// People who never confirmed are forgotten. Someone who left before stays on
// record, so adding a list later can't sign them up again.
export const forgetPending = (db, now) => db.batch([
  db.prepare("UPDATE subscribers SET status = 'unsubscribed', mail = 0 WHERE status = 'pending' AND asked_at < ? AND left_at > 0").bind(now - FORGET_MS),
  db.prepare("DELETE FROM subscribers WHERE status = 'pending' AND asked_at < ?").bind(now - FORGET_MS),
]);

// The pages behind the links in emails

const action = (label, isAgain) => html`${isAgain && html`<p>Please press the button once more.</p>`}<form method="post">${trap}<input type="hidden" name="_opened" value="${Date.now()}"><button class="button">${label}</button></form>`;

// Some virus scanners don't only open the links in an email, but also press the
// buttons they find. They're quicker than any person, or fill in the hidden field.
const MIN_PRESS_MS = 1000;
async function wasPressed(request) {
  if (request.method !== "POST" || !(Number(request.headers.get("Content-Length") ?? Infinity) < 10_000)) return false;
  const sent = await request.formData().catch(() => new FormData());
  if (sent.get("List-Unsubscribe") === "One-Click") return true; // The button that mail apps have themselves.
  const opened = Number(sent.get("_opened"));
  return opened > 0 && Date.now() - opened >= MIN_PRESS_MS && !isTrapped(sent);
}

async function findByToken(db, token) {
  const row = await db.prepare("SELECT * FROM subscribers WHERE token = ?").bind(token).first();
  return row && { row, website: await loadWebsite(db, row.website_id) };
}

const gone = () => siteError("This link doesn't work any more", "It may have been used or replaced by a newer one. Sign up again to get a fresh link.", 404);

// Mail apps and virus scanners open links by themselves. That's why opening it
// only shows a button, and a person pressing it is what counts.
export async function handleConfirm(request, env, ctx, resend, token) {
  const db = env.DB;
  const now = Date.now();
  const found = await findByToken(db, token);
  if (!found?.website || found.row.status === "unsubscribed") return gone();
  const { row, website } = found;
  const done = () => sitePage(website, "You're subscribed", html`<p>Thanks. The next ${website.name} newsletter goes to <strong>${row.email}</strong>.</p><p class="soft">Changed your mind? <a href="/unsubscribe/${token}">Unsubscribe</a></p>`);
  if (row.status === "active") return done();
  if (now - row.asked_at > CONFIRM_MS) return gone();
  if (!(await wasPressed(request))) return sitePage(website, "One last step", html`<p>Send the ${website.name} newsletter to <strong>${row.email}</strong>?</p>${action("Confirm my subscription", request.method === "POST")}`);
  const active = await db.prepare("UPDATE subscribers SET status = 'active', added_by = '', confirmed_at = ?, left_at = 0, mail = ?, sync = 1, problem = '' WHERE id = ? AND status = 'pending' RETURNING *").bind(now, website.welcome.on ? 2 : 0, row.id).first();
  ctx.waitUntil(quietly(async () => {
    await markChanged(db, now);
    if (!active || setupProblem(env, website)) return;
    await syncSubscriber(db, resend, website, active, now);
    if (active.mail && !(await isWaiting(db, "mail", now))) await sendWelcome(db, resend, website, active, now);
  }));
  return done();
}

export async function handleUnsubscribe(request, env, ctx, resend, token) {
  if (token === "preview") return siteError("This is only an example", "In a real newsletter, this link lets people unsubscribe.", 200);
  const db = env.DB;
  const now = Date.now();
  const found = await findByToken(db, token);
  if (!found?.website) return gone();
  const { row, website } = found;
  const done = () => sitePage(website, "You're unsubscribed", html`<p><strong>${row.email}</strong> won't get the ${website.name} newsletter any more.</p>`);
  if (row.status === "unsubscribed") return done();
  if (!(await wasPressed(request))) return sitePage(website, "Unsubscribe", html`<p>Stop sending the ${website.name} newsletter to <strong>${row.email}</strong>?</p>${action("Unsubscribe", request.method === "POST")}`);
  const left = await leave(db, row, now);
  ctx.waitUntil(quietly(async () => {
    await markChanged(db, now);
    if (left && !setupProblem(env, website)) await syncSubscriber(db, resend, website, left, now);
  }));
  return done();
}

export const leave = (db, row, now) => db.prepare("UPDATE subscribers SET status = 'unsubscribed', left_at = ?, mail = 0, sync = 1, problem = '' WHERE id = ? RETURNING *").bind(now, row.id).first();

// Adding people yourself

export const MAX_IMPORT = 2000;

// Splits a line of CSV. Quoted parts can hold commas, line breaks and quotes.
export function parseCsv(text) {
  const rows = [[]];
  let value = "";
  let isQuoted = false;
  const separator = (text.split("\n", 1)[0].match(/[,;\t]/) ?? [","])[0]; // Some spreadsheets use ; or tabs.
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (isQuoted) {
      if (c !== '"') value += c;
      else if (text[i + 1] === '"') value += text[i++];
      else isQuoted = false;
    } else if (c === '"' && value.trim() === "") {
      isQuoted = true;
      value = "";
    } else if (c === separator) {
      rows.at(-1).push(value.trim());
      value = "";
    } else if (c === "\n" || c === "\r") {
      if (c === "\r" && text[i + 1] === "\n") i++;
      rows.at(-1).push(value.trim());
      value = "";
      rows.push([]);
    } else value += c;
  }
  rows.at(-1).push(value.trim());
  return rows.filter((row) => row.some(Boolean));
}

// Other services say in different ways that someone doesn't want email. Leaving
// out one too many is fine, adding one of them isn't.
const OUT_ANYWHERE = /^(unsubscribed|not.?subscribed|cleaned|bounced|complained|opted.?out|suppressed|spam)$/i;
const OUT_IF_YES = /unsubscribed|opted.?out|bounced|suppressed/i;
const OUT_IF_NO = /^(subscribed|opted.?in|is.?subscribed|accepts.*marketing|consent)$/i;
const isYes = (value) => value !== "" && !/^(false|no|0|n)$/i.test(value);

// Finds the email and the name in each row, with or without a line of headings.
export function readPeople(text) {
  const rows = parseCsv(text.replace(/^\uFEFF/, ""));
  const hasHeads = rows.length > 0 && !rows[0].some(isEmail);
  const heads = hasHeads ? rows[0] : [];
  const nameAt = heads.findIndex((head) => /^(first.?name|name|full.?name|vorname)$/i.test(head));
  const people = new Map();
  let skipped = 0;
  for (const row of hasHeads ? rows.slice(1) : rows) {
    const email = row.find(isEmail)?.toLowerCase();
    const isOut = row.some((value, i) => OUT_ANYWHERE.test(value) || (OUT_IF_YES.test(heads[i] ?? "") && isYes(value)) || (OUT_IF_NO.test(heads[i] ?? "") && !isYes(value)));
    if (!email || isOut) {
      skipped++;
      continue;
    }
    const name = hasHeads ? row[nameAt] ?? "" : row.find((value) => value && !isEmail(value)) ?? "";
    if (!people.has(email)) people.set(email, { email, name: name.slice(0, 100) });
  }
  return { people: [...people.values()], skipped };
}

// Adds people who already agreed somewhere else. Whoever left before stays out.
// One statement for all of them, however many there are.
export async function addPeople(db, website, people, who, origin, now) {
  const before = await db.prepare("SELECT COUNT(*) AS n FROM subscribers WHERE website_id = ? AND status = 'active'").bind(website.id).first();
  await db.prepare(`INSERT INTO subscribers (website_id, email, name, status, token, source, added_by, origin, created_at, confirmed_at, sync)
    SELECT ?1, value ->> 'email', value ->> 'name', 'active', lower(hex(randomblob(20))), 'Added in the manager', ?2, ?3, ?4, 0, 1 FROM json_each(?5) WHERE true
    ON CONFLICT (website_id, email) DO UPDATE SET status = 'active', added_by = ?2, name = CASE WHEN excluded.name = '' THEN name ELSE excluded.name END, mail = 0, sync = 1, problem = '' WHERE status = 'pending' AND left_at = 0`)
    .bind(website.id, who || "the owner", origin, now, JSON.stringify(people)).run();
  const after = await db.prepare("SELECT COUNT(*) AS n FROM subscribers WHERE website_id = ? AND status = 'active'").bind(website.id).first();
  return after.n - before.n;
}
