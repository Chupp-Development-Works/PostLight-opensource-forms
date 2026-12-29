// Goes on other websites, and puts a form where the script tag is:
// <script src="https://forms.example.com/form.js" data-form="abc123" async></script>
// With data-into="#place" it goes into that element instead.
(() => {
  const script = document.currentScript;
  const id = script?.dataset.form;
  if (!id) {
    console.warn("Postlight: add data-form with the form's id.");
    return;
  }
  const base = new URL(script.src).origin;
  const address = `${base}/f/${encodeURIComponent(id)}`;
  const TURNSTILE = "https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit";
  const BROKEN = "This couldn't be sent. Check your connection and try again.";

  function place(host) {
    const into = script.dataset.into;
    if (!into) return script.after(host);
    const put = () => {
      const target = document.querySelector(into);
      if (target) target.replaceChildren(host);
      else console.warn(`Postlight: there is no ${into} on this page.`);
    };
    if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", put);
    else put();
  }

  // One script for all forms on the page.
  const loadTurnstile = () => (window.postlightTurnstile ??= new Promise((resolve, reject) => {
    if (window.turnstile) return resolve(window.turnstile);
    const tag = document.createElement("script");
    tag.src = TURNSTILE;
    tag.onload = () => window.turnstile.ready(() => resolve(window.turnstile));
    tag.onerror = reject;
    document.head.append(tag);
  }));

  async function start() {
    const response = await fetch(`${address}.json`);
    if (!response.ok) return console.warn(`Postlight: the form ${id} can't be shown. It may be closed or removed.`);
    const data = await response.json();

    const host = document.createElement("postlight-form");
    // A shadow root keeps the website's styles and ours apart. The font and the
    // text color still come through.
    const root = host.attachShadow({ mode: "open" });
    root.innerHTML = `<style>${data.css}</style>${data.html}`;
    dressSelects(root); // From dropdown.client.js, which is sent along.
    const form = root.querySelector("form");
    const done = root.querySelector(".pl-done");
    const button = form.querySelector("button");
    const openedAt = Date.now();

    let check = null;
    let token = "";
    if (data.turnstile) {
      // Turnstile can't draw inside a shadow root, so its box stays outside and
      // shows through a slot.
      const box = document.createElement("div");
      box.slot = "turnstile";
      host.append(box);
      loadTurnstile().then((turnstile) => {
        const widget = turnstile.render(box, {
          sitekey: data.turnstile,
          callback: (value) => { token = value; },
          "expired-callback": () => { token = ""; },
        });
        check = () => { token = ""; turnstile.reset(widget); };
      }, () => console.warn("Postlight: Turnstile couldn't be loaded."));
    }

    const show = (problems) => {
      for (const note of root.querySelectorAll("[data-problem]")) {
        const text = problems[note.dataset.problem] ?? "";
        note.textContent = text;
        note.hidden = !text;
        for (const input of form.elements) if (input.name === note.dataset.problem) input.setAttribute("aria-invalid", String(Boolean(text)));
      }
      const first = Object.keys(problems).find((name) => name !== "_form");
      if (first) [...form.elements].find((input) => input.name === first)?.focus();
    };

    form.addEventListener("submit", async (event) => {
      event.preventDefault();
      button.disabled = true;
      show({});
      const body = new URLSearchParams(new FormData(form));
      body.set("_time", String(Date.now() - openedAt));
      body.set("_page", location.origin + location.pathname);
      if (token) body.set("cf-turnstile-response", token);
      let answer;
      try {
        const reply = await fetch(address, { method: "POST", body, headers: { Accept: "application/json" } });
        answer = await reply.json();
      } catch {
        answer = { problems: { _form: BROKEN } };
      }
      button.disabled = false;
      if (answer.redirect) return location.assign(answer.redirect);
      if (answer.ok) {
        done.textContent = answer.thanks;
        form.hidden = true;
        host.querySelector("[slot=turnstile]")?.remove();
        done.hidden = false;
        done.focus();
        // For anything on the page that wants to know, such as analytics.
        host.dispatchEvent(new CustomEvent("postlight:sent", { bubbles: true, composed: true, detail: { form: id } }));
        return;
      }
      show(answer.problems ?? { _form: BROKEN });
      check?.(); // Each check only counts once.
    });
    place(host);
  }
  start().catch(() => console.warn("Postlight: the form couldn't be loaded."));
})();
