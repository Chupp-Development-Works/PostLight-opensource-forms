import { Auth, isProvider, MIN_PASSWORD } from "./auth.js";
import { PICTURE_TYPES, putPiece, takeAll, takePiece } from "./backup.js";
import { NAME } from "./brand.js";
import { answerText, formProblem, isEmail, MAX_BLOCKS, MAX_FORMS, MAX_WEBSITES, readDomains, readForm, slugOf, STARTERS, WEBSITE, websiteProblem } from "./config.js";
import { draftProblem, readNewsletter, renderNewsletter, sendProblem } from "./email.js";
import * as pages from "./manage-pages.js";
import dropdownJs from "./dropdown.client.js";
import appJs from "./manage.client.js";
import { forward } from "./notify.js";
import { mailProblem, Resend, senderOf, setupProblem } from "./resend.js";
import { deliver, readRow, startSending } from "./send.js";
import { SETTINGS, settingsPage, settingsWindow } from "./settings-pages.js";
import {
  AREAS, countAll, ensureSchema, findAnswers, findSubscribers, forgetTries, loadForm, loadForms, loadVersion, loadWebsites, logActivity, mayTry, newCode, newToken, removeWebsite, saveForm, savePicture, saveWebsite,
} from "./store.js";
import { addPeople, leave, MAX_IMPORT, quietly, readPeople, STATUS, stopWaiting, syncSubscriber, welcomeEmail } from "./subscribers.js";
import { formPageHtml } from "./submit.js";
import accessLogo from "./third-party/cloudflare-cloud.png";
import discordLogo from "./third-party/discord.svg";
import googleLogo from "./third-party/google.svg";
import { fromInput, isTimezone, toInput } from "./time.js";
import { checkUpdates, setAutoUpdates } from "./updates.js";

const MAX_BODY_BYTES = 2 * 1024 * 1024;
const MAX_LOGO_BYTES = 300 * 1024;
const MAX_PICTURE_BYTES = 1000 * 1024; // A row in the database can hold 2 MB, and text takes a third more than the file.
const FACES = { "access.png": ["image/png", accessLogo], "google.svg": ["image/svg+xml", googleLogo], "discord.svg": ["image/svg+xml", discordLogo] };

const HEADERS = {
  "Content-Type": "text/html; charset=utf-8",
  "Cache-Control": "no-store",
  "Content-Security-Policy": "default-src 'none'; style-src 'unsafe-inline'; font-src 'self'; img-src 'self' https: data: blob:; script-src 'self'; connect-src 'self'; frame-src 'self'; form-action 'self'; frame-ancestors 'none'; base-uri 'none'",
  "X-Content-Type-Options": "nosniff",
  // "same-origin" keeps the Origin header on form posts, which is checked below.
  "Referrer-Policy": "same-origin",
};
const send = (page, status = 200) => new Response(page.text, { status, headers: HEADERS });
const redirect = (path, message, cookies = []) => {
  const headers = new Headers({ Location: message ? `${path}${path.includes("?") ? "&" : "?"}message=${message}` : path, "Cache-Control": "no-store" });
  for (const cookie of cookies) headers.append("Set-Cookie", cookie);
  return new Response(null, { status: 303, headers });
};
const json = (data, status = 200) => Response.json(data, { status, headers: { "Cache-Control": "no-store" } });
const download = (text, type, name) => new Response(text, { headers: { "Content-Type": type, "Content-Disposition": `attachment; filename="${name}"`, "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff" } });

const text = (form, name) => {
  const value = form.get(name);
  return typeof value === "string" ? value.replace(/\r\n/g, "\n").trim() : "";
};

// A spreadsheet runs a cell that starts with one of these as a formula, and
// visitors decide what's in them.
const cell = (value) => `"${String(value).replace(/^(?=[=+\-@\t\r])/, "'").replaceAll('"', '""')}"`;
const toCsv = (rows) => `\uFEFF${rows.map((row) => row.map(cell).join(",")).join("\r\n")}\r\n`;

async function readPicture(file, max) {
  if (typeof file !== "object" || !file?.size) return {};
  if (!PICTURE_TYPES.includes(file.type)) return { problem: "The picture must be a PNG, JPEG, WebP or GIF." };
  if (file.size > max) return { problem: `Keep the picture under ${Math.round(max / 1024)} KB.` };
  return { type: file.type, bytes: new Uint8Array(await file.arrayBuffer()) };
}

