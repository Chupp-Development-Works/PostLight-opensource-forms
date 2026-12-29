import { choicesOf } from "./config.js";
import { textOn } from "./email.js";
import { html } from "./html.js";

// The open list of a dropdown. It only knows the color of the text around it, so
// it's white for dark text and dark gray for light text.
const LIST = "padding:6px;max-height:min(340px,60vh);border:1px solid var(--pl-line);border-radius:calc(var(--pl-radius) + 4px);color:inherit;background:oklch(from currentColor calc(.27 + .73*clamp(0,(.6 - l)*1000,1)) 0 0);box-shadow:0 12px 36px #0004;scrollbar-width:thin";
const ITEM = "display:flex;align-items:center;justify-content:space-between;gap:1em;padding:.55em .8em;border-radius:var(--pl-radius);font-weight:400;white-space:nowrap;cursor:pointer";
const AT = "background:color-mix(in srgb,currentColor 10%,transparent);outline:0";

// The one place that draws a form. The page at /f/, the script on other websites
// and the view in the manager all use it.
//
// It takes its font and text color from the page around it, so it fits light and
// dark websites alike. Websites can change the rest with the variables.
export const formCss = (website, root) => `
${root}{--pl-accent:var(--postlight-accent,${website.accent});--pl-on:var(--postlight-button-text,${textOn(website.accent)});--pl-radius:var(--postlight-radius,8px);--pl-line:var(--postlight-line,color-mix(in srgb,currentColor 42%,transparent));--pl-field:var(--postlight-field,color-mix(in srgb,currentColor 4%,transparent));--pl-problem:var(--postlight-problem,light-dark(#b3261e,#ff9d94))}
.pl *{box-sizing:border-box}.pl{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:20px 18px;margin:0;font:inherit;color:inherit;text-align:start}
.pl>*{grid-column:1/-1;min-width:0}.pl>.half{grid-column:span 1}@media(max-width:480px){.pl>.half{grid-column:1/-1}}
.pl fieldset{border:0;padding:0;margin:0}.pl legend{padding:0}.pl .label{display:block;font-weight:600;margin:0 0 6px}.pl .label i{font-style:normal;font-weight:400;opacity:.75}
.pl input:not([type=checkbox],[type=radio]),.pl select,.pl textarea{display:block;width:100%;margin:0;font:inherit;font-size:max(1em,16px);color:inherit;background:var(--pl-field);border:1px solid var(--pl-line);border-radius:var(--pl-radius);padding:.62em .8em;min-height:2.9em}
.pl textarea{min-height:8.5em;resize:vertical}.pl select{appearance:none;cursor:pointer;text-overflow:ellipsis;padding-right:2.6em;background:linear-gradient(45deg,#0000 50%,currentColor 50%) calc(100% - 1.32em) 54%/.36em .36em no-repeat,linear-gradient(135deg,currentColor 50%,#0000 50%) calc(100% - .98em) 54%/.36em .36em no-repeat,var(--pl-field)}.pl option{color:#111;background:#fff}
@supports(appearance:base-select){.pl select,.pl select::picker(select){appearance:base-select}.pl select{display:flex;align-items:center;gap:.8em;padding-right:1.1em;background:var(--pl-field);white-space:nowrap;overflow:hidden}.pl select::picker-icon{content:"";flex:none;box-sizing:border-box;width:.56em;height:.56em;margin-top:-.28em;border:solid;border-width:0 .13em .13em 0;rotate:45deg;opacity:.75}.pl select:open::picker-icon{rotate:225deg;margin-top:.2em}
.pl select::picker(select){margin-block:6px;${LIST}}.pl option{${ITEM};color:inherit;background:none}.pl option:is(:hover,:focus-visible){${AT}}.pl option:checked{font-weight:600}.pl option::checkmark{order:1;margin-left:auto}}
.pl .select-list{position:fixed;inset:auto;margin:0;overflow:auto;${LIST}}.pl .select-list>div{${ITEM}}.pl .select-list>div:hover{${AT}}.pl .select-list>.on{font-weight:600}.pl .select-list>.on::after{content:"\\2713"}.pl ::placeholder{color:inherit;opacity:.55}
.pl .choice{display:flex;gap:.65em;align-items:flex-start;padding:.28em 0;cursor:pointer}.pl .choice input{flex:none;width:1.2em;height:1.2em;margin:.17em 0 0;accent-color:var(--pl-accent)}
@media(forced-colors:none){.pl .choice input{appearance:none;display:inline-grid;place-content:center;border:1.5px solid var(--pl-line);border-radius:min(var(--pl-radius),.3em);background:var(--pl-field);cursor:pointer}.pl .choice [type=radio]{border-radius:50%}.pl .choice input:checked{border-color:var(--pl-accent);background:var(--pl-accent)}.pl .choice input::before{content:"";width:.72em;height:.72em;background:var(--pl-on);opacity:0;clip-path:polygon(12% 46%,0 60%,40% 96%,100% 20%,86% 8%,39% 70%)}.pl .choice [type=radio]::before{width:.5em;height:.5em;border-radius:50%;clip-path:none}.pl .choice input:checked::before{opacity:1}}
.pl .help{margin:.4em 0 0;font-size:.92em;opacity:.78}.pl .problem{margin:.4em 0 0;font-weight:600;color:var(--pl-problem)}.pl [aria-invalid=true]{border-color:var(--pl-problem)!important}
.pl[hidden],.pl [hidden],.pl-done[hidden]{display:none}
.pl button{justify-self:start;font:inherit;font-weight:600;padding:.72em 1.6em;border:0;border-radius:var(--pl-radius);background:var(--pl-accent);color:var(--pl-on);cursor:pointer}.pl button:hover{filter:brightness(1.08)}.pl button:disabled{opacity:.6;cursor:default}
.pl :focus-visible{outline:3px solid var(--pl-accent);outline-offset:2px}.pl-done{margin:0;white-space:pre-line;font:inherit;font-weight:600;font-size:1.1em}.pl-done:focus{outline:0}`;

