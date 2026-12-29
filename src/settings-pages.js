import { HOME } from "./brand.js";
import { KEEP_DAYS, SPAM_DAYS } from "./config.js";
import { html } from "./html.js";
import { checkbox, copyBox, domainField, icon, MARKS, problemNote, shell, toggle } from "./manage-pages.js";

// Settings are blocks. Each shows how things are now, and opens a window with
// only its own fields. Without a script, the window is a page.

const host = (address) => (URL.canParse(address) ? new URL(address).hostname : address);
const areas = { inbox: "Inbox", done: "Done", archive: "Archive" };
const on = (is, yes = "On") => (is ? [yes, "up"] : ["Off", "pending"]);

// For each: its title, what it's for, an icon, and how it looks on its block:
// the state and what's set.
export const SETTINGS = {
  website: {
    title: "Website", about: "Name, web address and time zone", icon: "M8 14A6 6 0 1 0 8 2a6 6 0 0 0 0 12zM2 8h12M8 2c1.800 2 2.500 4 2.500 6S9.800 12 8 14c-1.800-2-2.500-4-2.500-6S6.200 4 8 2z",
    now: (site) => [site.domains.length ? null : ["No address yet", "slow"], site.domains.join(", ") || "Forms don't work anywhere until you add one."],
  },
  look: {
    title: "Look", about: "Logo and color, for pages and emails", icon: "M8 14A6 6 0 1 1 8 2c3.500 0 6 2.200 6 5 0 1.800-1.300 2.800-2.800 2.800H10c-1 0-1.500.700-1.200 1.500.500 1.300.200 2.700-.800 2.700zM5 8v0M6.500 5v0M9.700 5v0",
    now: (site) => [null, html`<span class="swatch" style="background:${site.accent}"></span>${site.logo ? html`<img src="/picture/${site.logo}" alt="Logo">` : "No logo yet"}`],
  },
  answers: {
    title: "New answers", about: "Hear about them by email or webhook", icon: "M2 9.500h3.500l1 1.800h3l1-1.800H14M2 9.500v3.200c0 .400.400.800.800.800h10.400c.400 0 .800-.400.800-.800V9.500L12 3H4z",
    now: (site) => [on(site.emailTo || site.webhook), [site.emailTo, site.webhook && host(site.webhook)].filter(Boolean).join(", ") || "They only wait in the inbox."],
  },
  newsletters: {
    title: "Newsletters", about: "Who they come from", icon: "M1.800 3.500h12.400v9H1.800zM2 4l6 5 6-5",
    now: (site, setup) => [setup ? ["Not set up", "slow"] : ["Ready", "up"], setup || `From ${site.senderEmail}`],
  },
  welcome: {
    title: "Welcome email", about: "Sent once someone confirms", icon: "M8 13.500S2.500 10.500 2.500 6.500A2.900 2.900 0 0 1 8 5.200a2.900 2.900 0 0 1 5.500 1.300c0 4-5.500 7-5.500 7z",
    now: (site) => [on(site.welcome.on), site.welcome.on ? site.welcome.subject : "New subscribers only get the newsletter."],
  },
  archive: {
    title: "Past newsletters", about: "A page on the web with the ones you've sent", icon: "M2.500 3h11v3h-11zM3.500 6v7h9V6M6.500 8.500h3",
    now: (site) => [on(site.archive), site.archive ? `/news/${site.id}` : "They're only in people's mailboxes."],
  },
  spam: {
    title: "Spam", about: "What keeps bots out", icon: "M8 2l5 1.800v4c0 3-2 5.200-5 6.200-3-1-5-3.200-5-6.200v-4zM5.800 8l1.600 1.600 3-3.200",
    now: (site) => [["On", "up"], site.turnstileKey ? "Honeypot, timer, limits and Turnstile" : "Honeypot, timer and limits"],
  },
  keep: {
    title: "Old answers", about: "Delete them automatically", icon: "M8 14A6 6 0 1 0 8 2a6 6 0 0 0 0 12zM8 4.800V8l2.200 1.500",
    now: (site) => {
      const set = Object.entries(site.keepDays).filter(([, days]) => days > 0);
      return [on(set.length > 0), set.map(([area, days]) => `${areas[area]} after ${days} days`).join(", ") || "Kept until you delete them."];
    },
  },
};