export async function handleManage(request, env, ctx) {
  const url = new URL(request.url);
  const isPost = request.method === "POST";
  if (!isPost && request.method !== "GET" && request.method !== "HEAD") return new Response("Method not allowed", { status: 405 });
  let form = null;
  let data = null;
  if (isPost) {
    // Stops other websites from submitting forms here on the owner's behalf.
    if (request.headers.get("Origin") !== url.origin) return new Response("This request came from another site.", { status: 403 });
    const length = request.headers.get("Content-Length");
    if (length === null || Number(length) > MAX_BODY_BYTES) return new Response("That's too large. Keep it under 2 MB.", { status: 413 });
    try {
      if (request.headers.get("Content-Type")?.startsWith("application/json")) data = await request.json();
      else form = await request.formData();
    } catch {
      return new Response("Bad request", { status: 400 });
    }
  }

  const db = env.DB;
  const now = Date.now();
  const [section = "", id, tab, item, action] = url.pathname.split("/").slice(2).map(decodeURIComponent);
  await ensureSchema(db);
  const auth = await Auth.load({ db, password: env.ADMIN_PASSWORD, access: ctx.access, url, endpoints: env.SIGN_IN_ENDPOINTS });

  // What works without being signed in
  if (section === "face" && Object.hasOwn(FACES, id ?? "")) return new Response(FACES[id][1], { headers: { "Content-Type": FACES[id][0], "Cache-Control": "public, max-age=86400", "X-Content-Type-Options": "nosniff" } });
  const methods = auth.methods();
  if (section === "login" && isPost && form) {
    const from = `login:${request.headers.get("CF-Connecting-IP") ?? "local"}`;
    if (!(await mayTry(db, from, 5, 15 * 60_000, now))) return send(pages.loginPage(methods, { problem: "Too many attempts. Try again in 15 minutes." }), 429);
    if (!(await auth.passwordMatches(String(form.get("password") ?? "")))) return send(pages.loginPage(methods, { problem: "That password isn't right." }), 401);
    await forgetTries(db, from);
    return redirect("/manage", null, [await auth.startSession(await auth.passwordPerson())]);
  }
  if (section === "sign-in" && isProvider(id) && !isPost) {
    const { to, cookies } = tab === "callback" ? await auth.finish(request, id) : auth.begin(id);
    return redirect(to, null, cookies);
  }
  if (!auth.isSetUp()) return send(pages.setupPage((env.ADMIN_PASSWORD ?? "").length > 0), 503);
  const person = await auth.who(request);
  if (!person) {
    if (data || request.headers.has("X-Window")) return json({ problem: "You've been signed out. Open the manager in another tab to sign in, then try again." }, 401);
    return isPost ? redirect("/manage") : send(pages.loginPage(methods, { code: url.searchParams.get("problem") }), 401);
  }
  if (section === "logout" && isPost) return redirect("/manage", null, [auth.endSession()]);
  if (section === "login") return redirect("/manage");

  if (section === "app.js") return new Response(`${dropdownJs}\n${appJs}`, { headers: { "Content-Type": "text/javascript; charset=utf-8", "Cache-Control": "no-cache", "X-Content-Type-Options": "nosniff" } });
  if (section === "live.json") return json(await loadVersion(db));
  if (section === "update.json") {
    const { latest, version } = await checkUpdates(db, now);
    return json({ latest: latest === version ? null : latest });
  }

  const websites = await loadWebsites(db);
  const manages = auth.manages(person);
  const who = person.email || (person.method === "password" ? "" : "Cloudflare login");
  const view = { origin: url.origin, person, manages, websites, now, message: url.searchParams.get("message"), hasResend: Boolean(env.RESEND_API_KEY) };
  const isInside = request.headers.has("X-Window"); // Asked for by a window on the page.
  const route = { env, ctx, db, now, url, isPost, isInside, form, data, view, who, manages, websites, item, action, log: (what) => logActivity(db, now, who, what) };

  let response = null;
  if (section === "" && !isPost) response = send(pages.websitesPage(view, await countAll(db)));
  else if (section === "new" && !id) response = await newWebsite(route);
  else if (section === "window" && !tab) response = await windows(route, auth, id);
  else if ((section === "export" && !isPost) || (section === "restore" && !id && data)) response = manages ? await backup(route, id) : send(pages.notAllowedPage(view), 403);
  else if (section === "w") {
    const website = websites.find((one) => one.id === id);
    if (website && !tab) return redirect(`/manage/w/${website.id}/inbox`);
    if (website && Object.hasOwn(SECTIONS, tab)) {
      const { unread } = await db.prepare("SELECT COUNT(*) AS unread FROM answers WHERE website_id = ? AND done = 0 AND seen = 0").bind(website.id).first();
      Object.assign(view, { website, unread });
      response = await SECTIONS[tab]({ ...route, website, base: `/manage/w/${website.id}/${tab}` });
    }
  }
  return response ?? send(pages.notFoundPage(view), 404);
}

