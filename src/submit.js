import { allowsOrigin, answerText, readAnswers } from "./config.js";
import { drawForm, formCss, isTrapped, whenCss } from "./form-view.js";
import { html } from "./html.js";
import { forward } from "./notify.js";
import { sendReply } from "./reply.js";
import { setupProblem } from "./resend.js";
import { PAGE_HEADERS, siteError, siteHtml, sitePage } from "./site-page.js";
import { loadFormAndWebsite, mayTry, newCode, saveAnswer } from "./store.js";
import { isWaiting, quietly, sendConfirmation, subscribe } from "./subscribers.js";

const MAX_BODY_BYTES = 256 * 1024;
const MIN_FILL_MS = 2000;
const WINDOW_MS = 15 * 60_000;
const MAX_PER_DAY = 500; // For each website. Protects the database and the inbox from a flood.
const TURNSTILE = "https://challenges.cloudflare.com";

const json = (data, status, origin) =>
  Response.json(data, { status, headers: { "Cache-Control": "no-store", "Access-Control-Allow-Origin": origin, Vary: "Origin" } });

// What the script on other websites needs to draw the form.
async function definition(form, website, url) {
  return Response.json({
    html: drawForm(form, { action: `${url.origin}/f/${form.id}`, turnstile: website.turnstileKey && html`<slot name="turnstile"></slot>` }).text,
    css: `${formCss(website, ":host")}:host{display:block}${whenCss(form, ".pl")}`,
    turnstile: website.turnstileKey || null,
  }, { headers: { "Cache-Control": "public, max-age=60", "Access-Control-Allow-Origin": "*" } });
}

// The form on a page of its own, for a link or a QR code.
export function formPageHtml(form, website, state = {}) {
  const turnstile = website.turnstileKey && html`<div class="cf-turnstile" data-sitekey="${website.turnstileKey}"></div>`;
  return siteHtml(website, form.name, html`${drawForm(form, { action: `/f/${form.id}`, turnstile, ...state })}${website.turnstileKey && !state.isPreview && html`<script src="${TURNSTILE}/turnstile/v0/api.js" async defer></script>`}${!state.isPreview && form.fields.some((field) => field.type === "select") && html`<script src="/dropdown.js" defer></script>`}`, { css: formCss(website, "main") + whenCss(form, ".pl"), showName: false });
}

function formPage(form, website, state, status = 200) {
  const places = website.domains.flatMap((domain) => (domain === "localhost" ? ["http://localhost:*"] : [`https://${domain}`, ...(domain.startsWith("*.") ? [] : [`https://www.${domain}`])]));
  return new Response(formPageHtml(form, website, { opened: Date.now(), ...state }), {
    status,
    headers: {
      ...PAGE_HEADERS,
      "Content-Security-Policy": `default-src 'none'; style-src 'unsafe-inline'; img-src 'self'; font-src 'self'; script-src 'self' ${TURNSTILE}; frame-src ${TURNSTILE}; frame-ancestors ${["'self'", ...places].join(" ")}; base-uri 'none'`,
    },
  });
}

async function passesTurnstile(website, token, ip) {
  if (!token) return false;
  try {
    const response = await fetch(`${TURNSTILE}/turnstile/v0/siteverify`, { method: "POST", body: new URLSearchParams({ secret: website.turnstileSecret, response: token, ...(ip && { remoteip: ip }) }), signal: AbortSignal.timeout(8000) });
    return (await response.json()).success === true;
  } catch (error) {
    console.error("Turnstile couldn't be asked", error);
    return false;
  }
}

