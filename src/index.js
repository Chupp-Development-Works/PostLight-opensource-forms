import { TAB_ICON } from "./brand.js";
import sansFont from "./fonts/sans.woff2";
import formJs from "./form.client.js";
import { handleManage } from "./manage.js";
import { handleNews } from "./news.js";
import { OutOfBudget, Resend } from "./resend.js";
import { sendDue } from "./send.js";
import { siteError } from "./site-page.js";
import { AREAS, DAY_MS, ensureSchema, loadWebsites, servePicture } from "./store.js";
import { SPAM_DAYS } from "./config.js";
import dropdownJs from "./dropdown.client.js";
import { handleForm } from "./submit.js";
import { catchUp, forgetPending, handleConfirm, handleUnsubscribe, pullUnsubscribed } from "./subscribers.js";

const LONG = "public, max-age=31536000, immutable";

async function everyMinute(env, at) {
  const db = env.DB;
  await ensureSchema(db);
  const websites = await loadWebsites(db);
  if (websites.length === 0) return;
  const resend = new Resend(env);
  try {
    await catchUp(db, env, resend, websites, at);
    await sendDue(db, env, resend, websites, at);
    if (resend.isSetUp) await pullUnsubscribed(db, resend, websites, at);
  } catch (error) {
    if (!(error instanceof OutOfBudget)) throw error;
  } finally {
    // Once an hour is plenty for something measured in days.
    if (Math.floor(at / 60_000) % 60 === 0) await tidy(db, websites, at);
  }
}

async function tidy(db, websites, now) {
  await forgetPending(db, now);
  await db.batch([
    db.prepare("DELETE FROM attempts WHERE since < ?").bind(now - DAY_MS),
    db.prepare("DELETE FROM answers WHERE done = ? AND created_at < ?").bind(AREAS.spam, now - SPAM_DAYS * DAY_MS),
    // Counted from when an answer arrived in the area it's in now.
    ...websites.flatMap((website) => Object.entries(website.keepDays).filter(([, days]) => days > 0).map(([area, days]) =>
      db.prepare("DELETE FROM answers WHERE website_id = ? AND done = ? AND moved_at < ?").bind(website.id, AREAS[area], now - days * DAY_MS))),
  ]);
}

// Pictures are in every newsletter, so a copy stays close to the readers and
// the database is only asked once in a while.
async function cachedPicture(request, env, ctx, name) {
  const cache = caches.default;
  const known = await cache.match(request);
  if (known) return known;
  await ensureSchema(env.DB);
  const response = await servePicture(env.DB, name);
  if (response.ok && request.method === "GET") ctx.waitUntil(cache.put(request, response.clone()));
  return response;
}

export default {
  async scheduled(controller, env) {
    await everyMinute(env, controller.scheduledTime);
  },

  async fetch(request, env, ctx) {
    const { pathname } = new URL(request.url);
    if (pathname === "/manage" || pathname.startsWith("/manage/")) return handleManage(request, env, ctx);

    const form = /^\/f\/([a-z0-9]{6,20})(\.json)?(\/thanks)?$/.exec(pathname);
    if (form && request.method === "OPTIONS") return new Response(null, { status: 204 });
    if (form) {
      await ensureSchema(env.DB);
      return handleForm(request, env, ctx, new Resend(env), form.slice(1));
    }
    const link = /^\/(confirm|unsubscribe)\/([0-9a-f]{40}|preview)$/.exec(pathname);
    if (link) {
      await ensureSchema(env.DB);
      return (link[1] === "confirm" ? handleConfirm : handleUnsubscribe)(request, env, ctx, new Resend(env), link[2]);
    }

    if (request.method !== "GET" && request.method !== "HEAD") return new Response("Method not allowed", { status: 405, headers: { Allow: "GET, HEAD" } });
    const news = /^\/news\/([a-z0-9-]{1,50})(?:\/(\d{1,12}))?$/.exec(pathname);
    if (news) {
      await ensureSchema(env.DB);
      return handleNews(request, env, news.slice(1));
    }
    if (pathname === "/form.js") {
      // Wrapped, so nothing of it can get in the way of the website's own scripts.
      return new Response(`(() => {\n${dropdownJs}\n${formJs}\n})();\n`, { headers: { "Content-Type": "text/javascript; charset=utf-8", "Cache-Control": "public, max-age=3600", "Access-Control-Allow-Origin": "*", "X-Content-Type-Options": "nosniff" } });
    }
    if (pathname === "/dropdown.js") return new Response(`${dropdownJs}\ndressSelects(document);\n`, { headers: { "Content-Type": "text/javascript; charset=utf-8", "Cache-Control": "public, max-age=3600", "X-Content-Type-Options": "nosniff" } });
    const picture = /^\/picture\/([0-9a-f]{24})$/.exec(pathname)?.[1];
    if (picture) return cachedPicture(request, env, ctx, picture);
    if (pathname === "/fonts/sans.woff2") return new Response(sansFont, { headers: { "Content-Type": "font/woff2", "Cache-Control": LONG } });
    if (pathname === "/favicon.ico") return new Response(TAB_ICON, { headers: { "Content-Type": "image/svg+xml", "Cache-Control": "public, max-age=86400" } });
    // Only the people who run it have a reason to open the bare address.
    if (pathname === "/") return new Response(null, { status: 302, headers: { Location: "/manage", "Cache-Control": "no-store" } });
    return siteError("Not found", "There is nothing at this address.", 404);
  },
};