const SECTIONS = { inbox, forms, subscribers, newsletters, settings };

// The windows behind the account menu. Without a script they're ordinary pages.
async function windows({ db, now, isPost, isInside, form, view, manages, websites, log }, auth, name) {
  const show = (title, body, status = 200) => (isInside ? new Response(body.text, { status, headers: HEADERS }) : send(pages.windowPage(view, title, body), status));
  if (name === "updates") {
    if (isPost && form) await setAutoUpdates(db, form.has("auto"));
    return show("Updates", pages.updatesWindow(await checkUpdates(db, now, !isPost)));
  }
  if (name === "activity" && !isPost) {
    const { results } = await db.prepare("SELECT at, who, what FROM activity ORDER BY id DESC LIMIT 50").all();
    return show("Activity", pages.activityWindow(results, now, websites[0]?.timezone ?? "UTC"));
  }
  if (name !== "people" && name !== "sign-in") return null;
  if (!manages) return isInside ? json({ problem: "Only people who manage everything can do that." }, 403) : send(pages.notAllowedPage(view), 403);

  const { person } = view;
  if (name === "people") {
    let problem = null;
    if (isPost && form) {
      const email = text(form, "email").toLowerCase();
      const canManage = text(form, "manages") === "1";
      const job = text(form, "do");
      if (job === "add") problem = await auth.addPerson({ email, manages: canManage });
      else if (job === "change") problem = await auth.changePerson(person, email, canManage);
      else if (job === "remove") problem = await auth.removePerson(person, email);
      else return null;
      if (!problem) await log({ add: `Added ${email}`, change: `Changed what ${email} can do`, remove: `Removed ${email}` }[job]);
    }
    return show("People", pages.peopleWindow(view, { config: auth.config, methods: auth.methods() }, problem), problem ? 400 : 200);
  }
  let problem = null;
  let values = null;
  if (isPost && form) {
    const provider = (way) => ({ on: form.has(`${way}-on`), id: text(form, `${way}-id`), secret: text(form, `${way}-secret`) });
    values = { url: text(form, "url").replace(/\/+$/, ""), access: { on: form.has("access-on"), aud: text(form, "aud") }, google: provider("google"), discord: provider("discord"), password: { on: form.has("password-on") } };
    problem = await auth.change(person, values);
    if (!problem) {
      await log("Changed the sign-in settings");
      return isInside ? json({ done: "Saved." }) : redirect("/manage", "saved");
    }
  }
  return show("Sign-in settings", pages.signInWindow(view, { config: auth.config, methods: auth.methods(), hasPassword: auth.password.length >= MIN_PASSWORD, detected: auth.access?.aud }, problem, values), problem ? 400 : 200);
}

async function backup({ env, db, now, url, isPost, data, log }, table) {
  if (isPost) {
    const problem = await putPiece(db, new Resend(env, 50), data);
    if (!problem && data.table === "websites") await log("Put a backup back");
    return json(problem ? { problem } : {}, problem ? 400 : 200);
  }
  const after = url.searchParams.get("after") ?? "";
  if (!table || (table === "websites" && !after)) await log("Downloaded everything");
  if (!table) return download(JSON.stringify(await takeAll(db)), "application/json", `postlight-${new Date(now).toISOString().slice(0, 10)}.json`);
  const piece = await takePiece(db, table, after);
  return piece && json(piece);
}

// Websites

async function newWebsite({ db, now, isPost, form, view, websites, log }) {
  if (!isPost) return send(pages.newWebsitePage(view, {}));
  const name = text(form, "name");
  const domains = readDomains(text(form, "domains"));
  const timezone = text(form, "timezone");
  const data = { ...WEBSITE, domains, timezone: isTimezone(timezone) ? timezone : "UTC" };
  const problem = websites.length >= MAX_WEBSITES ? `You've reached the limit of ${MAX_WEBSITES} websites.` : websiteProblem(name, data);
  if (problem) return send(pages.newWebsitePage({ ...view, problem }, { name, domains: text(form, "domains") }), 400);
  const id = slugOf(name, websites.map((one) => one.id), "website");
  await saveWebsite(db, { ...data, id, name, createdAt: now });
  await log(`Added the website ${name}`);
  return redirect(`/manage/w/${id}/forms/new`, "added");
}

