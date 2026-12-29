import { isTimezone } from "./time.js";

export const MAX_WEBSITES = 50;
export const MAX_FORMS = 50; // For each website.
export const MAX_FIELDS = 30;
export const MAX_BLOCKS = 60;
export const MAX_ANSWER = 5000;

export const isEmail = (value) => value.length <= 200 && /^[^\s@<>,;:"()[\]\\.]+(\.[^\s@<>,;:"()[\]\\.]+)*@([\p{L}\p{N}]([\p{L}\p{N}-]*[\p{L}\p{N}])?\.)+[\p{L}\p{N}-]{2,}$/u.test(value);

export const isHttpUrl = (value) => {
  try {
    return ["http:", "https:"].includes(new URL(value).protocol);
  } catch {
    return false;
  }
};

export const slugOf = (name, taken, fallback) => {
  const base = name.normalize("NFKD").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 40).replace(/-+$/, "") || fallback;
  let id = base;
  for (let n = 2; taken.includes(id); n++) id = `${base}-${n}`;
  return id;
};

// Websites

// How long answers stay in an area. 0 keeps them for good.
export const KEEP_DAYS = [30, 60, 90, 180, 365, 0];
export const SPAM_DAYS = 30;

export const WEBSITE = {
  domains: [], // Where its forms may be used, such as example.com or *.example.com.
  accent: "#2456c4",
  timezone: "UTC",
  logo: "", // The name of an uploaded picture.
  emailTo: "", // Where new answers are sent.
  emailFrom: "",
  webhook: "",
  turnstileKey: "",
  turnstileSecret: "",
  senderName: "", // Who newsletters come from.
  senderEmail: "",
  replyTo: "",
  address: "", // A postal address, which the law asks for in newsletters.
  welcome: { on: false, subject: "", text: "" }, // Sent once someone has confirmed.
  archive: false, // Whether past newsletters are on the web.
  keepDays: { inbox: 0, done: 0, archive: 0 },
};

