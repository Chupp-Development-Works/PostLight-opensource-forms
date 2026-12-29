import { MIN_PASSWORD, WAYS } from "./auth.js";
import { HOME, ICON_URL, NAME, TAB_ICON_URL, VERSION } from "./brand.js";
import { answerText, FIELD_TYPES, FORM, KEEP_DAYS, MAX_FIELDS, MAX_FORMS, MAX_WEBSITES, SPAM_DAYS, STARTERS } from "./config.js";
import { BLOCKS } from "./email.js";
import { plainHtml, scriptTag } from "./form-view.js";
import { html, raw } from "./html.js";
import { CSS } from "./manage-style.js";
import { DAY_MS } from "./store.js";
import { MAX_IMPORT, STATUS } from "./subscribers.js";
import { dayOf, formatTime } from "./time.js";

const MESSAGES = {
  saved: "Saved.",
  removed: "Removed.",
  added: "Website added. Now make its first form.",
  "to-done": "Moved to Done.",
  "to-archive": "Moved to Archive.",
  "to-inbox": "Moved to the inbox.",
  "to-spam": "Moved to Spam.",
  sent: "Test sent. Check that it arrived.",
  sending: "It's on its way.",
  scheduled: "Scheduled.",
  unscheduled: "Back to a draft.",
  copied: "Here's a copy to work on.",
  "copied-form": "Here's the copy. It's closed until you switch it on.",
  "off-web": "It's not on the web.",
  "on-web": "It's on the web once it's sent.",
  restored: "Everything is back. If you use Turnstile, enter its keys again under Settings.",
  later: "Resend couldn't be reached to let them go. Try again in a minute.",
  left: "They won't get the newsletter any more.",
};

const page = (title, body) => html`<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex"><link rel="icon" href="${TAB_ICON_URL}"><title>${title}: ${NAME}</title>${CSS}</head><body>${body}</body></html>`;

const TABS = [
  ["inbox", "Inbox", "M2 9.500h3.500l1 1.800h3l1-1.800H14M2 9.500v3.200c0 .400.400.800.800.800h10.400c.400 0 .800-.400.800-.800V9.500L12 3H4z"],
  ["forms", "Forms", "M3 2.500h10v11H3zM5.500 5.500h5M5.500 8h5M5.500 10.500h2.500"],
  ["subscribers", "Subscribers", "M6 7.500a2.500 2.500 0 1 0 0-5 2.500 2.500 0 0 0 0 5zM1.500 13.500c.300-2.500 2-4 4.500-4s4.200 1.500 4.500 4M10.500 7.300a2.300 2.300 0 0 0 0-4.600M12 9.800c1.500.400 2.300 1.700 2.500 3.700"],
  ["newsletters", "Newsletters", "M1.800 3.500h12.400v9H1.800zM2 4l6 5 6-5"],
  ["settings", "Settings", "M2 4.500h5M11 4.500h3M2 11.500h3M9 11.500h5M9 6.500a2 2 0 1 0 0-4 2 2 0 0 0 0 4zM7 13.500a2 2 0 1 0 0-4 2 2 0 0 0 0 4z"],
];
const GRID = "M2.500 2.500h4v4h-4zM9.500 2.500h4v4h-4zM2.500 9.500h4v4h-4zM9.500 9.500h4v4h-4z";
const icon = (d) => html`<svg viewBox="0 0 16 16" aria-hidden="true"><path d="${d}"/></svg>`;
const ARROW = html`<svg class="arrow" viewBox="0 0 16 16" aria-hidden="true"><path d="M4.500 6.500 8 10l3.500-3.500"/></svg>`;

const problemNote = (problem) => problem && html`<p class="note bad" role="alert">${problem}</p>`;
const checkbox = (name, checked, label) => html`<label class="choice"><input type="checkbox" name="${name}" value="1"${checked && html` checked`}><span>${label}</span></label>`;
const toggle = (name, checked, label) => html`<label class="switch"><input type="checkbox" name="${name}" value="1"${checked && html` checked`}><i></i>${label}</label>`;
const copyBox = (code) => html`<div class="snippet"><code>${code}</code><button type="button" class="small" data-copy>Copy</button></div>`;
const removeBox = (summary, warning, action) => html`<details class="remove"><summary>${summary}</summary>
  <p>${warning}</p><form method="post" action="${action}"><button class="danger">${summary}</button></form></details>`;
const MARKS = html`<p class="hint"><code>{{name|there}}</code> becomes their first name. <code>**bold**</code> and <code>[link](https://...)</code> work too.</p>`;
const plural = (n, one, many) => `${n.toLocaleString("en-US")} ${n === 1 ? one : many}`;

// How someone signs in is their picture. The logos belong to their owners.
const FACES = { access: "/manage/face/access.png", google: "/manage/face/google.svg", discord: "/manage/face/discord.svg" };
const face = (way) => html`<span class="face ${way}"><img src="${FACES[way] ?? ICON_URL}" alt=""></span>`;
const titleOf = (person) => person.name || person.email || (person.method === "password" ? "Main password" : "Cloudflare login");

function shell(ctx, body) {
  const { website, websites, tab, title, person, manages, message, toast = MESSAGES[message], problem, unread } = ctx;
  const base = website && `/manage/w/${website.id}`;
  return page(website ? `${title}, ${website.name}` : title, html`<div class="app">
  <div class="side"><a class="who" href="/manage"><img src="${ICON_URL}" alt="">${NAME}</a>
    ${websites.length > 0 && html`<details class="pop site-pick"><summary><span class="label">${website?.name ?? "All websites"}</span>${ARROW}</summary><div class="menu">
      ${websites.map((one) => html`<a href="/manage/w/${one.id}/${tab ?? "inbox"}"${one.id === website?.id && html` aria-current="true"`}>${one.name}</a>`)}<hr><a href="/manage">All websites</a>${websites.length < MAX_WEBSITES && html`<a href="/manage/new">Add a website</a>`}</div></details>`}
    <nav aria-label="Manage">${website ? TABS.map(([id, label, d]) => html`<a href="${base}/${id}"${id === tab && html` aria-current="page"`}>${icon(d)}${label}${id === "inbox" && html`<span id="live-count" data-live>${unread > 0 && html`<span class="count" aria-label="${unread} unread">${unread}</span>`}</span>`}</a>`) : html`<a href="/manage" aria-current="page">${icon(GRID)}Websites</a>`}</nav>
    <div class="side-end"><button type="button" class="update" id="update" data-window="updates" hidden>Update available</button>
      <details class="pop"><summary>${face(person.method)}<span class="label">${titleOf(person)}</span><i class="dot" id="update-dot" hidden></i></summary>
        <div class="menu"><p class="soft">Signed in with ${WAYS[person.method]}${manages && ". Manages everything"}</p><hr>
          ${manages && html`<a href="/manage/window/people" data-window="people">People</a><a href="/manage/window/sign-in" data-window="sign-in">Sign-in settings</a>`}
          <a href="/manage/window/updates" data-window="updates">Check for updates</a><a href="/manage/window/activity" data-window="activity">Activity</a>${manages && html`<a href="/manage/export" data-export>Download everything</a>`}<hr>
          ${person.method === "access" ? html`<a href="/cdn-cgi/access/logout">Sign out</a>` : html`<form method="post" action="/manage/logout"><button>Sign out</button></form>`}</div></details></div></div>
  <main>${problemNote(problem)}${body}</main></div>${toast && html`<p class="toast" role="status">${toast}</p>`}<script src="/manage/app.js?v=${VERSION}"></script>`);
}