// What each block of the settings changes.
const CHANGES = {
  website: (form) => ({ name: text(form, "name"), domains: readDomains(text(form, "domains")), timezone: text(form, "timezone") }),
  look: (form) => ({ accent: text(form, "accent") }), // The logo is a file, and handled apart.
  answers: (form) => ({ emailTo: text(form, "emailTo"), emailFrom: text(form, "emailFrom"), webhook: text(form, "webhook") }),
  newsletters: (form) => ({ senderName: text(form, "senderName"), senderEmail: text(form, "senderEmail"), replyTo: text(form, "replyTo"), address: text(form, "address") }),
  welcome: (form) => ({ welcome: { on: form.has("welcome-on"), subject: text(form, "welcome-subject").slice(0, 200).replace(/\s+/g, " "), text: text(form, "welcome-text").slice(0, 5000) } }),
  archive: (form) => ({ archive: form.has("archive") }),
  spam: (form, website) => {
    const turnstileKey = text(form, "turnstileKey");
    return { turnstileKey, turnstileSecret: turnstileKey ? text(form, "turnstileSecret") || website.turnstileSecret : "" };
  },
  keep: (form) => ({ keepDays: Object.fromEntries(["inbox", "done", "archive"].map((area) => [area, Number(text(form, `keep-${area}`))])) }),
};

async function settings(route) {
  const { env, db, now, url, isPost, isInside, form, view, manages, website, base, item, action, log } = route;
  if (!item) return isPost ? null : send(settingsPage(view, setupProblem(env, website)));
  const show = (section, site, more = {}, status = 200) => {
    const body = settingsWindow(view, section, site, more);
    return isInside ? new Response(body.text, { status, headers: HEADERS }) : send(pages.windowPage({ ...view, tab: "settings" }, SETTINGS[section].title, body), status);
  };
  const done = (message) => (isInside ? json({ done: pages.MESSAGES[message] }) : redirect(base, message));
  if (item === "remove" && isPost) {
    if (!manages) return isInside ? json({ problem: "Only people who manage everything can do that." }, 403) : send(pages.notAllowedPage(view), 403);
    if (text(form, "sure") !== website.name) return show("website", website, { problem: `To remove it, type its name exactly: ${website.name}` }, 400);
    await removeWebsite(db, website.id);
    await log(`Removed the website ${website.name}`);
    return isInside ? json({ to: "/manage?message=removed" }) : redirect("/manage", "removed");
  }
  if (action || !Object.hasOwn(CHANGES, item)) return null;
  if (!isPost) return show(item, website);

  const next = { ...website, ...CHANGES[item](form, website) };
  const picture = item === "look" ? await readPicture(form.get("logo"), MAX_LOGO_BYTES) : {};
  const testTo = text(form, "testTo");
  const problem = picture.problem ?? websiteProblem(next.name, next);
  if (problem) return show(item, next, { problem, sentTo: testTo }, 400);

  if (picture.bytes) next.logo = await savePicture(db, website.id, picture);
  else if (form.has("removeLogo")) next.logo = "";
  if (next.logo !== website.logo && website.logo) await db.prepare("DELETE FROM pictures WHERE name = ?").bind(website.logo).run();
  await saveWebsite(db, next);
  await stopWaiting(db); // Whatever Resend didn't like may be fixed now.
  await log(`Changed the settings of ${next.name}: ${SETTINGS[item].title}`);

  const job = text(form, "do");
  if (!["test", "test-newsletter", "test-welcome"].includes(job)) return done("saved");
  const fail = (why, status = 400) => show(item, next, { problem: why, sentTo: testTo }, status);
  if (job === "test") {
    if (!next.emailTo && !next.webhook) return fail("Saved. Add an email address or a webhook to send a test.");
    const failed = await forward(env, next, { code: newCode(), formName: "Test", formId: "test", at: now, email: "", page: "", isTest: true, answers: [{ id: "message", label: "Message", type: "textarea", value: `This is a test from ${NAME}. Sending answers on works.` }] }, url.origin);
    return failed.length ? fail(`Saved, but the test failed. ${failed.join(" ")}`, 502) : done("sent");
  }
  const setup = setupProblem(env, next);
  if (setup) return fail(`Saved. ${setup}`);
  if (!isEmail(testTo)) return fail("Saved. Enter an address to send the test to.");
  if (job === "test-welcome") {
    if (!next.welcome.on) return fail("Saved. Switch the welcome email on to test it.");
    const { headers, ...email } = welcomeEmail(next, { origin: url.origin, name: "", leave: `${url.origin}/unsubscribe/preview` });
    const { ok, problem: why } = await new Resend(env).call("POST", "/emails", { ...email, to: [testTo], subject: `Test: ${email.subject}` });
    return ok ? done("sent") : fail(`Saved, but the test failed. ${why}`, 502);
  }
  const failed = await sendTest(new Resend(env), next, { subject: "Newsletters are working", preview: "", blocks: [{ type: "heading", text: "Newsletters are working" }, { type: "text", text: `This is a test from ${next.name}. Your newsletters will look like this one.` }] }, testTo, url.origin);
  return failed ? fail(`Saved, but the test failed. ${failed}`, 502) : done("sent");
}