export async function handleForm(request, env, ctx, resend, [id, isJson, isThanks]) {
  const url = new URL(request.url);
  const db = env.DB;
  const found = await loadFormAndWebsite(db, id);
  if (!found?.form.open) {
    return isJson ? json({ problem: "closed" }, 404, "*") : siteError("This form is closed", "It doesn't take answers right now.", 404);
  }
  const { form, website } = found;
  if (request.method === "GET" || request.method === "HEAD") {
    if (isJson) return definition(form, website, url);
    if (isThanks) return sitePage(website, "Sent", html`<p style="white-space:pre-line">${form.thanks}</p>`, 200, { showName: false });
    return formPage(form, website);
  }
  if (request.method !== "POST" || isJson || isThanks) return new Response("Method not allowed", { status: 405, headers: { Allow: "GET, HEAD, POST" } });

  const origin = request.headers.get("Origin") ?? "";
  const wantsJson = (request.headers.get("Accept") ?? "").includes("application/json");
  const isHere = origin === url.origin;
  if (!isHere && !allowsOrigin(website.domains, origin)) {
    const host = URL.canParse(origin) ? new URL(origin).hostname : "this page";
    const problem = `This form isn't set up for ${host} yet. Its owner can add it in the website's settings.`;
    // Says so to any website, so whoever is setting it up can see why.
    return wantsJson ? json({ problems: { _form: problem } }, 403, "*") : siteError("This form can't be used here", problem, 403);
  }
  const length = request.headers.get("Content-Length");
  if (length === null || Number(length) > MAX_BODY_BYTES) return new Response("Too large", { status: 413 });
  let sent;
  try {
    sent = await request.formData();
  } catch {
    return new Response("Bad request", { status: 400 });
  }

  const now = Date.now();
  const text = (name) => String(sent.get(name) ?? "").trim();
  const wantsNews = form.subscribe === "always" || (form.subscribe === "ask" && text("_subscribe") !== "");
  const done = () => {
    if (wantsJson) return json({ ok: true, thanks: form.thanks, redirect: form.redirect || null }, 200, origin);
    return new Response(null, { status: 303, headers: { Location: form.redirect || `/f/${form.id}/thanks`, "Cache-Control": "no-store" } });
  };
  const refuse = (problems, status) => {
    if (wantsJson) return json({ problems }, status, origin);
    const { _form: problem = "", ...rest } = problems;
    const values = Object.fromEntries(form.fields.map((field) => [field.id, sent.getAll(field.id).map(String)]));
    return formPage(form, website, { values, subscribe: text("_subscribe") !== "", problems: rest, problem }, status);
  };

  const { answers, problems } = readAnswers(form, (name) => sent.getAll(name));
  if (Object.keys(problems).length) return refuse({ ...problems, _form: "Some answers need another look." }, 422);

  const ip = request.headers.get("CF-Connecting-IP") ?? "local";
  const busy = { _form: "Too many answers right now. Please try again in 15 minutes." };
  // Turnstile already tells people from bots, so a classroom behind one address
  // gets more room with it.
  if (!(await mayTry(db, `form:${ip}`, website.turnstileKey ? 40 : 10, WINDOW_MS, now))) return refuse(busy, 429);
  if (!(await mayTry(db, `day:${website.id}`, MAX_PER_DAY, 24 * 60 * 60_000, now))) return refuse(busy, 429);
  if (website.turnstileKey && !(await passesTurnstile(website, text("cf-turnstile-response"), ip))) {
    return refuse({ _form: "The check that you're human didn't work. Please try again." }, 403);
  }

  // Bots fill the hidden field or answer instantly. They get the same reply as
  // everyone else, so they can't tell they were caught. What they sent goes to
  // Spam and not away, in case it was a person after all.
  const time = text("_time") ? Number(text("_time")) : text("_opened") ? now - Number(text("_opened")) : MIN_FILL_MS;
  const caught = isTrapped(sent) ? "field" : time >= MIN_FILL_MS ? "" : "time";
  const isSpam = caught !== "";

  const of = (type) => answers.find((answer) => answer.type === type)?.value ?? "";
  const email = of("email");
  const answer = {
    code: newCode(), websiteId: website.id, formId: form.id, formName: form.name, at: now, answers, email, isSpam, caught,
    who: (of("name") || email).slice(0, 200),
    words: answers.filter((a) => a.type !== "email" && a.type !== "name").map(answerText).join(" ") || answers.map(answerText).join(" "),
    page: URL.canParse(text("_page")) && allowsOrigin(website.domains, text("_page")) ? text("_page").slice(0, 500) : "",
  };
  if (form.keep || isSpam) await saveAnswer(db, answer);
  if (isSpam) return done();

  const person = wantsNews && email ? await subscribe(db, website, { email, name: of("name"), source: answer.page || form.name, origin: url.origin }, now) : null;
  // Saved first and sent after, so a failed email never loses an answer.
  ctx.waitUntil(quietly(async () => {
    const failed = form.keep ? await forward(env, { ...website, emailTo: form.emailTo || website.emailTo }, answer, url.origin) : [];
    if (form.reply.on && email) {
      const problem = await sendReply(db, env, resend, website, form, { email, name: of("name") }, url.origin, now);
      if (problem) failed.push(`The automatic reply: ${problem}`);
    }
    if (failed.length) await db.prepare("UPDATE answers SET problem = ? WHERE code = ?").bind(failed.join(" "), answer.code).run();
    if (person && !setupProblem(env, website) && !(await isWaiting(db, "mail", now))) await sendConfirmation(db, resend, website, person, now);
  }));
  return done();
}