export function settingsPage(ctx, setup) {
  const { website } = ctx;
  const base = `/manage/w/${website.id}/settings`;
  return shell({ ...ctx, tab: "settings", title: "Settings" }, html`<div class="head"><h1>Settings</h1></div>
  <div class="grid-4" id="live-settings" data-live>${Object.entries(SETTINGS).map(([id, block]) => {
    const [state, value] = block.now(website, setup);
    return html`<a class="card tile" href="${base}/${id}" data-window="${base}/${id}"><span class="tile-top"><span class="tile-icon">${icon(block.icon)}</span>${state && html`<span class="state ${state[1]}">${state[0]}</span>`}</span>
      <span><span class="name">${block.title}</span><span class="soft">${block.about}</span></span><span class="value">${value}</span></a>`;
  })}</div>`);
}

const field = (id, label, input, hint) => html`<div class="field"><label for="${id}">${label}</label>${input}${hint && html`<p class="hint">${hint}</p>`}</div>`;
const steps = (anchor) => html`<a href="${HOME}#${anchor}" target="_blank" rel="noopener">Step-by-step setup</a>`;
const testField = (sentTo) => field("testTo", "Send a test to", html`<input id="testTo" name="testTo" type="email" value="${sentTo}" placeholder="you@example.com">`);
const choose = (name, on, label, about) => html`<div class="lead">${toggle(name, on, label)}<p class="hint">${about}</p></div>`;