// The part of a selector that's true while a field should show, or "" if it always
// does. A field that waits for one that's hidden itself stays hidden too.
function whenShown(form, field) {
  const source = field.when && form.fields.slice(0, form.fields.indexOf(field)).find((one) => one.id === field.when.field);
  const picks = source ? choicesOf(source).flatMap((choice, i) => (field.when.is.includes(choice) ? [`[data-pick="${source.id}-${i}"]:checked`] : [])) : [];
  return picks.length ? `${whenShown(form, source)}:has(${picks.join(",")})` : "";
}

// Shows and hides fields with CSS alone, so it works without a script too. A
// browser that doesn't know :has() shows them all, and the server then leaves
// out what shouldn't have been asked.
export function whenCss(form, root) {
  const rules = form.fields.flatMap((field) => {
    const shown = whenShown(form, field);
    return shown ? [`${root}:not(${shown}) [data-if="${field.id}"]{display:none}`] : [];
  });
  return rules.length ? `@supports selector(:has(*)){${rules.join("")}}` : "";
}

// Marks the choices that other fields wait for.
const picker = (form, field) => (form.fields.some((one) => one.when?.field === field.id) ? (i) => html` data-pick="${field.id}-${i}"` : () => "");

// A honeypot: people don't see this field, and bots can't resist it. The name
// looks real, but browsers and password managers have nothing to fill in for it,
// and with an underscore no field of a form can have the same.
const TRAP = "mail_subject";
export const isTrapped = (sent) => [TRAP, "_leave_empty"].some((name) => String(sent.get(name) ?? "").trim() !== ""); // The second is what version 0.1 used.
const AWAY = "position:absolute;left:-9999px;width:1px;height:1px;overflow:hidden";
export const trap = html`<div aria-hidden="true" style="${AWAY}"><label>Leave this empty <input name="${TRAP}" tabindex="-1" autocomplete="off"></label></div>`;

const AUTOFILL = { name: "name", email: "email", tel: "tel", url: "url" };
const INPUT = { name: "text", text: "text", email: "email", tel: "tel", url: "text", number: "number", date: "date" };

const checked = (is) => is && html` checked`;

function drawField(field, values, problem, pick) {
  const id = `pl-${field.id}`;
  const about = [field.help && `${id}-help`, `${id}-problem`].filter(Boolean).join(" ");
  const label = html`${field.label}${!field.required && html` <i>(optional)</i>`}`;
  const notes = html`${field.help && html`<p class="help" id="${id}-help">${field.help}</p>`}<p class="problem" id="${id}-problem" data-problem="${field.id}"${!problem && html` hidden`}>${problem}</p>`;
  // The browser would refuse to send a form with an empty field that's hidden, so
  // the server checks those.
  const must = field.required && (field.when ? html` aria-required="true"` : html` required`);
  const only = field.when && html` data-if="${field.id}"`;
  const wrong = problem && html` aria-invalid="true"`;
  const size = field.half ? "half" : "";
  const has = (option) => values.includes(option);

  if (field.type === "check") {
    return html`<div class="${size}"${only}><label class="choice"><input type="checkbox" name="${field.id}" value="Yes"${pick(0)} aria-describedby="${about}"${must}${wrong}${checked(values.length > 0)}><span>${label}</span></label>${notes}</div>`;
  }
  if (field.type === "radio" || field.type === "checks") {
    const type = field.type === "radio" ? "radio" : "checkbox";
    return html`<fieldset class="${size}"${only} aria-describedby="${about}"><legend class="label">${label}</legend>${field.options.map((option, i) => html`<label class="choice"><input type="${type}" name="${field.id}" value="${option}"${pick(i)}${type === "radio" && !field.when && must}${wrong}${checked(has(option))}><span>${option}</span></label>`)}${notes}</fieldset>`;
  }
  const shared = html` id="${id}" name="${field.id}" aria-describedby="${about}"${must}${wrong}`;
  return html`<div class="${size}"${only}><label class="label" for="${id}">${label}</label>${
    field.type === "textarea" ? html`<textarea${shared} maxlength="5000" placeholder="${field.placeholder}">${values[0]}</textarea>`
    : field.type === "select" ? html`<select${shared}><option value="">Choose…</option>${field.options.map((option, i) => html`<option${pick(i)}${has(option) && html` selected`}>${option}</option>`)}</select>`
    : html`<input type="${INPUT[field.type]}"${shared}${AUTOFILL[field.type] && html` autocomplete="${AUTOFILL[field.type]}"`}${field.type === "url" && html` inputmode="url"`}${field.type === "number" && html` step="any"`} maxlength="500" placeholder="${field.placeholder}" value="${values[0]}">`
  }${notes}</div>`;
}