// Returns what went wrong, or null.
async function sendTest(resend, website, newsletter, to, origin) {
  const { subject, html, text: plain } = renderNewsletter(website, newsletter, { origin });
  const result = await resend.call("POST", "/emails", { from: senderOf(website), to: [to], subject: `Test: ${subject}`, html, text: plain, ...(website.replyTo && { reply_to: website.replyTo }) });
  return result.ok ? null : result.problem;
}

// Inbox

async function inbox({ db, now, url, isPost, form, view, website, base, item, action, log }) {
  if (action) return null;
  const query = url.searchParams;
  const list = async (answer = null) => {
    const own = answer ? Object.keys(AREAS).find((area) => AREAS[area] === answer.done) : "inbox";
    const filters = {
      area: Object.hasOwn(AREAS, query.get("in") ?? "") ? query.get("in") : own,
      search: (query.get("q") ?? "").trim().slice(0, 100), form: query.get("form") ?? "", unread: query.has("unread"), before: Number(query.get("before")) || 0,
    };
    return send(pages.inboxPage(view, await loadForms(db, website.id), filters, await findAnswers(db, website.id, filters), answer));
  };
  if (!item) return isPost ? null : list();
  if (item === "export" && !isPost) {
    const form = await loadForm(db, url.searchParams.get("form") ?? "");
    if (form && form.websiteId !== website.id) return null;
    const { results } = await db.prepare("SELECT * FROM answers WHERE website_id = ?1 AND (?2 = '' OR form_id = ?2) AND done != ?3 ORDER BY id").bind(website.id, form?.id ?? "", AREAS.spam).all();
    const rows = results.map((row) => ({ ...row, answers: JSON.parse(row.data) }));
    // A column for each question, also the ones the form doesn't ask any more.
    const labels = [...new Set([...(form?.fields ?? []).map((field) => field.label), ...rows.flatMap((row) => row.answers.map((one) => one.label))])];
    const area = (done) => Object.keys(AREAS).find((name) => AREAS[name] === done);
    await log(`Downloaded the answers of ${form?.name ?? website.name}`);
    return download(toCsv([["code", "sent", "form", ...labels, "area", "page"], ...rows.map((row) => [row.code, new Date(row.created_at).toISOString(), row.form_name, ...labels.map((label) => { const one = row.answers.find((answer) => answer.label === label); return one ? answerText(one) : ""; }), area(row.done), row.page])]), "text/csv; charset=utf-8", `${website.id}-${form ? slugOf(form.name, [], "form") : "answers"}.csv`);
  }
  const code = item.toUpperCase();
  const answer = await db.prepare("SELECT * FROM answers WHERE code = ? AND website_id = ?").bind(code, website.id).first();
  if (!answer) return null;
  if (!isPost) {
    if (!answer.seen) {
      await db.prepare("UPDATE answers SET seen = 1 WHERE id = ?").bind(answer.id).run();
      if (answer.done === AREAS.inbox) view.unread--;
    }
    return list(answer);
  }
  const job = text(form, "do");
  const from = text(form, "from");
  const back = Object.hasOwn(AREAS, from) && from !== "inbox" ? `${base}?in=${from}` : base;
  if (job === "unread") {
    await db.prepare("UPDATE answers SET seen = 0 WHERE id = ?").bind(answer.id).run();
    return redirect(back);
  }
  if (job === "remove") {
    await db.prepare("DELETE FROM answers WHERE id = ?").bind(answer.id).run();
    await log(`Deleted answer ${code}`);
    return redirect(back, "removed");
  }
  if (!Object.hasOwn(AREAS, job)) return null;
  await db.prepare("UPDATE answers SET done = ?, moved_at = ? WHERE id = ?").bind(AREAS[job], now, answer.id).run();
  await log(`Moved answer ${code} to ${job[0].toUpperCase() + job.slice(1)}`);
  return redirect(back, `to-${job}`);
}

// Forms

