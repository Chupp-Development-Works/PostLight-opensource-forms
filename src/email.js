import { HOME, NAME } from "./brand.js";
import { answerText } from "./config.js";
import { html, raw } from "./html.js";
import { formatTime } from "./time.js";

// Emails are built from tables with inline styles, because many mail apps
// ignore anything newer.
export const ICON_ID = "postlight-icon";

const FONT = "-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif";

const DARK = html`<style>
  :root { color-scheme: light dark; supported-color-schemes: light dark; }
  @media (prefers-color-scheme: dark) {
    .page { background: #0c1119 !important; } .card { background: #171e29 !important; } .ink { color: #eef2f8 !important; }
    .soft, .soft a { color: #a3afc3 !important; } .well { background: #0f151e !important; }
    .line { border-color: #2b3546 !important; } .post-button { background: #ffd84a !important; } .post-button a { color: #1d1300 !important; }
  }
  @media (max-width: 480px) { .pad { padding-left: 22px !important; padding-right: 22px !important; } }
</style>`;

const fact = (label, value) => html`<tr>
  <td class="soft line" width="120" valign="top" style="padding:12px 12px 12px 0;border-top:1px solid #e3e8f0;font:15px/22px ${FONT};color:#5b6780">${label}</td>
  <td class="ink line" valign="top" style="padding:12px 0;border-top:1px solid #e3e8f0;font:15px/22px ${FONT};color:#131b28;word-break:break-word;white-space:pre-line">${value}</td></tr>`;

const well = (text) => html`<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="margin:0 0 12px"><tr><td class="well ink" bgcolor="#f3f6fa" style="background:#f3f6fa;border-left:4px solid #e0a000;border-radius:0 8px 8px 0;padding:18px 20px;font:17px/27px ${FONT};color:#131b28;white-space:pre-line;word-break:break-word">${text}</td></tr></table>`;

const peekLine = (peek) => html`<div style="display:none;max-height:0;overflow:hidden">${peek.slice(0, 140)}</div>`;

// What the owner gets for a new answer. It wears Postlight's own look.
export function answerEmail(website, answer, origin) {
  const { code, formName, answers, email, page, at, isTest } = answer;
  const sent = formatTime(at, website.timezone);
  const link = `${origin}/manage/w/${website.id}/inbox${isTest ? "" : `/${code}`}`;
  // The longest text is most likely what it's about, so it gets the room.
  const main = answers.filter((a) => a.type === "textarea").sort((a, b) => b.value.length - a.value.length)[0];
  const rest = answers.filter((a) => a !== main);
  const heading = isTest ? "Email is working" : `New answer: ${formName}`;
  const intro = isTest ? "Answers from your forms will arrive here, looking like this one." : `Someone filled in a form on ${website.name}.`;
  const reply = email && `Reply to this email to answer ${email}.`;
  return {
    subject: isTest ? `${website.name}: email is working` : `${website.name}: ${formName} (${code})`,
    text: [...answers.map((a) => `${a.label}: ${answerText(a)}`), "", `Sent: ${sent}`, ...(page ? [`From the page: ${page}`] : []), "", ...(reply ? [reply] : []), `Open it in ${NAME}: ${link}`].join("\n"),
    html: html`<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><meta name="color-scheme" content="light dark"><meta name="supported-color-schemes" content="light dark"><title>${heading}</title>${DARK}</head>
<body class="page" style="margin:0;padding:0;background:#edf0f5">${peekLine(answers.map(answerText).join(" "))}
<table role="presentation" class="page" width="100%" cellpadding="0" cellspacing="0" border="0" style="background:#edf0f5"><tr><td align="center" style="padding:32px 12px">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="max-width:580px">
  <tr><td class="pad" bgcolor="#1b2330" style="background:#1b2330;border-radius:14px 14px 0 0;padding:22px 36px">
    <table role="presentation" cellpadding="0" cellspacing="0" border="0"><tr>
      <td style="padding-right:12px"><img src="cid:${ICON_ID}" width="40" height="40" alt="" style="display:block;border:0"></td>
      <td style="font:600 20px/40px ${FONT};color:#ffffff">${NAME}</td></tr></table></td></tr>
  <tr><td height="4" bgcolor="#ffd84a" style="height:4px;font-size:0;line-height:0;background:#ffd84a">&nbsp;</td></tr>
  <tr><td class="card pad" bgcolor="#ffffff" style="background:#ffffff;border-radius:0 0 14px 14px;padding:34px 36px 36px">
    <h1 class="ink" style="margin:0 0 6px;font:600 28px/34px ${FONT};letter-spacing:-.4px;color:#131b28">${heading}</h1>
    <p class="soft" style="margin:0 0 24px;font:16px/24px ${FONT};color:#5b6780">${intro}</p>
    ${main && well(main.value)}<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="margin:14px 0 28px">${rest.map((a) => fact(a.label, a.type === "email" ? html`<a class="ink" href="mailto:${a.value}" style="color:#131b28">${a.value}</a>` : answerText(a)))}${fact("Sent", sent)}${page && fact("Page", page)}${!isTest && fact("Code", code)}</table>
    <table role="presentation" cellpadding="0" cellspacing="0" border="0"><tr><td class="post-button" bgcolor="#1b2330" style="background:#1b2330;border-radius:8px"><a href="${link}" style="display:inline-block;padding:13px 24px;font:600 16px/22px ${FONT};color:#ffffff;text-decoration:none">Open in ${NAME}</a></td></tr></table>
    ${reply && html`<p class="soft" style="margin:18px 0 0;font:15px/23px ${FONT};color:#5b6780">${reply}</p>`}
  </td></tr>
  <tr><td class="soft pad" align="center" style="padding:22px 36px 0;font:13px/20px ${FONT};color:#5b6780">Sent by <a href="${HOME}" style="color:#5b6780">${NAME}</a> for ${website.name}. <a href="${origin}/manage/w/${website.id}/settings" style="color:#5b6780">Change where answers go</a></td></tr>
</table></td></tr></table></body></html>`.text,
  };
}