// `turnstile` is where Cloudflare's check goes, if the website uses it.
export function drawForm(form, { action, values = {}, subscribe = false, problems = {}, problem = "", turnstile = "", opened = "" }) {
  return html`<form class="pl" method="post" action="${action}" accept-charset="utf-8">
  ${form.fields.map((field) => drawField(field, values[field.id] ?? [], problems[field.id], picker(form, field)))}
  ${form.subscribe === "ask" && html`<div><label class="choice"><input type="checkbox" name="_subscribe" value="1"${checked(subscribe)}><span>${form.subscribeLabel}</span></label></div>`}
  ${trap}${opened && html`<input type="hidden" name="_opened" value="${opened}">`}
  ${turnstile}<p class="problem" role="alert" data-problem="_form"${!problem && html` hidden`}>${problem}</p>
  <button>${form.button}</button></form><p class="pl-done" role="status" tabindex="-1" hidden></p>`;
}

// A form for people who'd rather write the HTML themselves. Plain, without
// classes, and it works without any script.
export function plainHtml(form, website, origin) {
  const needs = (field) => (field.required && !field.when ? " required" : "");
  const only = (field) => (field.when ? ` data-if="${field.id}"` : "");
  const q = (value) => html`${value}`.text;
  const css = whenCss(form, `form[action$="/f/${form.id}"]`);
  const fields = form.fields.map((field) => {
    const pick = (i) => html`${picker(form, field)(i)}`.text;
    if (field.type === "check") return `  <label${only(field)}><input type="checkbox" name="${field.id}" value="Yes"${pick(0)}${needs(field)}> ${q(field.label)}</label>`;
    if (field.type === "radio" || field.type === "checks") {
      const type = field.type === "radio" ? "radio" : "checkbox";
      return `  <fieldset${only(field)}>\n    <legend>${q(field.label)}</legend>\n${field.options.map((option, i) => `    <label><input type="${type}" name="${field.id}" value="${q(option)}"${pick(i)}${type === "radio" ? needs(field) : ""}> ${q(option)}</label>`).join("\n")}\n  </fieldset>`;
    }
    if (field.type === "select") return `  <label${only(field)}>${q(field.label)}\n    <select name="${field.id}"${needs(field)}>\n      <option value="">Choose…</option>\n${field.options.map((option, i) => `      <option${pick(i)}>${q(option)}</option>`).join("\n")}\n    </select>\n  </label>`;
    if (field.type === "textarea") return `  <label${only(field)}>${q(field.label)}\n    <textarea name="${field.id}"${needs(field)}></textarea>\n  </label>`;
    return `  <label${only(field)}>${q(field.label)}\n    <input type="${INPUT[field.type]}" name="${field.id}"${needs(field)}>\n  </label>`;
  });
  return [
    `<form method="post" action="${origin}/f/${form.id}">`,
    ...(css ? [`  <style>${css}</style>`] : []),
    ...fields,
    ...(form.subscribe === "ask" ? [`  <label><input type="checkbox" name="_subscribe" value="1"> ${q(form.subscribeLabel)}</label>`] : []),
    `  <input name="${TRAP}" tabindex="-1" autocomplete="off" aria-hidden="true" style="position:absolute;left:-9999px">`,
    ...(website.turnstileKey ? [`  <div class="cf-turnstile" data-sitekey="${q(website.turnstileKey)}"></div>`] : []),
    `  <button>${q(form.button)}</button>`,
    "</form>",
    ...(website.turnstileKey ? ['<script src="https://challenges.cloudflare.com/turnstile/v0/api.js" async defer></script>'] : []),
  ].join("\n");
}

export const scriptTag = (form, origin) => `<script src="${origin}/form.js" data-form="${form.id}" async></script>`;