const FIELDS = {
  website: (site) => html`${field("name", "Name", html`<input id="name" name="name" value="${site.name}" maxlength="60" required>`, "People see it in the emails they get.")}${domainField(site.domains.join("\n"))}
    ${field("timezone", "Time zone", html`<select id="timezone" name="timezone">${[...new Set(["UTC", site.timezone, ...Intl.supportedValuesOf("timeZone")])].map((zone) => html`<option${zone === site.timezone && html` selected`}>${zone}</option>`)}</select>`)}`,

  look: (site) => html`<p class="soft">Used for form pages, confirmations and newsletters. Forms on your website take its own font and text color.</p>
    <div class="field"><span class="legend">Logo</span><div class="drop" data-drop><img class="logo"${site.logo ? html` src="/picture/${site.logo}"` : html` hidden`} alt=""><span data-drop-name role="status">${site.logo ? "Drop a new logo here, or click to choose" : "Drop a logo here, or click to choose"}</span><input type="file" name="logo" accept="image/png,image/jpeg,image/webp,image/gif" aria-label="Choose a logo"></div>
      <p class="hint">PNG, JPEG, WebP or GIF, up to 300 KB. SVG doesn't work in emails.</p>${site.logo && checkbox("removeLogo", false, "Remove this logo")}</div>
    ${field("accent", "Color of buttons", html`<input id="accent" name="accent" type="color" value="${site.accent}">`)}`,

  answers: (site) => html`<p class="soft">Answers are always saved in the inbox. To hear about new ones, add an email address, a webhook, or both.</p>
    <div class="two">${field("emailTo", "Email to", html`<input id="emailTo" name="emailTo" type="email" value="${site.emailTo}" placeholder="you@example.com">`, "A verified destination address in Cloudflare.")}
    ${field("emailFrom", "Email from", html`<input id="emailFrom" name="emailFrom" type="email" value="${site.emailFrom}" placeholder="forms@yourdomain.com">`, "On a domain with Cloudflare email turned on.")}</div>
    <p class="hint">Free with your own Cloudflare account. ${steps("get-new-answers-by-email")}</p>
    ${field("webhook", "Webhook", html`<input id="webhook" name="webhook" type="url" value="${site.webhook}" placeholder="https://discord.com/api/webhooks/...">`, "Works with Discord, Slack, Zapier, Make, n8n or your own server. Treat the address like a password.")}`,

  newsletters: (site, ctx, sentTo) => html`<p class="soft">They go out through <a href="https://resend.com" target="_blank" rel="noopener">Resend</a>, because Cloudflare doesn't send newsletters. ${ctx.hasResend ? "Your key is set up." : html`First add your key to this Worker, as a secret named <code>RESEND_API_KEY</code>.`} ${steps("set-up-newsletters")}</p>
    <div class="two">${field("senderName", "From name", html`<input id="senderName" name="senderName" value="${site.senderName}" maxlength="60" placeholder="${site.name}">`)}
    ${field("senderEmail", "From address", html`<input id="senderEmail" name="senderEmail" type="email" value="${site.senderEmail}" placeholder="hello@yourdomain.com">`, "On a domain you've verified in Resend.")}
    ${field("replyTo", "Replies go to (optional)", html`<input id="replyTo" name="replyTo" type="email" value="${site.replyTo}" placeholder="you@example.com">`)}${testField(sentTo)}</div>
    ${field("address", "Postal address", html`<textarea id="address" name="address" rows="2" maxlength="300" placeholder="PO Box 123, Springfield, IL 62701">${site.address}</textarea>`, "Shown at the bottom of every newsletter, because the law in the US and elsewhere asks for one. A PO box is fine.")}`,

  welcome: (site, ctx, sentTo) => html`${choose("welcome-on", site.welcome.on, "Welcome new subscribers by email", "Sent right after someone confirms, with a link to unsubscribe. People you add yourself don't get it.")}
    <div class="set">${field("welcome-subject", "Subject", html`<input id="welcome-subject" name="welcome-subject" value="${site.welcome.subject}" maxlength="200" placeholder="Welcome to ${site.name}">`)}
    <div class="field"><label for="welcome-text">Text</label><textarea id="welcome-text" name="welcome-text" rows="6" maxlength="5000" placeholder="Hi {{name|there}},&#10;&#10;Thanks for signing up. We write once a month.">${site.welcome.text}</textarea>${MARKS}</div>${testField(sentTo)}</div>`,

  archive: (site, ctx) => html`${choose("archive", site.archive, "Put past newsletters on the web", "They're on a page of their own, and each email gets a link to its page. This includes the ones you've already sent. You can take single ones off.")}<div class="set">${copyBox(`${ctx.origin}/news/${site.id}`)}</div>`,

  spam: (site, ctx) => html`<p class="soft">A honeypot, a timer and a limit per visitor already keep most spam out. If that isn't enough, add <a href="https://dash.cloudflare.com/?to=/:account/turnstile" target="_blank" rel="noopener">Cloudflare Turnstile</a>, which is free. Make a widget there for your website's addresses${ctx.origin.startsWith("https:") && html` and <code>${new URL(ctx.origin).hostname}</code>`}.</p>
    <div class="two">${field("turnstileKey", "Site key", html`<input id="turnstileKey" name="turnstileKey" value="${site.turnstileKey}" autocomplete="off" spellcheck="false">`, "Empty it to switch Turnstile off.")}
    ${field("turnstileSecret", "Secret key", html`<input id="turnstileSecret" name="turnstileSecret" type="password" autocomplete="off" placeholder="${ctx.website.turnstileSecret ? "Saved. Leave empty to keep it." : ""}">`)}</div>`,

  keep: (site) => html`<div class="two">${Object.entries(areas).map(([area, label]) => field(`keep-${area}`, label, html`<select id="keep-${area}" name="keep-${area}">${KEEP_DAYS.map((days) => html`<option value="${days}"${days === site.keepDays[area] && html` selected`}>${days ? `After ${days} days` : "Never"}</option>`)}</select>`))}</div>
    <p class="hint">Counted from the day an answer arrives in that area. Spam goes after ${SPAM_DAYS} days.</p>`,
};
const TESTS = { answers: "test", newsletters: "test-newsletter", welcome: "test-welcome" };

export function settingsWindow(ctx, section, site, { problem, sentTo } = {}) {
  const { website, manages } = ctx;
  const base = `/manage/w/${website.id}/settings`;
  return html`<h2>${SETTINGS[section].title}</h2><form method="post" action="${base}/${section}" enctype="multipart/form-data">
  ${problemNote(problem)}${FIELDS[section](site, ctx, sentTo ?? (ctx.person.email || site.emailTo))}
  <div class="foot"><button class="primary" name="do" value="save">Save</button>${TESTS[section] && html`<button name="do" value="${TESTS[section]}">Save and send a test</button>`}<button type="button" data-close>Close</button></div></form>
  ${section === "website" && manages && html`<details class="remove"><summary>Remove this website</summary><p>This deletes its forms, answers, subscribers and newsletters for good. Forms that are still on the website stop working.</p>
    <form method="post" action="${base}/remove"><div class="field"><label for="sure">Type ${website.name} to go on</label><input id="sure" name="sure" autocomplete="off" required></div><button class="danger">Remove this website</button></form></details>`}`;
}
