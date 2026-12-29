import { textOn } from "./email.js";
import { html } from "./html.js";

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
.pl textarea{min-height:8.5em;resize:vertical}.pl select option{color:#111;background:#fff}.pl ::placeholder{color:inherit;opacity:.55}
.pl .choice{display:flex;gap:.65em;align-items:flex-start;padding:.28em 0;cursor:pointer}.pl .choice input{flex:none;width:1.15em;height:1.15em;margin:.2em 0 0;accent-color:var(--pl-accent)}
.pl .help{margin:.4em 0 0;font-size:.92em;opacity:.78}.pl .problem{margin:.4em 0 0;font-weight:600;color:var(--pl-problem)}.pl [aria-invalid=true]{border-color:var(--pl-problem)!important}
.pl[hidden],.pl [hidden],.pl-done[hidden]{display:none}.pl .empty{position:absolute;left:-9999px;width:1px;height:1px;overflow:hidden}
.pl button{justify-self:start;font:inherit;font-weight:600;padding:.72em 1.6em;border:0;border-radius:var(--pl-radius);background:var(--pl-accent);color:var(--pl-on);cursor:pointer}.pl button:hover{filter:brightness(1.08)}.pl button:disabled{opacity:.6;cursor:default}
.pl :focus-visible{outline:3px solid var(--pl-accent);outline-offset:2px}.pl-done{margin:0;white-space:pre-line;font:inherit;font-weight:600;font-size:1.1em}.pl-done:focus{outline:0}`;

const AUTOFILL = { name: "name", email: "email", tel: "tel", url: "url" };
const INPUT = { name: "text", text: "text", email: "email", tel: "tel", url: "text", number: "number", date: "date" };

const checked = (is) => is && html` checked`;

function drawField(field, values, problem) {
  const id = `pl-${field.id}`;
  const about = [field.help && `${id}-help`, `${id}-problem`].filter(Boolean).join(" ");
  const label = html`${field.label}${!field.required && html` <i>(optional)</i>`}`;
  const notes = html`${field.help && html`<p class="help" id="${id}-help">${field.help}</p>`}<p class="problem" id="${id}-problem" data-problem="${field.id}"${!problem && html` hidden`}>${problem}</p>`;
  const must = field.required && html` required`;
  const wrong = problem && html` aria-invalid="true"`;
  const size = field.half ? "half" : "";
  const has = (option) => values.includes(option);

  if (field.type === "check") {
    return html`<div class="${size}"><label class="choice"><input type="checkbox" name="${field.id}" value="Yes" aria-describedby="${about}"${must}${wrong}${checked(values.length > 0)}><span>${label}</span></label>${notes}</div>`;
  }
  if (field.type === "radio" || field.type === "checks") {
    const type = field.type === "radio" ? "radio" : "checkbox";
    return html`<fieldset class="${size}" aria-describedby="${about}"><legend class="label">${label}</legend>${field.options.map((option) => html`<label class="choice"><input type="${type}" name="${field.id}" value="${option}"${type === "radio" && must}${wrong}${checked(has(option))}><span>${option}</span></label>`)}${notes}</fieldset>`;
  }
  const shared = html` id="${id}" name="${field.id}" aria-describedby="${about}"${must}${wrong}`;
  return html`<div class="${size}"><label class="label" for="${id}">${label}</label>${
    field.type === "textarea" ? html`<textarea${shared} maxlength="5000" placeholder="${field.placeholder}">${values[0]}</textarea>`
    : field.type === "select" ? html`<select${shared}><option value="">Choose…</option>${field.options.map((option) => html`<option${has(option) && html` selected`}>${option}</option>`)}</select>`
    : html`<input type="${INPUT[field.type]}"${shared}${AUTOFILL[field.type] && html` autocomplete="${AUTOFILL[field.type]}"`}${field.type === "url" && html` inputmode="url"`}${field.type === "number" && html` step="any"`} maxlength="500" placeholder="${field.placeholder}" value="${values[0]}">`
  }${notes}</div>`;
}

// `turnstile` is where Cloudflare's check goes, if the website uses it.
export function drawForm(form, { action, values = {}, subscribe = false, problems = {}, problem = "", turnstile = "", opened = "" }) {
  return html`<form class="pl" method="post" action="${action}" accept-charset="utf-8">
  ${form.fields.map((field) => drawField(field, values[field.id] ?? [], problems[field.id]))}
  ${form.subscribe === "ask" && html`<div><label class="choice"><input type="checkbox" name="_subscribe" value="1"${checked(subscribe)}><span>${form.subscribeLabel}</span></label></div>`}
  <div class="empty" aria-hidden="true"><label>Leave this empty <input name="_leave_empty" tabindex="-1" autocomplete="off"></label></div>${opened && html`<input type="hidden" name="_opened" value="${opened}">`}
  ${turnstile}<p class="problem" role="alert" data-problem="_form"${!problem && html` hidden`}>${problem}</p>
  <button>${form.button}</button></form><p class="pl-done" role="status" tabindex="-1" hidden></p>`;
}

// A form for people who'd rather write the HTML themselves. Plain, without
// classes, and it works without any script.
export function plainHtml(form, website, origin) {
  const needs = (field) => (field.required ? " required" : "");
  const q = (value) => html`${value}`.text;
  const fields = form.fields.map((field) => {
    if (field.type === "check") return `  <label><input type="checkbox" name="${field.id}" value="Yes"${needs(field)}> ${q(field.label)}</label>`;
    if (field.type === "radio" || field.type === "checks") {
      const type = field.type === "radio" ? "radio" : "checkbox";
      return `  <fieldset>\n    <legend>${q(field.label)}</legend>\n${field.options.map((option) => `    <label><input type="${type}" name="${field.id}" value="${q(option)}"${type === "radio" ? needs(field) : ""}> ${q(option)}</label>`).join("\n")}\n  </fieldset>`;
    }
    if (field.type === "select") return `  <label>${q(field.label)}\n    <select name="${field.id}"${needs(field)}>\n      <option value="">Choose…</option>\n${field.options.map((option) => `      <option>${q(option)}</option>`).join("\n")}\n    </select>\n  </label>`;
    if (field.type === "textarea") return `  <label>${q(field.label)}\n    <textarea name="${field.id}"${needs(field)}></textarea>\n  </label>`;
    return `  <label>${q(field.label)}\n    <input type="${INPUT[field.type]}" name="${field.id}"${needs(field)}>\n  </label>`;
  });
  return [
    `<form method="post" action="${origin}/f/${form.id}">`,
    ...fields,
    ...(form.subscribe === "ask" ? [`  <label><input type="checkbox" name="_subscribe" value="1"> ${q(form.subscribeLabel)}</label>`] : []),
    '  <input name="_leave_empty" tabindex="-1" autocomplete="off" aria-hidden="true" style="position:absolute;left:-9999px">',
    ...(website.turnstileKey ? [`  <div class="cf-turnstile" data-sitekey="${q(website.turnstileKey)}"></div>`] : []),
    `  <button>${q(form.button)}</button>`,
    "</form>",
    ...(website.turnstileKey ? ['<script src="https://challenges.cloudflare.com/turnstile/v0/api.js" async defer></script>'] : []),
  ].join("\n");
}

export const scriptTag = (form, origin) => `<script src="${origin}/form.js" data-form="${form.id}" async></script>`;
