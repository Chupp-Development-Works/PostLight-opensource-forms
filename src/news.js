import { renderForWeb } from "./email.js";
import { html } from "./html.js";
import { readRow } from "./send.js";
import { PAGE_HEADERS, siteError, sitePage } from "./site-page.js";
import { loadWebsite } from "./store.js";
import { formatDate } from "./time.js";

const SHOWN = 200;
const LIST = `.past{list-style:none;margin:0 0 26px;padding:0}.past li{padding:16px 0;border-top:1px solid var(--line)}.past li:first-child{border-top:0;padding-top:4px}.past a{font-weight:600;font-size:1.15rem;text-decoration-color:var(--line)}.past a:hover{text-decoration-color:currentColor}.past p{margin:4px 0 0}`;

// Past newsletters on the web, if the website's owner wants that.
export async function handleNews(request, env, [slug, id]) {
  const db = env.DB;
  const { origin } = new URL(request.url);
  const website = await loadWebsite(db, slug);
  if (!website?.archive) return siteError("Not found", "There are no newsletters at this address.", 404);
  // The first form that's only there to sign up, for whoever wants the next one.
  const form = await db.prepare("SELECT id FROM forms WHERE website_id = ? AND open = 1 AND data ->> 'subscribe' = 'always' ORDER BY created_at LIMIT 1").bind(website.id).first();
  const signUp = form && `${origin}/f/${form.id}`;

  if (id) {
    const row = await db.prepare("SELECT * FROM newsletters WHERE id = ? AND website_id = ? AND status = 'sent' AND hidden = 0").bind(Number(id), website.id).first();
    if (!row) return siteError("Not found", "This newsletter isn't on the web.", 404);
    return new Response(renderForWeb(website, readRow(row), { origin, sent: formatDate(row.sent_at, website.timezone), list: `${origin}/news/${website.id}`, signUp }), { headers: { ...PAGE_HEADERS, "Content-Security-Policy": "default-src 'none'; style-src 'unsafe-inline'; img-src 'self'; frame-ancestors 'none'; base-uri 'none'" } });
  }
  const { results } = await db.prepare("SELECT id, subject, preview, sent_at FROM newsletters WHERE website_id = ? AND status = 'sent' AND hidden = 0 ORDER BY sent_at DESC, id DESC LIMIT ?").bind(website.id, SHOWN).all();
  return sitePage(website, "Past newsletters", html`${results.length ? html`<ul class="past">${results.map((one) => html`<li><a href="/news/${website.id}/${one.id}">${one.subject}</a><p class="soft">${formatDate(one.sent_at, website.timezone)}${one.preview && html`. ${one.preview}`}</p></li>`)}</ul>` : html`<p>Nothing here yet.</p>`}${signUp && html`<p><a class="button" href="${signUp}" style="text-decoration:none">Get the next one by email</a></p>`}`, 200, { css: LIST, isPublic: true });
}