async function forms({ env, db, now, url, isPost, data, view, website, base, item, action, log }) {
  if (!item) return isPost ? null : send(pages.formsPage(view, await loadForms(db, website.id)));
  if (item === "preview" && data) return new Response(formPageHtml({ ...readForm(data.form), id: "preview", name: String(data.name ?? "") || "Your form" }, website, { isPreview: true }), { headers: HEADERS });
  const isNew = item === "new";
  if (isNew && !isPost) {
    const starter = STARTERS[url.searchParams.get("start")];
    return send(starter ? pages.formPage(view, { ...starter.form, name: starter.name }, mailProblem(env, website)) : pages.startersPage(view));
  }
  const known = isNew ? null : await loadForm(db, item);
  if (!isNew && known?.websiteId !== website.id) return null;
  if (!isPost) return !action ? send(pages.formPage(view, known, mailProblem(env, website))) : action === "share" ? send(pages.sharePage(view, known)) : null;
  if (action === "remove" && known) {
    await db.prepare("DELETE FROM forms WHERE id = ?").bind(known.id).run();
    await log(`Removed the form ${known.name}`);
    return redirect(base, "removed");
  }
  if (action === "copy" && known) {
    if ((await loadForms(db, website.id)).length >= MAX_FORMS) return redirect(base);
    const { id: _, websiteId, name, open, rev, ...copied } = known;
    const id = newToken(5);
    // Closed at first, so a half-changed copy can't take answers.
    await saveForm(db, { id, websiteId, name: `${name.slice(0, 55)} copy`, data: copied, rev: 0 }, now);
    await db.prepare("UPDATE forms SET open = 0 WHERE id = ?").bind(id).run();
    await log(`Copied the form ${name}`);
    return redirect(`${base}/${id}`, "copied-form");
  }
  if (action || !data) return null;

  const next = readForm(data.form);
  const name = String(data.name ?? "").trim();
  const problem = formProblem(name, next) ?? (next.emailTo && !website.emailFrom ? "Fill in Email from under Settings first. Answers are sent from that address." : null) ?? (isNew && (await loadForms(db, website.id)).length >= MAX_FORMS ? `A website can have up to ${MAX_FORMS} forms.` : null);
  if (problem) return json({ problem }, 400);
  const id = known?.id ?? newToken(5);
  const rev = await saveForm(db, { id, websiteId: website.id, name, data: next, rev: isNew ? 0 : Number(data.rev) }, now);
  if (rev === null) return json({ problem: "This form was changed in another window. Reload the page to get that version." }, 409);
  await db.prepare("UPDATE forms SET open = ? WHERE id = ?").bind(data.open === false ? 0 : 1, id).run();
  await log(isNew ? `Made the form ${name}` : `Changed the form ${name}`);
  return json({ rev, form: next, to: isNew ? `${base}/${id}/share?message=saved` : null });
}

// Subscribers