// Signing in

const SIGN_IN_PROBLEMS = {
  off: "That way to sign in is switched off.",
  expired: "That took too long. Try again.",
  cancelled: "You cancelled signing in.",
  refused: "They didn't let you in. If you run this copy, check the client ID and secret.",
  unreachable: "They couldn't be reached. Try again in a minute.",
  not_allowed: "That account isn't on the list of people who may sign in here.",
};

export const loginPage = (methods, { problem, code } = {}) => page("Sign in", html`<main class="narrow"><div class="card">
  <img class="mark" src="${ICON_URL}" alt=""><h1>Sign in to ${NAME}</h1>${problemNote(problem ?? SIGN_IN_PROBLEMS[code])}
  ${(methods.google || methods.discord) && html`<div class="ways">${["google", "discord"].filter((way) => methods[way]).map((way) => html`<a class="button" href="/manage/sign-in/${way}"><img src="${FACES[way]}" alt="">Continue with ${WAYS[way]}</a>`)}</div>`}
  ${methods.password && (methods.google || methods.discord) && html`<p class="or">or</p>`}
  ${methods.password && html`<form method="post" action="/manage/login"><div class="field"><label for="password">Password</label>
    <input id="password" name="password" type="password" autocomplete="current-password" required autofocus></div><button class="primary">Sign in</button></form>`}
  ${methods.access && !methods.password && !methods.google && !methods.discord && html`<p>This page needs Cloudflare login, and Cloudflare Access isn't protecting this address. Open it on the address you set up in Access, or add this one there with the path <code>manage</code>.</p>`}</div></main>`);

export const setupPage = (isShort) => page("Set up sign-in", html`<main class="narrow"><div class="card">
  <img class="mark" src="${ICON_URL}" alt=""><h1>Set up sign-in first</h1>
  <p>${isShort ? `The password is too short. It needs at least ${MIN_PASSWORD} characters.` : "This page stays off until there's a password."}</p>
  <p>In the Cloudflare dashboard, open this Worker's settings and add a <strong>secret</strong> named <code>ADMIN_PASSWORD</code> with at least ${MIN_PASSWORD} characters. Then reload this page.</p>
  <p class="soft">Once you're in, you can switch to Cloudflare, Google or Discord.</p></div></main>`);

// The windows behind the account menu. They open on top of the page, and also
// work as pages of their own.

const ROLES = [["", "Work on everything", "Answers, forms, subscribers and newsletters"], ["1", "Manage everything", "Also people, sign-in and removing websites"]];
const roles = (name, manages, attributes) => html`<select name="${name}"${attributes}>${ROLES.map(([value, label]) => html`<option value="${value}"${(value === "1") === manages && html` selected`}>${label}</option>`)}</select>`;
const windowFoot = (save) => html`<div class="foot">${save && html`<button class="primary">${save}</button>`}<button type="button" data-close>Close</button></div>`;

export const windowPage = (ctx, title, body) => shell({ ...ctx, title }, html`<div class="narrow-list card standalone">${body}</div>`);

export function peopleWindow(ctx, { config, methods }, problem) {
  const { person, origin } = ctx;
  const address = config.url || origin;
  return html`<h2>People</h2>
  ${methods.google || methods.discord ? html`<p class="soft">People on this list can sign in with ${[methods.google && "Google", methods.discord && "Discord"].filter(Boolean).join(" or ")}, using the email address below. Send them to <strong>${address}/manage</strong>.</p>`
    : html`<p class="soft">${methods.access ? "Everyone your Cloudflare Access policy lets in can sign in. Here you choose what they may do." : "Add people here, then switch on Google or Discord in Sign-in settings so they can get in."}</p>`}
  ${config.people.length === 0 ? html`<p>Nobody is on the list yet.</p>` : html`<ul>${config.people.map((one) => html`<li class="person"><span><strong>${one.email}</strong>${one.email === person.email && html`<br><span class="soft">You</span>`}</span>
    ${one.email === person.email ? html`<span class="soft" style="flex:none">${one.manages ? "Manages everything" : "Works on everything"}</span>` : html`<form method="post" action="/manage/window/people"><input type="hidden" name="email" value="${one.email}"><input type="hidden" name="do" value="change">${roles("manages", one.manages, html` aria-label="What ${one.email} can do" data-submit`)}</form>
    <form method="post" action="/manage/window/people"><input type="hidden" name="email" value="${one.email}"><input type="hidden" name="do" value="remove"><button class="danger" data-sure="Remove ${one.email}? They're signed out right away.${methods.access ? " Take them out of your Cloudflare Access policy too." : ""}">Remove</button></form>`}</li>`)}</ul>`}
  <form class="add-person" method="post" action="/manage/window/people"><input type="hidden" name="do" value="add"><div><label for="new-email">Email address</label><input id="new-email" name="email" type="email" maxlength="200" required></div><div><label for="new-manages">They can</label>${roles("manages", false, html` id="new-manages"`)}</div><button class="primary">Add</button></form>
  ${problem && html`<p class="note bad gap" role="alert">${problem}</p>`}
  <p class="hint gap">Everyone can read answers and send newsletters. Managing everything also means adding people, changing how you sign in, and removing websites.</p>${windowFoot()}`;
}

export function signInWindow(ctx, { config, methods, hasPassword, detected }, problem, values = null) {
  const v = values ?? {
    url: config.url || (ctx.origin.startsWith("https:") ? ctx.origin : ""),
    access: { on: methods.access, aud: config.access?.aud ?? "" },
    google: { on: Boolean(config.google), id: config.google?.id ?? "" }, discord: { on: Boolean(config.discord), id: config.discord?.id ?? "" },
    password: { on: !config.passwordOff && hasPassword },
  };
  const base = (v.url || "https://forms.example.com").replace(/\/+$/, "").replace(/^(?!https?:)/, "https://");
  const provider = (way, words, portal, name) => html`<fieldset class="way">${toggle(`${way}-on`, v[way].on, html`${face(way)}${WAYS[way]}`)}<div class="set"><p>In the <a href="${portal}" target="_blank" rel="noopener">${name}</a>, ${words}</p>${copyBox(`${base}/manage/sign-in/${way}/callback`)}
      <div class="two"><div class="field"><label for="${way}-id">Client ID</label><input id="${way}-id" name="${way}-id" value="${v[way].id}" autocomplete="off" spellcheck="false"></div>
      <div class="field"><label for="${way}-secret">Client secret</label><input id="${way}-secret" name="${way}-secret" type="password" autocomplete="off" placeholder="${config[way]?.secret ? "Saved. Leave empty to keep it." : ""}"></div></div></div></fieldset>`;
  const canUse = detected && detected !== v.access.aud;
  return html`<h2>Sign-in settings</h2><form method="post" action="/manage/window/sign-in">
  <div class="field"><label for="url">The address people open</label><input id="url" name="url" value="${v.url}" placeholder="https://forms.example.com" spellcheck="false"><p class="hint">Google and Discord need it. It has to start with https://.</p></div>
  <fieldset class="way">${toggle("access-on", v.access.on, html`${face("access")}Cloudflare`)}<div class="set"><p>For an address that's behind Cloudflare Access. <a href="${HOME}#cloudflare" target="_blank" rel="noopener">See the steps</a></p>
    ${canUse && html`<p class="note">This address is behind Access right now, with the tag <code>${detected}</code>. <button type="button" class="small" data-fill="aud" data-value="${detected}">Use it</button></p>`}
    <div class="field"><label for="aud">Application AUD tag</label><input id="aud" name="aud" value="${v.access.aud}" autocomplete="off" spellcheck="false"></div></div></fieldset>
  ${provider("google", "make an OAuth client ID for a web application with this redirect URI:", "https://console.cloud.google.com/apis/credentials", "Google Cloud console")}
  ${provider("discord", "open an application. Under OAuth2, add this redirect:", "https://discord.com/developers/applications", "Discord Developer Portal")}
  <p class="hint">Google and Discord only let in the people you've added under <a href="/manage/window/people" data-window="people">People</a>. ${config.people.length ? `That's ${config.people.length} now.` : "Nobody is yet, so start with yourself."}</p>
  <fieldset class="way">${toggle("password-on", v.password.on, html`${face("password")}Password`)}<div class="set"><p>${hasPassword ? "To change it, edit the secret named" : "Set it first, as a secret named"} <code>ADMIN_PASSWORD</code> in this Worker's settings.${hasPassword && " That signs out everyone who used it."} Whoever has it manages everything, so keep it to yourself.</p></div></fieldset>
  ${problem && html`<p class="note bad gap" role="alert">${problem}</p>`}${windowFoot("Save")}</form>`;
}

export const updatesWindow = ({ latest, releases, auto, problem }) => html`<h2>Updates</h2>
  <p role="status">${latest !== VERSION ? html`Version <strong>${latest}</strong> is out. You have ${VERSION}.` : problem ? `You have version ${VERSION}.` : `You have version ${VERSION}, which is the newest.`}</p>
  ${problem && html`<p class="note bad">${problem}</p>`}
  ${releases.map((release) => html`<h3 style="margin:20px 0 6px">New in ${release.version}</h3><ul class="news">${release.changes.map((change) => html`<li>${change}</li>`)}</ul>`)}
  ${latest !== VERSION && html`<div class="note gap"><p><strong>If your copy is a fork:</strong> open it on GitHub, select <strong>Sync fork</strong>, then <strong>Update branch</strong>. Cloudflare deploys it in a minute or two.</p><p><strong>If you used the Deploy to Cloudflare button:</strong> it takes a few commands. <a href="${HOME}#update-postlight" target="_blank" rel="noopener">See the steps</a></p></div>`}
  <form method="post" action="/manage/window/updates" class="gap"><input type="hidden" name="do" value="auto">${toggle("auto", auto, "Check once a day")}<p class="hint">${NAME} asks GitHub for its list of versions. It sends nothing about you.</p></form>${windowFoot()}`;

export const activityWindow = (activity, now, tz) => html`<h2>Activity</h2>
  ${activity.length === 0 ? html`<p class="soft">Nothing yet. Changes made here are listed for you to look back on.</p>` : html`<ol>${activity.map((one) => html`<li>${one.what}<br><span class="soft">${now - one.at < 60_000 ? "Just now" : formatTime(one.at, tz)}${one.who && `, ${one.who}`}</span></li>`)}</ol>`}${windowFoot()}`;

// Websites

export function websitesPage(ctx, counts) {
  const { websites } = ctx;
  return shell({ ...ctx, title: "Websites" }, html`<div class="head"><h1>Websites</h1>${websites.length < MAX_WEBSITES && html`<a class="button primary" href="/manage/new">Add a website</a>`}</div>
  <div id="live-websites" data-live>${websites.length === 0 ? html`<div class="card" style="max-width:640px"><p class="name">Add your first website</p><p class="soft">Each one has its own forms, answers, subscribers and newsletters. You can keep as many as you like here, also for other people.</p><p><a class="button primary" href="/manage/new">Add a website</a></p></div>
    ${ctx.manages && html`<div class="card gap" style="max-width:640px"><p class="name">Or put a backup back</p><p class="soft">The file you get from "Download everything", from this copy or another one. Nothing in it is sent by itself. Whoever unsubscribed after it was made may be on the list again.</p><div class="drop"><span id="restore-note" role="status">Drop the file here, or click to choose</span><input type="file" id="restore" accept=".json,application/json" aria-label="Choose a backup"></div></div>`}` : html`<div class="cards">${websites.map((one) => {
    const unread = counts.unread[one.id] ?? 0;
    return html`<a class="card tile" href="/manage/w/${one.id}/inbox"><div><span class="name">${one.logo && html`<img src="/picture/${one.logo}" alt="">`}${one.name}</span><p class="soft">${one.domains.join(", ") || "No address yet"}</p></div>
      <div class="stats"><div class="${unread > 0 && "new"}"><b>${unread}</b><span class="soft">unread</span></div><div><b>${counts.forms[one.id] ?? 0}</b><span class="soft">${counts.forms[one.id] === 1 ? "form" : "forms"}</span></div><div><b>${counts.subscribers[one.id] ?? 0}</b><span class="soft">${counts.subscribers[one.id] === 1 ? "subscriber" : "subscribers"}</span></div></div></a>`;
  })}</div>`}</div>`);
}

const domainField = (value) => html`<div class="field"><label for="domains">Web address</label><textarea id="domains" name="domains" rows="2" placeholder="example.com" spellcheck="false" autocapitalize="off">${value}</textarea>
  <p class="hint">Forms only work on the addresses listed here. One on each line. <code>www.</code> is included, and <code>*.example.com</code> covers everything below it. Add <code>localhost</code> to try things on your own computer.</p></div>`;

export const newWebsitePage = (ctx, values) => shell({ ...ctx, title: "Add a website" }, html`<div class="narrow-list"><div class="head"><h1>Add a website</h1><a href="/manage">Back to websites</a></div>
  <form class="card" method="post" action="/manage/new"><div class="field"><label for="name">Name</label><input id="name" name="name" value="${values.name}" maxlength="60" required placeholder="My website"><p class="hint">Visitors see it on form pages and in emails.</p></div>
  ${domainField(values.domains)}<input type="hidden" name="timezone" data-my-timezone><button class="primary">Add website</button></form></div>`);

export function settingsPage(ctx, site, { sentTo } = {}) {
  const { website, manages } = ctx;
  const base = `/manage/w/${website.id}/settings`;
  const keep = (area, label) => html`<div class="field"><label for="keep-${area}">${label}</label><select id="keep-${area}" name="keep-${area}">${KEEP_DAYS.map((days) => html`<option value="${days}"${days === site.keepDays[area] && html` selected`}>${days ? `After ${days} days` : "Never"}</option>`)}</select></div>`;
  return shell({ ...ctx, tab: "settings", title: "Settings" }, html`<div class="narrow-list"><div class="head"><h1>Settings</h1></div>
  <form method="post" action="${base}" enctype="multipart/form-data" data-guard>
    <div class="card"><h2>Website</h2><div class="field"><label for="name">Name</label><input id="name" name="name" value="${site.name}" maxlength="60" required></div>
      ${domainField(site.domains.join("\n"))}
      <div class="field"><label for="timezone">Time zone</label><select id="timezone" name="timezone">${[...new Set(["UTC", site.timezone, ...Intl.supportedValuesOf("timeZone")])].map((zone) => html`<option${zone === site.timezone && html` selected`}>${zone}</option>`)}</select></div></div>
    <div class="card gap"><h2>Look</h2><p class="soft">Used for form pages, confirmations and newsletters. Forms on your website take its own font and text color.</p>
      <div class="field"><span class="legend">Logo</span><div class="drop" data-drop><img class="logo"${site.logo ? html` src="/picture/${site.logo}"` : html` hidden`} alt=""><span data-drop-name role="status">${site.logo ? "Drop a new logo here, or click to choose" : "Drop a logo here, or click to choose"}</span><input type="file" name="logo" accept="image/png,image/jpeg,image/webp,image/gif" aria-label="Choose a logo"></div>
        <p class="hint">PNG, JPEG, WebP or GIF, up to 300 KB. SVG doesn't work in emails.</p>${site.logo && checkbox("removeLogo", false, "Remove this logo")}</div>
      <div class="field"><label for="accent">Color of buttons</label><input id="accent" name="accent" type="color" value="${site.accent}"></div></div>

    <h2 id="answers">Where new answers go</h2>
    <div class="card"><p class="soft">Answers are always saved in the inbox. To hear about new ones, add an email address, a webhook, or both.</p>
      <div class="two"><div class="field"><label for="emailTo">Email to</label><input id="emailTo" name="emailTo" type="email" value="${site.emailTo}" placeholder="you@example.com"></div>
      <div class="field"><label for="emailFrom">Email from</label><input id="emailFrom" name="emailFrom" type="email" value="${site.emailFrom}" placeholder="forms@yourdomain.com"></div></div>
      <p class="hint">Free with your own Cloudflare account. <strong>To</strong> has to be a verified destination address there, and <strong>From</strong> an address on a domain with Cloudflare email turned on. <a href="${HOME}#get-new-answers-by-email" target="_blank" rel="noopener">Step-by-step setup</a></p>
      <div class="field" style="margin-top:20px"><label for="webhook">Webhook</label><input id="webhook" name="webhook" type="url" value="${site.webhook}" placeholder="https://discord.com/api/webhooks/..."><p class="hint">Works with Discord, Slack, Zapier, Make, n8n or your own server. Treat the address like a password.</p></div>
      <div class="actions gap"><button name="do" value="test">Save and send a test</button></div></div>

    <h2 id="newsletters">Newsletters</h2>
    <div class="card"><p class="soft">Newsletters go out through <a href="https://resend.com" target="_blank" rel="noopener">Resend</a>, because Cloudflare doesn't send them. ${ctx.hasResend ? "Your key is set up." : html`First add your key to this Worker, as a secret named <code>RESEND_API_KEY</code>.`} <a href="${HOME}#set-up-newsletters" target="_blank" rel="noopener">Step-by-step setup</a></p>
      <div class="two"><div class="field"><label for="senderName">From name</label><input id="senderName" name="senderName" value="${site.senderName}" maxlength="60" placeholder="${site.name}"></div>
      <div class="field"><label for="senderEmail">From address</label><input id="senderEmail" name="senderEmail" type="email" value="${site.senderEmail}" placeholder="hello@yourdomain.com"><p class="hint">On a domain you've verified in Resend.</p></div></div>
      <div class="field"><label for="replyTo">Replies go to (optional)</label><input id="replyTo" name="replyTo" type="email" value="${site.replyTo}" placeholder="you@example.com"></div>
      <div class="field"><label for="address">Postal address</label><textarea id="address" name="address" rows="2" maxlength="300" placeholder="PO Box 123, Springfield, IL 62701">${site.address}</textarea><p class="hint">Shown at the bottom of every newsletter, because the law in the US and elsewhere asks for one. A PO box is fine.</p></div>
      <div class="field"><label for="testTo">Send a test to</label><input id="testTo" name="testTo" type="email" value="${sentTo ?? (ctx.person.email || site.emailTo)}" placeholder="you@example.com"></div>
      <div class="actions"><button name="do" value="test-newsletter">Save and send a test</button></div>
      <fieldset class="way gap">${toggle("welcome-on", site.welcome.on, "Welcome new subscribers by email")}<div class="set">
        <div class="field"><label for="welcome-subject">Subject</label><input id="welcome-subject" name="welcome-subject" value="${site.welcome.subject}" maxlength="200" placeholder="Welcome to ${site.name}"></div>
        <div class="field"><label for="welcome-text">Text</label><textarea id="welcome-text" name="welcome-text" rows="6" maxlength="5000" placeholder="Hi {{name|there}},&#10;&#10;Thanks for signing up. We write once a month.">${site.welcome.text}</textarea>${MARKS}</div>
        <p class="hint">Sent right after someone confirms, with a link to unsubscribe. People you add yourself don't get it.</p>
        <div class="actions gap"><button name="do" value="test-welcome">Save and send a test</button></div></div></fieldset>
      <fieldset class="way">${toggle("archive", site.archive, "Put past newsletters on the web")}<div class="set"><p>They're on a page of their own, and each email gets a link to its page. This includes the ones you've already sent. You can take single ones off.</p>${copyBox(`${ctx.origin}/news/${website.id}`)}</div></fieldset></div>

    <h2 id="spam">Spam</h2>
    <div class="card"><p class="soft">A hidden field, a timer and a limit per visitor already keep most spam out. If that isn't enough, add <a href="https://dash.cloudflare.com/?to=/:account/turnstile" target="_blank" rel="noopener">Cloudflare Turnstile</a>, which is free. Make a widget there for the addresses above${ctx.origin.startsWith("https:") && html` and <code>${new URL(ctx.origin).hostname}</code>`}.</p>
      <div class="two"><div class="field"><label for="turnstileKey">Site key</label><input id="turnstileKey" name="turnstileKey" value="${site.turnstileKey}" autocomplete="off" spellcheck="false"></div>
      <div class="field"><label for="turnstileSecret">Secret key</label><input id="turnstileSecret" name="turnstileSecret" type="password" autocomplete="off" placeholder="${website.turnstileSecret ? "Saved. Leave empty to keep it." : ""}"></div></div><p class="hint">Empty the site key to switch it off.</p></div>

    <h2>Delete answers automatically</h2>
    <div class="card"><div class="two">${keep("inbox", "Inbox")}${keep("done", "Done")}${keep("archive", "Archive")}</div><p class="hint">Counted from the day an answer arrives in that area. Spam goes after ${SPAM_DAYS} days.</p></div>
    <div class="save actions"><button class="primary" name="do" value="save">Save</button></div></form>
  ${manages && html`<details class="remove"><summary>Remove this website</summary><p>This deletes its forms, answers, subscribers and newsletters for good. Forms that are still on the website stop working.</p>
    <form method="post" action="${base}/remove"><div class="field"><label for="sure">Type ${website.name} to go on</label><input id="sure" name="sure" autocomplete="off" required style="max-width:360px"></div><button class="danger">Remove this website</button></form></details>`}</div>`);
}

// Inbox

const AREA_NAMES = { inbox: "Inbox", done: "Done", archive: "Archive", spam: "Spam" };
// What gave a bot away. Kept with the answer, so it's easy to tell if it was one.
const CAUGHT = { field: "It filled in the hidden field that people don't see.", time: "It was sent within two seconds of opening the form." };
const AREA_EMPTY = { inbox: "Nothing new. Answers from your forms arrive here.", done: "Nothing here. Answers you've dealt with go in this area.", archive: "Nothing archived. Move answers you want to hold on to here.", spam: "No spam. Answers that look like they came from a bot wait here, in case one didn't." };

// Like a mail app: the time for today, the date for anything older.
const shortTime = (ms, now, tz) => {
  const isToday = dayOf(ms, tz) === dayOf(now, tz);
  const part = formatTime(ms, tz).split(", ")[isToday ? 1 : 0];
  return isToday ? part.replace(/ \S+$/, "") : part;
};
const day = (ms, tz) => formatTime(ms, tz).split(",")[0];

export function inboxPage(ctx, forms, { area, search, form, unread, before }, { items, older, counts }) {
  const { website, now } = ctx;
  const base = `/manage/w/${website.id}/inbox`;
  const goesTo = [website.emailTo && `email to ${website.emailTo}`, website.webhook && "your webhook"].filter(Boolean).join(" and ");
  const keep = area === "spam" ? SPAM_DAYS : website.keepDays[area];
  const note = [area === "inbox" && (goesTo ? `New answers are also sent by ${goesTo}.` : html`New answers aren't sent anywhere else yet. <a href="/manage/w/${website.id}/settings#answers">Get them by email</a>.`), keep ? `They're deleted after ${keep} days here.` : ""];
  const link = (changes) => {
    const all = { in: area === "inbox" ? "" : area, q: search, form, unread: unread ? "1" : "", ...changes };
    const query = new URLSearchParams(Object.entries(all).filter(([, value]) => value)).toString();
    return `${base}${query && `?${query}`}`;
  };
  return shell({ ...ctx, tab: "inbox", title: "Inbox" }, html`<div class="mail"><div class="head"><h1>Inbox</h1>${forms.some((one) => one.count > 0) && html`<a class="button" href="${base}/export${form && `?form=${form}`}">Download</a>`}</div>
  ${forms.length === 0 ? html`<div class="card"><p class="name">Start with a form</p><p class="soft">Once it's on your website, answers arrive here.</p><p><a class="button primary" href="/manage/w/${website.id}/forms/new">Make a form</a></p></div>` : html`<form class="filters" data-filters method="get" action="${base}" role="search">
    ${area !== "inbox" && html`<input type="hidden" name="in" value="${area}">`}
    <input type="search" name="q" value="${search}" maxlength="100" placeholder="Search answers, emails and codes" aria-label="Search answers">
    ${forms.length > 1 && html`<select name="form" aria-label="Show answers to"><option value="">All forms</option>${forms.map((one) => html`<option value="${one.id}"${one.id === form && html` selected`}>${one.name}</option>`)}</select>`}
    <label class="choice"><input type="checkbox" name="unread" value="1"${unread && html` checked`}>Unread only</label><noscript><button>Search</button></noscript></form>
  <div id="live-answers" data-live><nav class="areas" aria-label="Areas">${Object.entries(AREA_NAMES).map(([id, name]) => html`<a href="${link({ in: id === "inbox" ? "" : id })}"${id === area && html` aria-current="page"`}>${name} ${counts[id] || ""}</a>`)}</nav>
  ${items.length === 0 ? html`<div class="card">${search || form || unread ? html`Nothing in ${AREA_NAMES[area]} matches. <a href="${link({ q: "", form: "", unread: "" })}">Clear the filters</a>` : AREA_EMPTY[area]}</div>` : html`<ul class="card inbox">${items.map((a) => html`<li${!a.seen && html` class="unread"`}><a href="${base}/${a.code}">
      <span class="from">${!a.seen && html`<span class="hide">Unread. </span>`}${a.who || a.email || "No name given"}</span>
      <span class="line"><b>${a.form_name}</b> <span class="soft">${a.start.replace(/\s+/g, " ")}</span></span>
      ${a.problem && html`<span class="down">Not all sent</span>`}<span class="when">${shortTime(a.created_at, now, website.timezone)}</span></a></li>`)}</ul>`}
  ${(older || before > 0) && html`<p class="actions gap">${before > 0 && html`<a class="button" href="${link({})}">Newest</a>`}${older && html`<a class="button" href="${link({ before: older })}">Older</a>`}</p>`}
  <p class="soft gap">${note[0]} ${note[1]}</p></div>`}</div>`);
}

export function answerPage(ctx, answer, area) {
  const { website } = ctx;
  const base = `/manage/w/${website.id}/inbox`;
  const answers = JSON.parse(answer.data);
  const reply = `mailto:${encodeURIComponent(answer.email)}?subject=${encodeURIComponent(`Re: ${answer.form_name}, ${website.name} (${answer.code})`)}`;
  const show = (a) => (a.type === "email" ? html`<a href="mailto:${a.value}">${a.value}</a>` : a.type === "tel" ? html`<a href="tel:${a.value.replace(/[^\d+]/g, "")}">${a.value}</a>` : answerText(a));
  const keep = area === "spam" ? SPAM_DAYS : website.keepDays[area];
  return shell({ ...ctx, tab: "inbox", title: `Answer ${answer.code}` }, html`<div class="narrow-list"><div class="head"><h1>${answer.who || answer.form_name}</h1><a href="${base}${area !== "inbox" && `?in=${area}`}">Back to ${AREA_NAMES[area]}</a></div>
  <section class="card">${answers.length ? html`<dl class="answers">${answers.map((a) => html`<div><dt>${a.label}</dt><dd>${show(a)}</dd></div>`)}</dl>` : html`<p class="soft">They sent the form empty.</p>`}
    <p class="soft facts">${answer.form_name}, ${formatTime(answer.created_at, website.timezone)}. Code <code>${answer.code}</code>${answer.page && html`<br>Sent from <a href="${answer.page}" target="_blank" rel="noopener noreferrer">${answer.page}</a>`}</p>
    ${area === "spam" && CAUGHT[answer.caught] && html`<p class="note warn gap">Caught as spam. ${CAUGHT[answer.caught]}</p>`}
    ${answer.problem && html`<p class="note bad gap">This didn't go out. ${answer.problem}</p>`}</section>
  <form class="actions gap" method="post" action="${base}/${answer.code}"><input type="hidden" name="from" value="${area}">
    ${answer.email && html`<a class="button primary" href="${reply}">Reply</a>`}${Object.entries({ done: "Move to Done", archive: "Archive", inbox: area === "spam" ? "Not spam" : "Move to Inbox", spam: "Spam" }).filter(([id]) => id !== area).map(([id, label]) => html`<button name="do" value="${id}">${label}</button>`)}<button name="do" value="unread">Mark as unread</button><button class="danger push" name="do" value="remove">Delete</button></form>
  ${keep > 0 && html`<p class="soft gap">Deletes ${day(answer.moved_at + keep * DAY_MS, website.timezone)}</p>`}</div>`);
}

// Forms

export function formsPage(ctx, forms) {
  const { website, now } = ctx;
  const base = `/manage/w/${website.id}/forms`;
  return shell({ ...ctx, tab: "forms", title: "Forms" }, html`<div class="narrow-list"><div class="head"><h1>Forms</h1>${forms.length < MAX_FORMS && html`<a class="button primary" href="${base}/new">New form</a>`}</div>
  <div id="live-forms" data-live>${forms.length === 0 ? html`<div class="card"><p>No forms yet.</p><p class="soft">Make one, then paste one line into your website.</p></div>` : html`<div class="card list">${forms.map((form) => html`<div class="item"><div><a class="name" href="${base}/${form.id}">${form.name}</a> ${!form.open && html`<span class="state pending">Closed</span>`}<br><span class="soft">${form.keep ? (form.count ? `${plural(form.count, "answer", "answers")}, last ${shortTime(form.last, now, website.timezone)}` : "No answers yet") : "Signs people up for the newsletter"}</span></div>
    <div class="actions"><a class="button small" href="${base}/${form.id}">Edit</a><a class="button small" href="${base}/${form.id}/share">Put on website</a>${form.count > 0 && html`<a class="button small" href="/manage/w/${website.id}/inbox?form=${form.id}">Answers</a>`}</div></div>`)}</div>`}</div></div>`);
}

export const startersPage = (ctx) => shell({ ...ctx, tab: "forms", title: "New form" }, html`<div class="narrow-list"><div class="head"><h1>New form</h1><a href="/manage/w/${ctx.website.id}/forms">Back to forms</a></div>
  <div class="cards">${Object.entries(STARTERS).map(([id, one]) => html`<a class="card tile" href="/manage/w/${ctx.website.id}/forms/new?start=${id}"><span class="name">${one.label}</span><p class="soft">${one.about}</p></a>`)}</div></div>`);

// What the page hands to its script. "<" can't end the tag early this way.
const state = (id, data) => html`<script type="application/json" id="${id}">${raw(JSON.stringify(data).replaceAll("<", "\\u003c"))}</script>`;

const stage = (label, widths) => html`<section class="stage" aria-label="${label}"><div class="stage-bar"><span><span class="name">Live view</span> <span class="soft" id="view-note" role="status"></span></span><div class="seg">${widths.map(([name, width], i) => html`<button type="button" data-width="${width}" aria-pressed="${i === 0 ? "true" : "false"}">${name}</button>`)}</div></div>
  <div class="frame"><iframe id="view" title="${label}" sandbox="allow-same-origin"></iframe></div></section>`;

const formTabs = (base, form, tab) => html`<div><nav class="areas" aria-label="This form"><a href="${base}/${form.id}"${tab === "edit" && html` aria-current="page"`}>Edit</a><a href="${base}/${form.id}/share"${tab === "share" && html` aria-current="page"`}>Put on website</a></nav></div>`;

export function formPage(ctx, form, replyProblem) {
  const { website } = ctx;
  const base = `/manage/w/${website.id}/forms`;
  const isNew = !form.id;
  const { id, name, open, rev, websiteId, ...data } = form;
  return shell({ ...ctx, tab: "forms", title: isNew ? "New form" : name }, html`<div class="head"><h1>${isNew ? "New form" : name}</h1><a href="${base}">Back to forms</a></div>
  ${!isNew && formTabs(base, form, "edit")}
  <div class="editor" id="form-editor" data-save="${base}/${id ?? "new"}" data-view="${base}/preview"><div>
    <div class="card"><div class="field"><label for="form-name">Name</label><input id="form-name" maxlength="60" value="${name}"><p class="hint">Also the heading of the form's own page.</p></div>
      ${toggle("form-open", open !== false, "Takes answers")}</div>
    <h2>Fields</h2><div class="blocks" id="fields"></div><div class="adds" id="add-field" data-label="Add a field"></div>
    <h2>Newsletter</h2><div class="card"><fieldset><legend>Sign people up for the newsletter</legend>
      <label class="choice"><input type="radio" name="subscribe" value="off"><span>No</span></label>
      <label class="choice"><input type="radio" name="subscribe" value="ask"><span>Ask, with a checkbox</span></label>
      <label class="choice"><input type="radio" name="subscribe" value="always"><span>Always<br><span class="soft">For a form that's only there to sign up</span></span></label></fieldset>
      <div class="field" id="subscribe-label"><label for="form-subscribeLabel">Text of the checkbox</label><input id="form-subscribeLabel" maxlength="200"></div>
      <p class="hint">Everyone gets an email with a link to confirm first.</p></div>
    <h2>What visitors see after sending</h2><div class="card"><div class="field"><label for="form-button">Text of the button</label><input id="form-button" maxlength="60"></div>
      <div class="field"><label for="form-thanks">Message</label><textarea id="form-thanks" rows="2" maxlength="500"></textarea></div>
      <div class="field"><label for="form-redirect">Or go to this page instead (optional)</label><input id="form-redirect" type="url" maxlength="500" placeholder="https://"></div>
</div>
    <h2>What happens with an answer</h2><div class="card">${toggle("form-keep", true, "Save answers in the inbox")}
      <div class="field gap" id="form-to"><label for="form-emailTo">Email them to (optional)</label><input id="form-emailTo" type="email" maxlength="200" placeholder="${website.emailTo || "you@example.com"}"><p class="hint">${website.emailTo ? html`Leave it empty to use ${website.emailTo}, from Settings.` : "Only for this form."} It has to be a verified destination address in Cloudflare.</p></div>
      <fieldset class="way">${toggle("form-reply", false, "Send an automatic reply")}<div class="set">${replyProblem && html`<p class="note warn">${replyProblem} Until then, no reply goes out. <a href="/manage/w/${website.id}/settings#newsletters">Open Settings</a></p>`}
        <div class="field"><label for="reply-subject">Subject</label><input id="reply-subject" maxlength="200" placeholder="We got your message"></div>
        <div class="field"><label for="reply-text">Text</label><textarea id="reply-text" rows="6" maxlength="5000" placeholder="Hi {{name|there}},&#10;&#10;Thanks for writing. We answer within two days."></textarea>${MARKS}</div>
        <p class="hint">Goes to the address they fill in, at most three times a day. Each one counts toward your daily limit at Resend.</p></div></fieldset></div>
    <div class="save actions"><button type="button" class="primary" id="save">${isNew ? "Create form" : "Save changes"}</button><span class="soft" id="save-note" role="status"></span></div>
    ${!isNew && html`<form class="gap" method="post" action="${base}/${id}/copy"><button>Make a copy</button></form>`}${!isNew && removeBox("Remove this form", "It stops working on your website. Its answers stay in the inbox.", `${base}/${id}/remove`)}</div>
  ${stage("The form", [["Wide", 700], ["Phone", 390]])}</div>
  <noscript><p class="note bad">The editor needs JavaScript.</p></noscript>
  ${state("form-state", { form: { ...FORM, ...data }, rev: rev ?? 0, types: FIELD_TYPES, maxFields: MAX_FIELDS })}`);
}

export function sharePage(ctx, form) {
  const { website, origin } = ctx;
  const base = `/manage/w/${website.id}/forms`;
  return shell({ ...ctx, tab: "forms", title: form.name }, html`<div class="narrow-list"><div class="head"><h1>${form.name}</h1><a href="${base}">Back to forms</a></div>${formTabs(base, form, "share")}
  ${!form.open && html`<p class="note warn">This form is closed, so visitors don't see it.</p>`}
  ${website.domains.length === 0 ? html`<p class="note bad">Add your website's address first, or the form won't take answers there. <a href="/manage/w/${website.id}/settings">Open Settings</a></p>` : html`<p class="soft">Works on ${website.domains.join(", ")}. <a href="/manage/w/${website.id}/settings">Change that</a></p>`}
  <div class="card"><h2>On your website</h2><p>Paste this where the form should be. In a website builder, use a block for custom code or HTML.</p>${copyBox(scriptTag(form, origin))}
    <p class="hint gap">It takes your website's font and text color. For the rest, set <code>--postlight-accent</code>, <code>--postlight-button-text</code>, <code>--postlight-radius</code>, <code>--postlight-line</code> or <code>--postlight-field</code> in your CSS.</p></div>
  <div class="card gap"><h2>As a link</h2><p>The form on a page of its own, for social media, an email or a QR code.</p>${copyBox(`${origin}/f/${form.id}`)}<p class="gap"><a class="button small" href="/f/${form.id}" target="_blank">Open it</a></p></div>
  <details class="card gap"><summary>Your own HTML</summary><p>For full control. It works without any script. Change whatever you like, as long as each <code>name</code> stays the same.</p>${copyBox(plainHtml(form, website, origin))}
    <p class="hint gap">When you change the fields here, change them there too.</p></details></div>`);
}

// Subscribers

const STATUS_CLASS = { active: "up", pending: "slow", unsubscribed: "pending" };

export function subscribersPage(ctx, { status, search, before }, { items, older, counts, waiting, waitingProblem }, setup) {
  const { website } = ctx;
  const base = `/manage/w/${website.id}/subscribers`;
  const tz = website.timezone;
  const total = Object.values(counts).reduce((sum, n) => sum + n, 0);
  const link = (changes) => {
    const query = new URLSearchParams(Object.entries({ status: status === "active" ? "" : status, q: search, ...changes }).filter(([, value]) => value)).toString();
    return `${base}${query && `?${query}`}`;
  };
  const when = (one) => (one.problem ? one.problem : one.status === "pending" ? (one.mail ? "Email with the link is waiting to go out" : `Asked ${day(one.asked_at, tz)}`) : one.status === "unsubscribed" ? `Left ${day(one.left_at, tz)}` : `Since ${day(one.confirmed_at || one.created_at, tz)}`);
  return shell({ ...ctx, tab: "subscribers", title: "Subscribers" }, html`<div class="mail"><div class="head"><h1>Subscribers</h1><div class="actions">${total > 0 && html`<a class="button" href="${base}/export">Download</a>`}<a class="button" href="${base}/add">Add people</a></div></div>
  ${setup && html`<p class="note warn">${setup} Until then, people who sign up are kept here, but get no email to confirm. <a href="/manage/w/${website.id}/settings#newsletters">Open Settings</a></p>`}
  <form class="filters" data-filters method="get" action="${base}" role="search">${status !== "active" && html`<input type="hidden" name="status" value="${status}">`}<input type="search" name="q" value="${search}" maxlength="100" placeholder="Search emails and names" aria-label="Search subscribers"><noscript><button>Search</button></noscript></form>
  <div id="live-subscribers" data-live><nav class="areas" aria-label="Status">${Object.entries(STATUS).map(([id, name]) => html`<a href="${link({ status: id === "active" ? "" : id })}"${id === status && html` aria-current="page"`}>${name} ${counts[id] || ""}</a>`)}</nav>
  ${waiting > 0 && !setup && html`<p class="note ${waitingProblem && "bad"}">${plural(waiting, "person is", "people are")} still being added to Resend, about 15 a minute.${waitingProblem && ` ${waitingProblem}`}</p>`}
  ${items.length === 0 ? html`<div class="card">${search ? "Nobody matches." : { active: html`Nobody has subscribed yet. Make a <a href="/manage/w/${website.id}/forms/new?start=signup">sign-up form</a>, or add a checkbox to a form you have.`, pending: "Nobody is waiting.", unsubscribed: "Nobody has left." }[status]}</div>` : html`<div class="card table"><table><tbody>${items.map((one) => html`<tr><td><strong>${one.email}</strong>${one.name && html`<br><span class="soft">${one.name}</span>`}</td>
    <td class="soft">${one.added_by ? `Added by ${one.added_by}` : one.source}</td><td class="${one.problem ? "down" : "soft"}">${when(one)}</td>
    <td style="text-align:right"><form method="post" action="${base}/${one.id}"><input type="hidden" name="from" value="${status}">${one.status === "active" ? html`<button class="small" name="do" value="leave">Unsubscribe</button>` : html`<button class="small danger" name="do" value="remove" data-sure="Delete ${one.email} from the list?${one.status === "unsubscribed" ? " Nothing will remember then that they left, so adding a list later could sign them up again." : ""}">Delete</button>`}</form></td></tr>`)}</tbody></table></div>`}
  ${(older || before > 0) && html`<p class="actions gap">${before > 0 && html`<a class="button" href="${link({})}">Newest</a>`}${older && html`<a class="button" href="${link({ before: older })}">Older</a>`}</p>`}
  <p class="soft gap">People who don't confirm within 14 days are forgotten.</p></div></div>`);
}

export const addPeoplePage = (ctx, values) => shell({ ...ctx, tab: "subscribers", title: "Add people" }, html`<div class="narrow-list"><div class="head"><h1>Add people</h1><a href="/manage/w/${ctx.website.id}/subscribers">Back to subscribers</a></div>
  <form class="card" method="post" action="/manage/w/${ctx.website.id}/subscribers/add" enctype="multipart/form-data">
    <div class="field"><label for="people">Email addresses</label><textarea id="people" name="people" rows="8" placeholder="ana@example.com, Ana&#10;ben@example.com, Ben" spellcheck="false">${values.people}</textarea><p class="hint">One person on each line. A name after a comma is optional.</p></div>
    <div class="field"><label for="file">Or a CSV file</label><input id="file" name="file" type="file" accept=".csv,text/csv,text/plain"><p class="hint">From Mailchimp, a spreadsheet or anywhere else, up to ${MAX_IMPORT.toLocaleString("en-US")} people at a time. Anyone marked as unsubscribed in it is left out.</p></div>
    <div class="field">${checkbox("agreed", false, "These people agreed to get this newsletter")}<p class="hint">They're added right away, without an email to confirm. Adding people who didn't ask is against the law in many places, and gets your address marked as spam. Whoever unsubscribed here before isn't added again.</p></div>
    <button class="primary">Add them</button></form></div>`);

// Newsletters

const NEWS_STATE = { draft: ["Draft", "pending"], scheduled: ["Scheduled", "slow"], sending: ["Sending", "slow"], sent: ["Sent", "up"] };

export function newslettersPage(ctx, items, setup) {
  const { website } = ctx;
  const base = `/manage/w/${website.id}/newsletters`;
  const tz = website.timezone;
  return shell({ ...ctx, tab: "newsletters", title: "Newsletters" }, html`<div class="narrow-list"><div class="head"><h1>Newsletters</h1><a class="button primary" href="${base}/new">New newsletter</a></div>
  ${setup && html`<p class="note warn">You can write newsletters, but not send them yet. ${setup} <a href="/manage/w/${website.id}/settings#newsletters">Open Settings</a></p>`}
  <div id="live-newsletters" data-live>${items.length === 0 ? html`<div class="card">No newsletters yet.</div>` : html`<div class="card list">${items.map((one) => {
    const [label, style] = NEWS_STATE[one.status];
    const about = one.status === "sent" ? `${plural(one.people, "person", "people")}, ${formatTime(one.sent_at, tz)}` : one.status === "scheduled" ? formatTime(one.send_at, tz) : one.status === "sending" ? one.problem || "Being handed to Resend" : `Changed ${formatTime(one.updated_at, tz)}`;
    return html`<div class="item"><div><a class="name" href="${base}/${one.id}">${one.subject || "No subject yet"}</a><br><span class="soft">${about}</span>${one.status === "draft" && one.problem && html`<br><span class="down">Not sent: ${one.problem}</span>`}</div><span class="state ${style}">${label}</span></div>`;
  })}</div>`}</div></div>`);
}

export function newsletterEditor(ctx, newsletter) {
  const base = `/manage/w/${ctx.website.id}/newsletters`;
  const { id, subject, preview, blocks, rev, problem } = newsletter;
  return shell({ ...ctx, tab: "newsletters", title: id ? subject || "Newsletter" : "New newsletter" }, html`<div class="head"><h1>${id ? subject || "No subject yet" : "New newsletter"}</h1><a href="${base}">Back to newsletters</a></div>
  ${problem && html`<p class="note bad">It wasn't sent. ${problem}</p>`}
  <div class="editor" id="news-editor" data-save="${base}/${id ?? "new"}" data-view="${base}/preview" data-upload="${base}/picture"><div>
    <div class="card"><div class="field"><label for="news-subject">Subject</label><input id="news-subject" maxlength="200"></div>
      <div class="field"><label for="news-preview">Preview text (optional)</label><input id="news-preview" maxlength="200"><p class="hint">Mail apps show it after the subject.</p></div></div>
    <h2>Content</h2><div class="blocks" id="content"></div><div class="adds" id="add-block" data-label="Add"></div>
    <div class="save actions"><button type="button" class="primary" id="save">Save draft</button><button type="button" id="save-next">Save and go to sending</button><span class="soft" id="save-note" role="status"></span></div>
    ${id && removeBox("Delete this draft", "It's gone for good.", `${base}/${id}/remove`)}</div>
  ${stage("The newsletter", [["Computer", 680], ["Phone", 390]])}</div>
  <noscript><p class="note bad">The editor needs JavaScript.</p></noscript>
  ${state("news-state", { subject, preview, blocks, rev: rev ?? 0, kinds: BLOCKS })}`);
}

// For one that can't be changed any more, and to send one that still can.
export function newsletterPage(ctx, newsletter, { setup, problem: missing, count, waiting, sendAt, testTo }) {
  const { website } = ctx;
  const list = `/manage/w/${website.id}/newsletters`;
  const base = `${list}/${newsletter.id}`;
  const tz = website.timezone;
  const { status, subject } = newsletter;
  const blocked = setup ?? missing ?? (count === 0 ? "Nobody has subscribed yet." : null);
  return shell({ ...ctx, tab: "newsletters", title: subject || "Newsletter" }, html`<div class="head"><h1>${subject || "No subject yet"}</h1><a href="${status === "draft" ? base : list}">${status === "draft" ? "Back to writing" : "Back to newsletters"}</a></div>
  <div class="editor"><div id="live-newsletter" data-live>${status === "draft" ? html`
    ${blocked && html`<p class="note bad">${blocked}${setup && html` <a href="/manage/w/${website.id}/settings#newsletters">Open Settings</a>`}</p>`}
    <div class="card"><h2>Try it first</h2><form method="post" action="${base}/test"><div class="field"><label for="testTo">Send a test to</label><input id="testTo" name="to" type="email" value="${testTo}" required></div><button${(setup || missing) && html` disabled`}>Send a test</button></form></div>
    <div class="card gap"><h2>Send it</h2><p>It goes to <strong>${plural(count, "person", "people")}</strong>, from ${website.senderName || website.name}${website.senderEmail && ` (${website.senderEmail})`}. Once it's sent, it can't be taken back.</p>
      ${waiting > 0 && html`<p class="note warn">${plural(waiting, "new person isn't", "new people aren't")} in Resend yet and would miss it. Wait a few minutes, or schedule it. A scheduled one waits for them.</p>`}
      <form method="post" action="${base}/send"><button class="primary" data-sure="Send “${subject}” to ${plural(count, "person", "people")} now? This can't be undone."${blocked && html` disabled`}>Send now</button></form></div>
    <div class="card gap"><h2>Or schedule it</h2><form method="post" action="${base}/schedule"><div class="field"><label for="at">When</label><input id="at" name="at" type="datetime-local" value="${sendAt}" required><p class="hint">In ${tz}. Whoever is subscribed at that moment gets it.</p></div><button${(setup || missing) && html` disabled`}>Schedule</button></form></div>`
    : status === "scheduled" ? html`<div class="card"><p class="name">Goes out ${formatTime(newsletter.send_at, tz)}</p><p class="soft">To everyone who's subscribed at that moment. That's ${plural(count, "person", "people")} now.</p>${blocked && html`<p class="note bad">${blocked}</p>`}
      <div class="actions gap"><form method="post" action="${base}/unschedule"><button>Back to a draft</button></form><form method="post" action="${base}/send"><button data-sure="Send “${subject}” to ${plural(count, "person", "people")} now? This can't be undone."${blocked && html` disabled`}>Send now</button></form></div></div>`
    : status === "sending" ? html`<div class="card"><p class="name">Sending</p><p class="soft">It's being handed to Resend, which sends it to ${plural(newsletter.people, "person", "people")}. You can close this page.</p>${newsletter.problem && html`<p class="note warn">${newsletter.problem} It's tried again every few minutes, and never goes out twice.</p>`}</div>`
    : html`<div class="card"><p class="name">Sent to ${plural(newsletter.people, "person", "people")}</p><p class="soft">${formatTime(newsletter.sent_at, tz)}. <a href="https://resend.com/broadcasts/${newsletter.broadcast}" target="_blank" rel="noopener">See how it did in Resend</a></p></div>`}
    ${website.archive && html`<div class="card gap"><h2>On the web</h2>${newsletter.hidden ? html`<p>This one is left off your page with past newsletters.</p>` : status === "sent" ? copyBox(`${ctx.origin}/news/${website.id}/${newsletter.id}`) : html`<p>Once it's sent, it's also on your <a href="/news/${website.id}" target="_blank">page with past newsletters</a>.</p>`}
      <form class="gap" method="post" action="${base}/web">${newsletter.hidden ? html`<input type="hidden" name="show" value="1"><button>Put it on the web</button>` : html`<button>Leave it off</button>`}</form></div>`}
    ${status !== "draft" && html`<form class="gap" method="post" action="${base}/copy"><button>Use it as a new draft</button></form>`}</div>
  ${stage("The newsletter", [["Computer", 680], ["Phone", 390]])}</div>
  ${state("news-view", { address: `${base}/view` })}`);
}

export const problemWindow = (problem, back) => html`<h2>It wasn't sent</h2><p class="note bad">${problem}</p><p><a class="button" href="${back}">Back to the newsletter</a></p>`;

export const notFoundPage = (ctx) => shell({ ...ctx, title: "Not found" }, html`<h1>Not found</h1><p class="gap">That page doesn't exist, or the item was removed. <a href="/manage">Go to websites</a></p>`);
export const notAllowedPage = (ctx) => shell({ ...ctx, title: "Not allowed" }, html`<h1>You can't do that</h1><p class="gap">Only people who manage everything can. Ask one of them, or go <a href="/manage">back to websites</a>.</p>`);
