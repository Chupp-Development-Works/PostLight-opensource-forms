import { TAB_ICON_URL } from "./brand.js";
import { textOn } from "./email.js";
import { html, raw } from "./html.js";

// The pages that visitors see: a form on its own page, and what's behind the
// links in emails. They wear the website's name, logo and color.
const CSS = `
@font-face{font-family:"Postlight Sans";src:url(/fonts/sans.woff2) format("woff2");font-weight:100 900;font-display:swap}
:root{color-scheme:light dark;--bg:#f1f2f5;--card:#fff;--ink:#16181d;--soft:#5b6373;--line:#dfe2e8}
@media(prefers-color-scheme:dark){:root{--bg:#111317;--card:#1c1f26;--ink:#f1f3f6;--soft:#a8afbb;--line:#363b46}}
*{box-sizing:border-box}body{margin:0;min-height:100vh;min-height:100dvh;background:var(--bg);color:var(--ink);font:1.0625rem/1.55 "Postlight Sans",system-ui,sans-serif;-webkit-font-smoothing:antialiased;padding:clamp(24px,8vh,90px) 18px 40px}
main{max-width:600px;margin:0 auto;background:var(--card);border-radius:16px;padding:clamp(26px,6vw,44px)}
.site{display:flex;align-items:center;gap:12px;margin:0 0 26px;font-weight:600;overflow-wrap:anywhere}.site img{display:block;height:44px;width:auto;max-width:220px;object-fit:contain}@media(prefers-color-scheme:dark){.site img{background:#fff;border-radius:6px;padding:5px}}
h1{margin:0 0 14px;font-size:1.75rem;line-height:1.2;letter-spacing:-.02em;font-weight:600;text-wrap:balance}p{margin:0 0 18px;overflow-wrap:anywhere}main>:last-child{margin-bottom:0}.soft{color:var(--soft);font-size:1rem}
a{color:inherit;text-underline-offset:.2em}.button{display:inline-block;padding:12px 24px;border:0;border-radius:8px;background:var(--accent);color:var(--on);font:inherit;font-weight:600;cursor:pointer}form{margin:0 0 18px}
:focus-visible{outline:3px solid var(--accent);outline-offset:3px}`;

export const PAGE_HEADERS = {
  "Content-Type": "text/html; charset=utf-8",
  "Cache-Control": "no-store",
  "X-Content-Type-Options": "nosniff",
  "Referrer-Policy": "same-origin",
};
const CLOSED = "default-src 'none'; style-src 'unsafe-inline'; img-src 'self' data:; font-src 'self'; form-action 'self'; frame-ancestors 'none'; base-uri 'none'";

const wrap = (title, head, body, isPublic = false) => html`<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">${!isPublic && html`<meta name="robots" content="noindex">`}<title>${title}</title><style>${raw(CSS)}</style>${head}</head><body>${body}</body></html>`.text;

export function siteHtml(website, title, body, { css = "", heading = title, isPublic, showName = true } = {}) {
  const colors = `:root{--accent:${website.accent};--on:${textOn(website.accent)}}`;
  return wrap(`${title}: ${website.name}`, html`<style>${raw(colors + css)}</style>${website.logo && html`<link rel="icon" href="/picture/${website.logo}">`}`, html`<main>
  ${(website.logo || showName) && html`<div class="site">${website.logo ? html`<img src="/picture/${website.logo}" alt="${website.name}">` : website.name}</div>`}${heading && html`<h1>${heading}</h1>`}${body}</main>`, isPublic);
}

export const sitePage = (website, title, body, status = 200, options = {}) =>
  new Response(siteHtml(website, title, body, options), { status, headers: { ...PAGE_HEADERS, "Content-Security-Policy": CLOSED } });

// For when it isn't known which website it's about.
export const siteError = (title, message, status) =>
  new Response(wrap(title, html`<link rel="icon" href="${TAB_ICON_URL}"><style>:root{--accent:#2456c4;--on:#fff}</style>`, html`<main><h1>${title}</h1><p>${message}</p></main>`), { status, headers: { ...PAGE_HEADERS, "Content-Security-Policy": CLOSED } });