async function subscribers({ env, ctx, db, now, url, isPost, form, view, who, website, base, item, action, log }) {
  if (action) return null;
  if (!item) {
    if (isPost) return null;
    const query = url.searchParams;
    const filters = { status: Object.hasOwn(STATUS, query.get("status") ?? "") ? query.get("status") : "active", search: (query.get("q") ?? "").trim().slice(0, 100), before: Number(query.get("before")) || 0 };
    return send(pages.subscribersPage(view, filters, await findSubscribers(db, website.id, filters), setupProblem(env, website)));
  }
  if (item === "export" && !isPost) {
    const { results } = await db.prepare("SELECT * FROM subscribers WHERE website_id = ? ORDER BY id").bind(website.id).all();
    const date = (ms) => (ms ? new Date(ms).toISOString() : "");
    await log(`Downloaded the subscribers of ${website.name}`);
    return download(toCsv([["email", "name", "status", "signed up", "confirmed", "left", "source"], ...results.map((one) => [one.email, one.name, one.status, date(one.created_at), date(one.confirmed_at), date(one.left_at), one.added_by ? `Added by ${one.added_by}` : one.source])]), "text/csv; charset=utf-8", `${website.id}-subscribers.csv`);
  }
  if (item === "add") {
    if (!isPost) return send(pages.addPeoplePage(view, {}));
    const typed = text(form, "people");
    const file = form.get("file");
    // Read apart, because only the file has headings, and they say who opted out.
    const parts = [readPeople(typed), readPeople(typeof file === "object" && file?.size ? await file.text() : "")];
    const people = [...new Map(parts.flatMap((part) => part.people).map((one) => [one.email, one])).values()];
    const skipped = parts[0].skipped + parts[1].skipped;
    const problem = people.length === 0 ? "There are no email addresses in there." : people.length > MAX_IMPORT ? `That's ${people.length.toLocaleString("en-US")} people. Add up to ${MAX_IMPORT.toLocaleString("en-US")} at a time.` : !form.has("agreed") ? "Tick the box if they agreed to get it." : null;
    if (problem) return send(pages.addPeoplePage({ ...view, problem }, { people: typed }), 400);
    const added = await addPeople(db, website, people, who, url.origin, now);
    await log(`Added ${added} ${added === 1 ? "person" : "people"} to ${website.name}`);
    const rest = people.length - added + skipped;
    const toast = `Added ${added.toLocaleString("en-US")}.${rest ? ` Left out ${rest.toLocaleString("en-US")}, who were there already, left before, or had no address.` : ""}`;
    const filters = { status: "active", search: "", before: 0 };
    return send(pages.subscribersPage({ ...view, toast }, filters, await findSubscribers(db, website.id, filters), setupProblem(env, website)));
  }
  if (!isPost) return null;
  const row = await db.prepare("SELECT * FROM subscribers WHERE id = ? AND website_id = ?").bind(Number(item) || 0, website.id).first();
  if (!row) return null;
  const from = Object.hasOwn(STATUS, text(form, "from")) && text(form, "from") !== "active" ? `${base}?status=${text(form, "from")}` : base;
  const job = text(form, "do");
  if (job === "leave") {
    const left = await leave(db, row, now);
    ctx.waitUntil(quietly(async () => {
      if (!setupProblem(env, website)) await syncSubscriber(db, new Resend(env), website, left, now);
    }));
    await log(`Unsubscribed ${row.email} from ${website.name}`);
    return redirect(from, "left");
  }
  if (job !== "remove" || row.status === "active") return null;
  // Resend has to let them go first, or a newsletter could still reach them.
  if (row.sync && website.segment && !(await syncSubscriber(db, new Resend(env), website, row, now))) {
    return redirect(from, "later");
  }
  await db.prepare("DELETE FROM subscribers WHERE id = ?").bind(row.id).run();
  await log(`Deleted ${row.email} from ${website.name}`);
  return redirect(from, "removed");
}

// Newsletters