// Takes what people paste, such as https://www.example.com/contact, down to the host.
export function readDomains(text) {
  const domains = text.split(/[\s,]+/).filter(Boolean).map((part) =>
    part.toLowerCase().replace(/^[a-z]+:\/\//, "").replace(/[/?#].*$/, "").replace(/:\d+$/, "").replace(/^www\./, ""));
  return [...new Set(domains)];
}

const isDomain = (domain) => domain === "localhost" || /^(\*\.)?([a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z][a-z0-9-]{0,61}[a-z0-9]$/.test(domain) || /^\d{1,3}(\.\d{1,3}){3}$/.test(domain);

// Whether a page at this origin may use the website's forms. "www." always goes
// along with its domain, and *.example.com covers everything below it.
export function allowsOrigin(domains, origin) {
  let host;
  try {
    const url = new URL(origin);
    if (!["http:", "https:"].includes(url.protocol)) return false;
    host = url.hostname.toLowerCase();
  } catch {
    return false;
  }
  return domains.some((domain) => (domain.startsWith("*.") ? host.endsWith(domain.slice(1)) : host === domain || host === `www.${domain}`));
}

// These return a message for the person fixing it, or null if all is well.
export function websiteProblem(name, site) {
  if (!name) return "Enter a name.";
  if (name.length > 60) return "Keep the name under 60 characters.";
  if (site.domains.length > 20) return "Enter up to 20 addresses.";
  const wrong = site.domains.find((domain) => !isDomain(domain));
  if (wrong) return `"${wrong}" isn't a web address. Enter something like example.com.`;
  if (!/^#[0-9a-f]{6}$/i.test(site.accent)) return "The color must look like #2456c4.";
  if (!isTimezone(site.timezone)) return `"${site.timezone}" is not a time zone.`;
  if (site.emailTo && !isEmail(site.emailTo)) return "Check the To address.";
  if (site.emailFrom && !isEmail(site.emailFrom)) return "Check the From address.";
  if (Boolean(site.emailTo) !== Boolean(site.emailFrom)) return "Email needs both a To and a From address.";
  if (site.webhook && !isHttpUrl(site.webhook)) return "The webhook must start with https:// or http://.";
  if (Boolean(site.turnstileKey) !== Boolean(site.turnstileSecret)) return "Turnstile needs both the site key and the secret key.";
  if (site.turnstileKey.length > 200 || site.turnstileSecret.length > 200) return "Check the Turnstile keys.";
  if (site.senderName.length > 60 || /[<>"\r\n]/.test(site.senderName)) return "Keep the sender's name under 60 characters, without quotes or brackets.";
  if (site.senderEmail && !isEmail(site.senderEmail)) return "Check the address newsletters come from.";
  if (site.replyTo && !isEmail(site.replyTo)) return "Check the address for replies.";
  if (site.welcome.on) {
    if (!site.welcome.subject || !site.welcome.text) return "Write a subject and a text for the welcome email, or switch it off.";
    if (/\{\{/.test(site.welcome.subject)) return "Names only work in the text of the welcome email, not in its subject.";
  }
  if (site.address.length > 300) return "Keep the postal address under 300 characters.";
  if (!Object.values(site.keepDays).every((days) => KEEP_DAYS.includes(days))) return "Choose how long to keep answers in each area.";
  return null;
}

// Forms

export const FIELD_TYPES = {
  name: "Name",
  email: "Email address",
  text: "Short text",
  textarea: "Long text",
  tel: "Phone number",
  url: "Web address",
  number: "Number",
  date: "Date",
  select: "Dropdown",
  radio: "Choose one",
  checks: "Choose several",
  check: "Checkbox",
};
export const hasOptions = (type) => ["select", "radio", "checks"].includes(type);
// What someone can answer to a field that others may depend on.
export const choicesOf = (field) => (field.type === "check" ? ["Yes"] : field.options ?? []);

export const SUBSCRIBE = ["off", "ask", "always"];

export const FORM = {
  fields: [],
  button: "Send",
  thanks: "Thanks. We got your message.",
  redirect: "", // A page to go to afterwards, instead of the message.
  subscribe: "off", // "ask" adds a checkbox, "always" makes it a sign-up form.
  subscribeLabel: "Send me the newsletter",
  keep: true, // Save answers in the inbox. Off for plain sign-up forms.
  emailTo: "", // Where its answers are sent, instead of the website's address.
  reply: { on: false, subject: "", text: "" }, // Sent back to whoever filled it in.
};

export const STARTERS = {
  contact: {
    label: "Contact form", about: "Name, email and a message", name: "Contact",
    form: { ...FORM, fields: [
      { id: "name", type: "name", label: "Name", required: true },
      { id: "email", type: "email", label: "Email", required: true },
      { id: "message", type: "textarea", label: "Message", required: true },
    ] },
  },
  signup: {
    label: "Newsletter sign-up", about: "Just an email address", name: "Newsletter",
    form: { ...FORM, button: "Subscribe", thanks: "Almost there. Check your email for a link to confirm.", subscribe: "always", keep: false, fields: [
      { id: "email", type: "email", label: "Email", required: true },
    ] },
  },
  blank: {
    label: "Something else", about: "Start with one field and add your own", name: "New form",
    form: { ...FORM, fields: [{ id: "answer", type: "text", label: "Your answer", required: false }] },
  },
};

const text = (value, max) => String(value ?? "").replace(/\r\n/g, "\n").trim().slice(0, max);
// Names that a plain HTML form uses for something else start with "_".
const FIELD_ID = /^[a-z0-9][a-z0-9-]{0,39}$/;

// Keeps only what a form is made of, so nothing else a browser sends is stored.
export function readForm(given) {
  const taken = [];
  const fields = (Array.isArray(given?.fields) ? given.fields : []).slice(0, MAX_FIELDS + 1).map((field) => {
    const type = Object.hasOwn(FIELD_TYPES, field?.type) ? field.type : "text";
    const label = text(field?.label, 200);
    // The id is the name of the answer in plain HTML forms, so it stays the same
    // when the label changes.
    const id = FIELD_ID.test(field?.id ?? "") && !taken.includes(field.id) ? field.id : slugOf(label, taken, "field");
    taken.push(id);
    return {
      id, type, label,
      required: field?.required === true,
      ...(text(field?.help, 300) && { help: text(field.help, 300) }),
      ...(text(field?.placeholder, 120) && !hasOptions(type) && type !== "check" && type !== "date" && { placeholder: text(field.placeholder, 120) }),
      ...(field?.half === true && { half: true }),
      ...(hasOptions(type) && { options: [...new Set((Array.isArray(field?.options) ? field.options : []).map((option) => text(option, 120)).filter(Boolean))].slice(0, 60) }),
      // Only shown after one of these answers to a field above it.
      ...(field?.when && { when: { field: text(field.when.field, 40), is: (Array.isArray(field.when.is) ? field.when.is : []).map((one) => text(one, 120)).filter(Boolean).slice(0, 60) } }),
    };
  });
  return {
    fields,
    button: text(given?.button, 60) || FORM.button,
    thanks: text(given?.thanks, 500) || FORM.thanks,
    redirect: text(given?.redirect, 500),
    subscribe: SUBSCRIBE.includes(given?.subscribe) ? given.subscribe : "off",
    subscribeLabel: text(given?.subscribeLabel, 200) || FORM.subscribeLabel,
    keep: given?.keep !== false,
    emailTo: text(given?.emailTo, 200),
    reply: { on: given?.reply?.on === true, subject: text(given?.reply?.subject, 200).replace(/\s+/g, " "), text: text(given?.reply?.text, 5000) },
  };
}

export function formProblem(name, form) {
  if (!name) return "Give the form a name.";
  if (name.length > 60) return "Keep the form's name under 60 characters.";
  if (form.fields.length === 0) return "Add at least one field.";
  if (form.fields.length > MAX_FIELDS) return `A form can have up to ${MAX_FIELDS} fields.`;
  for (const field of form.fields) {
    if (!field.label) return `Give every field a label. One ${FIELD_TYPES[field.type].toLowerCase()} field has none.`;
    if (hasOptions(field.type) && field.options.length === 0) return `Add the choices for "${field.label}".`;
    const problem = field.when && whenProblem(form.fields, field);
    if (problem) return problem;
  }
  if (form.redirect && !isHttpUrl(form.redirect)) return "The page to go to afterwards must start with https:// or http://.";
  const hasEmail = form.fields.some((field) => field.type === "email");
  if (form.subscribe !== "off" && !hasEmail) return "A form that signs people up needs an email field.";
  if (form.emailTo && !isEmail(form.emailTo)) return "Check the address this form's answers go to.";
  if (form.reply.on) {
    if (!hasEmail) return "An automatic reply needs an email field, or there's nobody to send it to.";
    if (!form.reply.subject || !form.reply.text) return "Write a subject and a text for the automatic reply, or switch it off.";
    if (/\{\{/.test(form.reply.subject)) return "Names only work in the text of the automatic reply, not in its subject.";
  }
  if (form.subscribe === "off" && !form.keep) return "Save the answers, or let the form sign people up. Otherwise it does nothing.";
  return null;
}

function whenProblem(fields, field) {
  const source = fields.find((one) => one.id === field.when.field);
  const choices = source ? choicesOf(source) : [];
  if (choices.length === 0) return `Choose the question that "${field.label}" depends on.`;
  if (fields.indexOf(source) >= fields.indexOf(field)) return `"${field.label}" depends on "${source.label}", so it has to come after it.`;
  if (field.when.is.length === 0) return `Choose the answers that make "${field.label}" show.`;
  const gone = field.when.is.find((one) => !choices.includes(one));
  return gone ? `"${field.label}" waits for the answer "${gone}", but "${source.label}" doesn't have that any more.` : null;
}

// The fields someone got to see. One can only depend on a field above it, so
// going through them once is enough.
function shownFields(form, get) {
  const answers = new Map();
  return form.fields.filter((field) => {
    const isShown = !field.when || (answers.get(field.when.field) ?? []).some((one) => field.when.is.includes(one));
    if (isShown) answers.set(field.id, field.type === "check" && get(field.id).some(Boolean) ? ["Yes"] : get(field.id).map((one) => String(one).trim()));
    return isShown;
  });
}

// What someone sent, checked against the form. `get(id)` returns a list of
// strings. Gives back the answers to keep, and a message for each wrong field.
export function readAnswers(form, get) {
  const answers = [];
  const problems = {};
  for (const field of shownFields(form, get)) {
    const values = get(field.id).map((value) => String(value).replace(/\r\n/g, "\n").trim()).filter(Boolean);
    let value = field.type === "checks" ? [...new Set(values)] : values[0] ?? "";
    if (field.type === "check") value = value ? "Yes" : "";
    const isEmpty = value.length === 0;
    if (isEmpty) {
      if (field.required) problems[field.id] = field.type === "check" ? "Tick this to go on." : hasOptions(field.type) ? "Choose an answer." : "Fill this in.";
      continue;
    }
    const problem =
      typeof value === "string" && value.length > MAX_ANSWER ? `Keep this under ${MAX_ANSWER.toLocaleString("en-US")} characters.`
      : field.type === "email" && !isEmail(value) ? "Check this email address."
      : field.type === "url" && !isHttpUrl(/^[a-z]+:/i.test(value) ? value : `https://${value}`) ? "Check this web address."
      : field.type === "number" && !Number.isFinite(Number(value)) ? "Enter a number."
      : field.type === "date" && !/^\d{4}-\d\d-\d\d$/.test(value) ? "Choose a date."
      : hasOptions(field.type) && ![value].flat().every((one) => field.options.includes(one)) ? "Choose one of the answers."
      : null;
    if (problem) problems[field.id] = problem;
    answers.push({ id: field.id, label: field.label, type: field.type, value });
  }
  return { answers, problems };
}

export const answerText = ({ value }) => (Array.isArray(value) ? value.join(", ") : value);