// Newsletters and confirmations wear the website's look.

// Black or white, whichever is easier to read on a color.
export function textOn(color) {
  const [r, g, b] = color.match(/[0-9a-f]{2}/gi).map((part) => {
    const value = parseInt(part, 16) / 255;
    return value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b > 0.36 ? "#111111" : "#ffffff";
}

const SITE_DARK = html`<style>
  :root { color-scheme: light dark; supported-color-schemes: light dark; }
  @media (prefers-color-scheme: dark) {
    .page { background: #111317 !important; } .card { background: #1c1f26 !important; } .ink, .ink a { color: #f1f3f6 !important; }
    .soft, .soft a { color: #a8afbb !important; } .line { border-color: #363b46 !important; } .logo { background: #ffffff; border-radius: 6px; padding: 6px; }
  }
  @media (max-width: 480px) { .pad { padding-left: 22px !important; padding-right: 22px !important; } }
</style>`;

export const mailButton = (website, link, text) => html`<table role="presentation" cellpadding="0" cellspacing="0" border="0" style="margin:0 0 22px"><tr><td bgcolor="${website.accent}" style="background:${website.accent};border-radius:8px"><a href="${link}" style="display:inline-block;padding:13px 26px;font:600 16px/22px ${FONT};color:${textOn(website.accent)};text-decoration:none">${text}</a></td></tr></table>`;

export function siteLetter(website, { origin, subject, peek, body, footer, address = website.address }) {
  return html`<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><meta name="color-scheme" content="light dark"><meta name="supported-color-schemes" content="light dark"><title>${subject}</title>${SITE_DARK}</head>
<body class="page" style="margin:0;padding:0;background:#f1f2f5">${peek && peekLine(peek)}
<table role="presentation" class="page" width="100%" cellpadding="0" cellspacing="0" border="0" style="background:#f1f2f5"><tr><td align="center" style="padding:32px 12px">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="max-width:600px">
  <tr><td class="card pad" bgcolor="#ffffff" style="background:#ffffff;border-radius:14px;padding:34px 40px 18px">
    <div class="ink" style="margin:0 0 28px;font:600 18px/26px ${FONT};color:#16181d">${website.logo ? html`<img class="logo" src="${origin}/picture/${website.logo}" alt="${website.name}" height="44" style="display:block;height:44px;width:auto;border:0">` : website.name}</div>
    ${body}
  </td></tr>
  <tr><td class="soft pad" align="center" style="padding:24px 40px 0;font:13px/21px ${FONT};color:#626a78">${footer}${address && html`<br><span style="white-space:pre-line">${address}</span>`}</td></tr>
</table></td></tr></table></body></html>`.text;
}

export function confirmEmail(website, link, origin) {
  const subject = `Confirm your subscription to ${website.name}`;
  return {
    subject,
    text: `Someone, hopefully you, signed up for the ${website.name} newsletter with this address.\n\nTo confirm, open this link:\n${link}\n\nIf that wasn't you, do nothing. You won't hear from us again.\n\n${website.name}\n${website.address}`,
    html: siteLetter(website, {
      origin, subject, peek: "One click and you're on the list.",
      body: html`<h1 class="ink" style="margin:0 0 12px;font:600 26px/33px ${FONT};letter-spacing:-.3px;color:#16181d">One last step</h1>
    <p class="ink" style="margin:0 0 22px;font:17px/27px ${FONT};color:#16181d">Someone, hopefully you, signed up for the ${website.name} newsletter with this address.</p>
    ${mailButton(website, link, "Confirm my subscription")}
    <p class="soft" style="margin:0 0 22px;font:15px/23px ${FONT};color:#626a78">If that wasn't you, do nothing. You won't hear from us again.</p>`,
      footer: html`The link works for 7 days.`,
    }),
  };
}

// Newsletters

export const BLOCKS = { heading: "Heading", text: "Text", picture: "Picture", button: "Button", line: "Line" };

const text = (value, max) => String(value ?? "").replace(/\r\n/g, "\n").trim().slice(0, max);
const isLink = (value) => {
  try {
    return ["http:", "https:", "mailto:"].includes(new URL(value).protocol);
  } catch {
    return false;
  }
};

export function readNewsletter(given) {
  const blocks = (Array.isArray(given?.blocks) ? given.blocks : []).slice(0, 61).flatMap((block) => {
    if (block?.type === "heading") return [{ type: "heading", text: text(block.text, 200) }];
    if (block?.type === "text") return [{ type: "text", text: text(block.text, 10_000) }];
    if (block?.type === "picture") return [{ type: "picture", picture: /^[0-9a-f]{24}$/.test(block.picture ?? "") ? block.picture : "", alt: text(block.alt, 300), link: text(block.link, 1000) }];
    if (block?.type === "button") return [{ type: "button", text: text(block.text, 80), link: text(block.link, 1000) }];
    return block?.type === "line" ? [{ type: "line" }] : [];
  });
  return { subject: text(given?.subject, 200).replace(/\s+/g, " "), preview: text(given?.preview, 200).replace(/\s+/g, " "), blocks };
}

// Checked when it's saved, so a half-written one can still be kept.
export function draftProblem({ blocks }, maxBlocks) {
  if (blocks.length > maxBlocks) return `A newsletter can have up to ${maxBlocks} blocks.`;
  for (const block of blocks) {
    if (block.link && !isLink(block.link)) return `"${block.link}" isn't a full link. It has to start with https://.`;
  }
  return null;
}

// Checked before it goes out.
export function sendProblem({ subject, blocks }) {
  if (!subject) return "Write a subject first.";
  if (/\{\{/.test(subject)) return "Names only work in the text, not in the subject.";
  if (!blocks.some((block) => block.type !== "line" && (block.text || block.picture))) return "Write something first.";
  if (blocks.some((block) => block.type === "picture" && !block.picture)) return "One picture block has no picture yet. Choose one, or remove the block.";
  if (blocks.some((block) => block.type === "button" && !(block.text && block.link))) return "Every button needs a text and a link.";
  return null;
}

// {{name|there}} becomes the reader's first name, or "there" if it isn't known.
const NAME_TAG = /\{\{\s*name\s*(?:\|([^{}|]*))?\}\}/g;
// Resend fills in anything in three braces, so no others may reach it.
const noBraces = (value) => value.replace(/\{\{+/g, (braces) => braces.split("").join("\u200b"));
// `fill` gets what to use when the name isn't known, and returns what goes there.
const names = (value, fill) => {
  let out = "";
  let position = 0;
  for (const match of value.matchAll(NAME_TAG)) {
    const other = (match[1] ?? "").trim();
    out += noBraces(value.slice(position, match.index)) + fill(other);
    position = match.index + match[0].length;
  }
  return out + noBraces(value.slice(position));
};

const byResend = (other) => `{{{contact.first_name|${other}}}}`;

// Visitors type their own name, and it ends up in an email with your name on it.
// So it's one word made of letters, and never a link or a sentence.
export function firstName(name) {
  const first = name.trim().split(/[\s,]+/)[0];
  return /^[\p{L}\p{M}'’-]{1,30}$/u.test(first) ? first.replaceAll("'", "’") : "";
}

const LINK = /\[([^\]\n]+)\]\(([^)\s]+)\)/g;

// **bold**, *italic* and [text](link), from text that's already escaped.
function inline(escaped, color) {
  const links = [];
  const held = escaped.replace(LINK, (whole, label, address) => {
    const real = address.replaceAll("&amp;", "&");
    if (!isLink(real)) return whole;
    links.push(`<a href="${address}" style="color:${color};text-decoration:underline">${label}</a>`);
    return `\u0000${links.length - 1}\u0000`;
  });
  return held
    .replace(/\*\*(?=\S)([^*]+?)(?<=\S)\*\*/g, "<strong>$1</strong>")
    .replace(/(^|[^*\w])\*(?=\S)([^*\n]+?)(?<=\S)\*(?![*\w])/g, "$1<em>$2</em>")
    .replace(/\u0000(\d+)\u0000/g, (_, index) => links[index].replace(/\*\*([^*]+)\*\*/g, "<strong>$1</strong>"));
}

const paragraphs = (value) => value.split(/\n{2,}/).map((part) => part.trim()).filter(Boolean);
const isList = (part) => part.split("\n").every((line) => /^[-*] /.test(line));

function renderBlock(block, website, { origin, fill }) {
  const safe = (value) => names(html`${value}`.text, fill);
  // Links in the text keep the color of the text in dark mode, where the
  // website's own color might be hard to read.
  const rich = (value) => raw(inline(safe(value), "inherit")); // Escaped by safe().
  if (block.type === "heading") return block.text && html`<h2 class="ink" style="margin:0 0 14px;font:600 24px/31px ${FONT};letter-spacing:-.3px;color:#16181d">${rich(block.text)}</h2>`;
  if (block.type === "text") {
    return paragraphs(block.text).map((part) => (isList(part)
      ? html`<ul class="ink" style="margin:0 0 20px;padding:0 0 0 24px;font:17px/27px ${FONT};color:#16181d">${part.split("\n").map((line) => html`<li style="margin:0 0 6px">${rich(line.slice(2))}</li>`)}</ul>`
      : html`<p class="ink" style="margin:0 0 20px;font:17px/27px ${FONT};color:#16181d">${raw(rich(part).text.replaceAll("\n", "<br>"))}</p>`));
  }
  if (block.type === "picture") {
    if (!block.picture) return "";
    const image = html`<img src="${origin}/picture/${block.picture}" alt="${block.alt}" width="520" style="display:block;width:100%;max-width:520px;height:auto;border:0;border-radius:8px">`;
    return html`<div style="margin:0 0 24px">${block.link ? html`<a href="${block.link}">${image}</a>` : image}</div>`;
  }
  if (block.type === "button") return block.text && html`${mailButton(website, block.link || "#", raw(safe(block.text)))}`;
  return html`<hr class="line" style="margin:8px 0 28px;border:0;border-top:1px solid #dfe2e8">`;
}

const plain = (value) => value.replace(LINK, "$1 ($2)").replace(/\*\*([^*]+)\*\*/g, "$1").replace(/(^|[^*\w])\*([^*\n]+)\*(?![*\w])/g, "$1$2");

export const signedUp = (website) => `You get this because you signed up for the ${website.name} newsletter.`;

// `isLive` is what Resend gets. Otherwise it's a preview or a test, where
// there's nobody to unsubscribe.
export function renderNewsletter(website, newsletter, { origin, isLive = false }) {
  return renderLetter(website, newsletter, {
    origin, fill: isLive ? byResend : (other) => other,
    why: signedUp(website),
    links: [
      website.archive && !newsletter.hidden && ["Read it on the web", `${origin}/news/${website.id}${isLive ? `/${newsletter.id}` : ""}`],
      ["Unsubscribe", isLive ? "{{{RESEND_UNSUBSCRIBE_URL}}}" : `${origin}/unsubscribe/preview`],
    ],
  });
}

// The same on a page. There's no reader to greet by name or to unsubscribe, and
// the postal address stays out of search engines.
export const renderForWeb = (website, newsletter, { origin, sent, list, signUp }) =>
  renderLetter(website, newsletter, { origin, fill: (other) => other, why: `Sent ${sent}`, links: [signUp && ["Get the next one by email", signUp], ["More from us", list]], address: "" }).html;

// A few paragraphs to one person, written in the manager.
export const renderNote = (website, { subject, text }, { name, leave, ...options }) =>
  renderLetter(website, { subject, preview: "", blocks: [{ type: "text", text }] }, { ...options, links: [leave && ["Unsubscribe", leave]], fill: (other) => firstName(name) || other });

function renderLetter(website, { subject, preview, blocks }, { origin, fill, why, links, address = website.address }) {
  const shown = links.filter(Boolean);
  const lines = blocks.map((block) => {
    if (block.type === "line") return "---";
    if (block.type === "picture") return block.alt && `[${block.alt}]`;
    if (block.type === "button") return block.text && `${names(block.text, fill)}: ${block.link}`;
    return names(plain(block.text), fill);
  }).filter(Boolean);
  return {
    subject,
    text: [...lines, "---", why, ...shown.map(([label, link]) => `${label}: ${link}`), address].filter(Boolean).join("\n\n"),
    html: siteLetter(website, {
      origin, subject, peek: noBraces(preview),
      body: html`${blocks.map((block) => renderBlock(block, website, { origin, fill }))}`,
      address,
      footer: html`${why}${shown.length > 0 && html`<br>`}${shown.map(([label, link], i) => html`${i > 0 && " · "}<a href="${link}" style="color:#626a78;text-decoration:underline">${label}</a>`)}`,
    }),
  };
}