async function newsletters({ env, db, now, url, isPost, form, data, view, website, base, item, action, log }) {
  const setup = setupProblem(env, website);
  if (!item) {
    if (isPost) return null;
    const { results } = await db.prepare("SELECT * FROM newsletters WHERE website_id = ? ORDER BY CASE status WHEN 'sent' THEN 1 ELSE 0 END, MAX(sent_at, updated_at) DESC LIMIT 200").bind(website.id).all();
    return send(pages.newslettersPage(view, results, setup));
  }
  const draw = (newsletter) => new Response(renderNewsletter(website, newsletter, { origin: url.origin }).html, { headers: HEADERS });
  if (item === "preview" && data) return draw(readNewsletter(data));
  if (item === "picture" && isPost && form) {
    const picture = await readPicture(form.get("picture"), MAX_PICTURE_BYTES);
    if (!picture.bytes) return json({ problem: picture.problem ?? "Choose a picture." }, 400);
    return json({ picture: await savePicture(db, website.id, picture) });
  }
  const isNew = item === "new";
  if (isNew && !isPost) return send(pages.newsletterEditor(view, { subject: "", preview: "", blocks: [{ type: "heading", text: "" }, { type: "text", text: "" }] }));
  const row = isNew ? null : await db.prepare("SELECT * FROM newsletters WHERE id = ? AND website_id = ?").bind(Number(item) || 0, website.id).first();
  if (!isNew && !row) return null;
  const newsletter = row && readRow(row);
  const here = `${base}/${row?.id}`;

  if (isNew || (!action && isPost)) {
    if (!data) return null;
    const next = readNewsletter(data);
    const problem = draftProblem(next, MAX_BLOCKS);
    if (problem) return json({ problem }, 400);
    const values = [next.subject, next.preview, JSON.stringify(next.blocks), now];
    if (isNew) {
      const { id } = await db.prepare("INSERT INTO newsletters (website_id, subject, preview, blocks, status, updated_at) VALUES (?, ?, ?, ?, 'draft', ?) RETURNING id").bind(website.id, ...values).first();
      await log(`Started the newsletter "${next.subject || "No subject yet"}"`);
      return json({ rev: 1, to: `${base}/${id}`, address: `${base}/${id}` });
    }
    const saved = await db.prepare("UPDATE newsletters SET subject = ?, preview = ?, blocks = ?, updated_at = ?, problem = '', rev = rev + 1 WHERE id = ? AND rev = ? AND status = 'draft' RETURNING rev").bind(...values, row.id, Number(data.rev)).first();
    if (!saved) return json({ problem: "This newsletter was changed or sent in another window. Reload the page to see it." }, 409);
    return json({ rev: saved.rev, address: here });
  }

  if (!isPost) {
    if (!action && row.status === "draft") return send(pages.newsletterEditor(view, newsletter));
    if (action === "view") return draw(newsletter);
    if (action && action !== "send") return null;
    const [active, waiting] = (await db.batch([
      db.prepare("SELECT COUNT(*) AS n FROM subscribers WHERE website_id = ? AND status = 'active'").bind(website.id),
      db.prepare("SELECT COUNT(*) AS n FROM subscribers WHERE website_id = ? AND status = 'active' AND sync = 1").bind(website.id),
    ])).map((result) => result.results[0].n);
    const inAnHour = Math.ceil((now + 3_600_000) / 900_000) * 900_000;
    return send(pages.newsletterPage(view, newsletter, { setup, problem: sendProblem(newsletter), count: active, waiting, sendAt: toInput(inAnHour, website.timezone), testTo: view.person.email || website.replyTo || website.emailTo }));
  }

  const refuse = (problem) => send(pages.windowPage(view, "Not sent", pages.problemWindow(problem, here)), 400);
  const ready = setup ?? sendProblem(newsletter);
  if (action === "copy") {
    const { id } = await db.prepare("INSERT INTO newsletters (website_id, subject, preview, blocks, hidden, status, updated_at) VALUES (?, ?, ?, ?, ?, 'draft', ?) RETURNING id").bind(website.id, row.subject, row.preview, row.blocks, row.hidden, now).first();
    return redirect(`${base}/${id}`, "copied");
  }
  if (action === "remove" && row.status === "draft") {
    await db.prepare("DELETE FROM newsletters WHERE id = ? AND status = 'draft'").bind(row.id).run();
    await log(`Deleted the draft "${row.subject || "No subject yet"}"`);
    return redirect(base, "removed");
  }
  if (action === "web") {
    const hidden = text(form, "show") === "1" ? 0 : 1;
    await db.prepare("UPDATE newsletters SET hidden = ? WHERE id = ?").bind(hidden, row.id).run();
    await log(`${hidden ? "Took" : "Put"} "${row.subject || "No subject yet"}" ${hidden ? "off" : "on"} the web`);
    return redirect(row.status === "draft" ? `${here}/send` : here, hidden ? "off-web" : "on-web");
  }
  if (action === "test") {
    const to = text(form, "to");
    const problem = ready ?? (isEmail(to) ? await sendTest(new Resend(env), website, newsletter, to, url.origin) : "Check the address for the test.");
    return problem ? refuse(problem) : redirect(`${here}/send`, "sent");
  }
  if (action === "unschedule" && row.status === "scheduled") {
    await db.prepare("UPDATE newsletters SET status = 'draft', send_at = 0 WHERE id = ? AND status = 'scheduled'").bind(row.id).run();
    await log(`Took "${row.subject}" off the schedule`);
    return redirect(here, "unscheduled");
  }
  if (action === "schedule" && row.status === "draft") {
    const at = fromInput(text(form, "at"), website.timezone);
    const problem = ready ?? (Number.isNaN(at) ? "Choose a date and a time." : at <= now ? "That time has passed already." : at > now + 366 * 86_400_000 ? "Choose a time within a year." : null);
    if (problem) return refuse(problem);
    await db.prepare("UPDATE newsletters SET status = 'scheduled', send_at = ?, origin = ?, problem = '' WHERE id = ? AND status = 'draft'").bind(at, url.origin, row.id).run();
    await log(`Scheduled "${row.subject}"`);
    return redirect(here, "scheduled");
  }
  if (action === "send" && ["draft", "scheduled"].includes(row.status)) {
    const { n } = await db.prepare("SELECT COUNT(*) AS n FROM subscribers WHERE website_id = ? AND status = 'active'").bind(website.id).first();
    const problem = ready ?? (n === 0 ? "Nobody has subscribed yet." : null);
    if (problem) return refuse(problem);
    await db.prepare("UPDATE newsletters SET origin = ? WHERE id = ?").bind(url.origin, row.id).run();
    if (!(await startSending(db, website.id, row.id, row.status, now))) return redirect(here);
    await log(`Sent "${row.subject}" to ${n} ${n === 1 ? "person" : "people"}`);
    await deliver(db, env, new Resend(env), website, row.id, now);
    const after = await db.prepare("SELECT status FROM newsletters WHERE id = ?").bind(row.id).first();
    return redirect(here, after?.status === "draft" ? null : "sending");
  }
  return null;
}
