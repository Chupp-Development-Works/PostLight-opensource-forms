// Runs in the browser at /manage. The editors need it. Everything else still
// works without it, only less comfortably.
const $ = (id) => document.getElementById(id);
const readState = (id) => $(id) && JSON.parse($(id).textContent);
const svg = (d) => `<svg viewBox="0 0 16 16" aria-hidden="true"><path d="${d}"/></svg>`;

// Builds an element: make("p", { class: "soft" }, "Text", otherElement)
function make(tag, attributes = {}, ...children) {
  const element = document.createElement(tag);
  for (const [name, value] of Object.entries(attributes)) {
    if (name.startsWith("on")) element.addEventListener(name.slice(2), value);
    else if (name in element && typeof value !== "string") element[name] = value;
    else element.setAttribute(name, value);
  }
  element.append(...children.filter((child) => child !== null && child !== false));
  return element;
}

dressSelects(document); // From dropdown.client.js, which is sent along.

// Menus

const menus = [...document.querySelectorAll(".pop")];
document.addEventListener("click", (event) => {
  for (const menu of menus) if (!menu.contains(event.target)) menu.open = false;
});
document.addEventListener("keydown", (event) => {
  if (event.key !== "Escape") return;
  for (const menu of menus) {
    if (menu.open && menu.contains(document.activeElement)) menu.querySelector("summary").focus();
    menu.open = false;
  }
});

// Messages

function fade(toast) {
  setTimeout(() => {
    toast.classList.add("gone");
    setTimeout(() => toast.remove(), 400);
  }, 5000);
}
function say(message, isBad = false) {
  document.querySelector(".toast")?.remove();
  // Inside an open window, or it would be hidden behind it.
  const toast = make("p", { class: `toast${isBad ? " bad" : ""}`, role: "status" }, message);
  (document.querySelector("dialog[open]") ?? document.body).append(toast);
  fade(toast);
}
const firstToast = document.querySelector(".toast");
if (firstToast) {
  // Reloading the page shouldn't announce the same thing again.
  const address = new URL(location.href);
  address.searchParams.delete("message");
  history.replaceState(null, "", address);
  fade(firstToast);
}

// Windows, for the account menu and the settings. Their content comes from the
// server, and so does the answer to every form in them.

let openWindow = null;
let opener = null; // What was clicked to open it, and gets the focus back.
let isWindowDirty = false;
const mayClose = () => !isWindowDirty || confirm("Close without saving your changes?");

async function loadWindow(name, body, address = name.startsWith("/") ? name : `/manage/window/${name}`) {
  let response;
  try {
    response = await fetch(address, { method: body ? "POST" : "GET", body, headers: { "X-Window": "1" }, cache: "no-store" });
  } catch {
    return say("Couldn't reach the server. Check your connection.", true);
  }
  if (response.headers.get("Content-Type")?.includes("json")) {
    const { problem, done, to } = await response.json();
    if (to) return location.assign(to);
    if (done) {
      openWindow?.close();
      await update(true).catch(() => {}); // The next check in a few seconds gets it too.
      document.querySelector(`main [data-window="${CSS.escape(name)}"]`)?.focus();
    }
    return say(problem ?? done, Boolean(problem));
  }
  const text = await response.text();
  if (!openWindow) {
    openWindow = make("dialog", { class: "window" });
    // A click on the backdrop lands on the dialog itself.
    openWindow.addEventListener("mousedown", (event) => {
      const box = openWindow.getBoundingClientRect();
      const isInside = event.clientX >= box.left && event.clientX <= box.right && event.clientY >= box.top && event.clientY <= box.bottom;
      if (event.target === openWindow && !isInside && mayClose()) openWindow.close();
    });
    openWindow.addEventListener("cancel", (event) => { if (event.target === openWindow && !mayClose()) event.preventDefault(); });
    openWindow.addEventListener("input", () => { isWindowDirty = true; });
    openWindow.addEventListener("close", () => {
      openWindow.remove();
      openWindow = null;
      isWindowDirty = false;
      (opener?.closest(".side") ? document.querySelector(".side-end .pop summary") : opener)?.focus();
    });
    document.body.append(openWindow);
    openWindow.showModal();
  }
  openWindow.dataset.name = name;
  openWindow.innerHTML = text; // Built and escaped by the server.
  isWindowDirty = Boolean(body); // Sent back with a problem, so it still isn't saved.
  dressDrops(openWindow);
  buildPickers();
  openWindow.querySelector(".note.bad")?.scrollIntoView({ block: "nearest" });
}
document.addEventListener("click", (event) => {
  const button = event.target.closest("[data-window]");
  if (button && !event.ctrlKey && !event.metaKey) {
    event.preventDefault();
    for (const menu of menus) menu.open = false;
    if (!openWindow) opener = button;
    loadWindow(button.dataset.window);
  }
  if (event.target.closest("[data-close]") && mayClose()) openWindow?.close();
  const fill = event.target.closest("[data-fill]");
  if (fill) {
    $(fill.dataset.fill).value = fill.dataset.value;
    fill.closest(".way").querySelector(".switch input").checked = true;
    fill.closest(".note").hidden = true;
  }
});
document.addEventListener("submit", (event) => {
  if (event.defaultPrevented || !openWindow?.contains(event.target)) return;
  event.preventDefault();
  loadWindow(openWindow.dataset.name, new FormData(event.target, event.submitter), event.target.action);
});
document.addEventListener("change", (event) => {
  if (event.target.matches("[data-submit], .window[data-name=updates] .switch input")) event.target.form.requestSubmit();
});

// Asks before anything that can't be taken back.
document.addEventListener("submit", (event) => {
  const question = event.submitter?.dataset.sure;
  if (question && !confirm(question)) event.preventDefault();
}, true);

// Copies the code beside the button.
document.addEventListener("click", async (event) => {
  const copy = event.target.closest("[data-copy]");
  if (!copy) return;
  const code = copy.parentElement.querySelector("code");
  try {
    await navigator.clipboard.writeText(code.textContent);
    copy.textContent = "Copied";
  } catch {
    getSelection().selectAllChildren(code);
    copy.textContent = "Press Ctrl+C";
  }
  setTimeout(() => { copy.textContent = "Copy"; }, 2000);
});

// A newer version on GitHub.
fetch("/manage/update.json").then((response) => response.json()).then(({ latest }) => {
  if (!latest) return;
  $("update").textContent = `Update to ${latest}`;
  $("update").hidden = $("update-dot").hidden = false;
}).catch(() => {}); // Not worth a message. The next page tries again.

// A calendar for every date field. Without scripts, the browser's own is used.

const two = (n) => String(n).padStart(2, "0");
const utc = (text) => new Date(`${text}T00:00Z`);
const iso = (date) => date.toISOString().slice(0, 10);
const words = (date, options) => date.toLocaleDateString("en-US", { ...options, timeZone: "UTC" });
let openPicker = null;

function buildPicker(input) {
  const label = document.querySelector(`label[for="${input.id}"]`);
  const box = make("div", { class: "picker" });
  input.before(box);
  box.append(input);
  const button = make("button", { type: "button", id: `${input.id}-button`, "aria-haspopup": "dialog", "aria-expanded": "false" });
  box.append(button);
  label?.setAttribute("for", button.id);
  input.type = "hidden";

  const parts = () => {
    const [day = "", time = ""] = input.value.split("T");
    return { day, time };
  };
  const show = () => {
    const { day, time } = parts();
    button.innerHTML = `<span></span>${svg("M2.500 4h11v9.500h-11zM2.500 7h11M5.500 2v3M10.500 2v3")}`;
    button.firstChild.textContent = day ? `${words(utc(day), { weekday: "short", month: "short", day: "numeric", year: "numeric" })}, ${time}` : "Choose a date";
  };
  const set = (day, time) => {
    input.value = `${day}T${time || "09:00"}`;
    show();
  };

  let panel = null;
  let month = null;
  const close = (refocus) => {
    panel?.remove();
    panel = openPicker = null;
    button.setAttribute("aria-expanded", "false");
    if (refocus) button.focus();
  };
  const draw = (focusDay) => {
    const { day, time } = parts();
    const first = new Date(month);
    const start = new Date(first);
    start.setUTCDate(1 - first.getUTCDay());
    const now = new Date();
    const today = `${now.getFullYear()}-${two(now.getMonth() + 1)}-${two(now.getDate())}`;
    let cells = ["Su", "Mo", "Tu", "We", "Th", "Fr", "Sa"].map((d) => `<span>${d}</span>`).join("");
    for (let i = 0; i < 42; i++) {
      const date = new Date(start);
      date.setUTCDate(start.getUTCDate() + i);
      const text = iso(date);
      const classes = [date.getUTCMonth() !== first.getUTCMonth() && "other", text === today && "today"].filter(Boolean).join(" ");
      cells += `<button type="button" data-date="${text}" class="${classes}" aria-pressed="${text === day}" aria-label="${words(date, { weekday: "long", month: "long", day: "numeric", year: "numeric" })}" tabindex="${text === (focusDay || day || today) ? 0 : -1}">${date.getUTCDate()}</button>`;
    }
    const [hour, minute] = (time || "09:00").split(":");
    const choices = (count, step, chosen) =>
      [...new Set([...Array.from({ length: count / step }, (_, i) => two(i * step)), chosen])].sort().map((v) => `<option${v === chosen ? " selected" : ""}>${v}</option>`).join("");
    panel.innerHTML = `<div class="cal-head"><button type="button" data-move="-1" aria-label="Previous month">${svg("M10 3 5 8l5 5")}</button><span role="status">${words(first, { month: "long", year: "numeric" })}</span><button type="button" data-move="1" aria-label="Next month">${svg("M6 3l5 5-5 5")}</button></div><div class="cal-grid">${cells}</div><div class="cal-time"><span>Time</span><select aria-label="Hour">${choices(24, 1, hour)}</select><b>:</b><select aria-label="Minute">${choices(60, 5, minute)}</select><button type="button" class="primary" data-done>Done</button></div>`;
    if (focusDay) panel.querySelector(`[data-date="${focusDay}"]`)?.focus();
  };
  const open = () => {
    openPicker?.();
    month = utc(`${(parts().day || iso(new Date())).slice(0, 7)}-01`);
    panel = make("div", { class: "cal", role: "dialog", "aria-label": label?.textContent ?? "Choose a date" });
    box.append(panel);
    draw();
    const space = button.getBoundingClientRect();
    panel.classList.toggle("above", space.bottom + panel.offsetHeight + 12 > innerHeight && space.top > panel.offsetHeight + 12);
    button.setAttribute("aria-expanded", "true");
    openPicker = close;
    panel.querySelector('[tabindex="0"]')?.focus();
  };
  button.addEventListener("click", () => (panel ? close() : open()));
  box.addEventListener("click", (event) => {
    const target = event.target.closest("[data-date], [data-move], [data-done]");
    if (!panel || !target) return;
    if (target.dataset.move) {
      month.setUTCMonth(month.getUTCMonth() + Number(target.dataset.move));
      draw();
      panel.querySelector(`[data-move="${target.dataset.move}"]`).focus();
    } else if (target.dataset.date) {
      set(target.dataset.date, parts().time);
      draw(target.dataset.date);
    } else close(true);
  });
  box.addEventListener("change", (event) => {
    if (!panel || event.target.tagName !== "SELECT") return;
    const [hour, minute] = [...panel.querySelectorAll("select")].map((s) => s.value);
    set(parts().day || iso(new Date()), `${hour}:${minute}`);
  });
  box.addEventListener("keydown", (event) => {
    if (!panel) return;
    if (event.key === "Escape") return close(true);
    const from = event.target.dataset.date;
    const step = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -7, ArrowDown: 7 }[event.key];
    if (!from || !step) return;
    event.preventDefault();
    const to = utc(from);
    to.setUTCDate(to.getUTCDate() + step);
    month = utc(`${iso(to).slice(0, 7)}-01`);
    draw(iso(to));
  });
  show();
}
const buildPickers = () => {
  for (const input of document.querySelectorAll('input[type="datetime-local"]')) buildPicker(input);
};
buildPickers();
document.addEventListener("click", (event) => {
  // The calendar redraws itself on click, so its old buttons are gone by now.
  if (event.target.isConnected && !event.target.closest(".picker")) openPicker?.();
});

// Keeps this page current. A tiny JSON answer says whether anything is new, and
// only then is the page fetched and the parts marked data-live swapped in.
// Whatever you're typing in is left alone.

const LIVE_MS = 8_000;
const regions = () => document.querySelectorAll("[data-live]");
const lastHtml = new Map([...regions()].map((region) => [region.id, region.innerHTML]));
let version = null;
let asking = false;

async function update(isForced = false) {
  const address = location.href;
  const response = await fetch(address, { cache: "no-store" });
  const next = new DOMParser().parseFromString(await response.text(), "text/html");
  if (!response.ok || address !== location.href) return false; // The filters moved on meanwhile.
  let skipped = false;
  for (const region of regions()) {
    const fresh = next.getElementById(region.id);
    if (!fresh || fresh.innerHTML === lastHtml.get(region.id)) continue;
    // Replacing a button under a click, or one reached by keyboard, would lose it.
    if (!isForced && (region.matches(":active") || region.contains(document.activeElement))) {
      skipped = true;
      continue;
    }
    lastHtml.set(region.id, fresh.innerHTML);
    region.replaceChildren(...fresh.childNodes);
    buildPickers();
  }
  return !skipped;
}

async function poll() {
  if (document.hidden || asking || regions().length === 0) return;
  asking = true;
  try {
    const response = await fetch("/manage/live.json", { cache: "no-store" });
    if (!response.ok) return;
    const now = (await response.json()).version;
    if (version === null) version = now;
    else if (now !== version && (await update())) version = now;
  } catch {
    // Offline or signed out. The next try is in a few seconds.
  } finally {
    asking = false;
  }
}
poll();
setInterval(poll, LIVE_MS);
document.addEventListener("visibilitychange", poll);

// Results follow what you type or choose, with no button to press.
const filters = document.querySelector("[data-filters]");
if (filters) {
  let timer;
  const apply = () => {
    const chosen = [...new FormData(filters)].filter(([, value]) => value);
    history.replaceState(null, "", `${filters.getAttribute("action")}${chosen.length ? `?${new URLSearchParams(chosen)}` : ""}`);
    update().catch(() => {}); // Offline. The next change or check tries again.
  };
  filters.addEventListener("input", () => {
    clearTimeout(timer);
    timer = setTimeout(apply, 250);
  });
  filters.addEventListener("submit", (event) => {
    event.preventDefault();
    clearTimeout(timer);
    apply();
  });
}

// Settings

const mine = Intl.DateTimeFormat().resolvedOptions().timeZone;
for (const input of document.querySelectorAll("[data-my-timezone]")) input.value = mine ?? "";

let isDirty = false;
addEventListener("beforeunload", (event) => {
  if (isDirty || isWindowDirty) event.preventDefault();
});

// A box to drop a picture on. The file input covers all of it, so the browser
// handles the drop itself.
function dropBox(drop, onFile) {
  const input = drop.querySelector("input[type=file]");
  for (const type of ["dragenter", "dragover"]) drop.addEventListener(type, () => drop.classList.add("over"));
  for (const type of ["dragleave", "drop"]) drop.addEventListener(type, () => drop.classList.remove("over"));
  input.addEventListener("change", () => input.files[0] && onFile(input.files[0], input));
}
function dressDrops(root) {
  for (const drop of root.querySelectorAll("[data-drop]")) {
    const name = drop.querySelector("[data-drop-name]");
    const image = drop.querySelector("img"); // Only for a logo.
    dropBox(drop, (file, input) => {
      const problem = !image ? "" : !input.accept.split(",").includes(file.type) ? "That isn't a PNG, JPEG, WebP or GIF." : file.size > 300 * 1024 ? "That file is over 300 KB. Try a smaller one." : "";
      if (problem) input.value = "";
      else if (image) {
        image.src = URL.createObjectURL(file);
        image.hidden = false;
        if (input.form.elements.removeLogo) input.form.elements.removeLogo.checked = false;
      }
      name.textContent = problem || `${file.name}, ready to ${image ? "save" : "add"}`;
    });
  }
}
dressDrops(document);

// Backups go in pieces, so there's no limit to how big one can be. The websites
// come last when it's put back: nothing shows until everything is there.

const TABLES = ["forms", "answers", "subscribers", "newsletters", "pictures", "websites"];
const PIECE_BYTES = 400 * 1024;

document.addEventListener("click", async (event) => {
  const link = event.target.closest("[data-export]");
  if (!link) return;
  event.preventDefault();
  for (const menu of menus) menu.open = false;
  say("Putting your backup together. Keep this page open.");
  try {
    const parts = [];
    for (const table of [...TABLES].reverse()) {
      const rows = [];
      let after = "";
      do {
        const response = await fetch(`${link.getAttribute("href")}/${table}?after=${encodeURIComponent(after)}`, { cache: "no-store" });
        if (!response.ok) throw new Error();
        const piece = await response.json();
        rows.push(...piece.rows.map((row) => JSON.stringify(row)));
        after = piece.next;
      } while (after !== null);
      parts.push(`"${table}":[${rows.join(",")}]`);
    }
    const file = make("a", { href: URL.createObjectURL(new Blob([`{${parts.join(",")}}`], { type: "application/json" })), download: `postlight-${new Date().toISOString().slice(0, 10)}.json` });
    file.click();
    say("Your backup is in your downloads.");
  } catch {
    say("The backup isn't complete, so nothing was saved. Try again.", true);
  }
});

const restore = $("restore");
if (restore) dropBox(restore.parentElement, async (file) => {
  const note = $("restore-note");
  const fail = (problem) => {
    note.textContent = problem;
    restore.value = "";
    restore.disabled = false;
  };
  restore.disabled = true;
  let all;
  try {
    all = JSON.parse(await file.text());
  } catch {
    return fail("This isn't a backup from Postlight.");
  }
  if (!Array.isArray(all?.websites) || all.websites.length === 0) return fail("There are no websites in this file.");
  const pieces = [];
  for (const table of TABLES) {
    let rows = [];
    let bytes = 0;
    for (const row of all[table] ?? []) {
      const size = new Blob([JSON.stringify(row)]).size;
      // Websites stay together, because they're what makes it complete.
      if (rows.length && bytes + size > PIECE_BYTES && table !== "websites") {
        pieces.push({ table, rows });
        rows = [];
        bytes = 0;
      }
      rows.push(row);
      bytes += size;
    }
    if (rows.length) pieces.push({ table, rows });
  }
  try {
    for (const [i, piece] of pieces.entries()) {
      note.textContent = `Putting it back, ${Math.round((i / pieces.length) * 100)}%. Keep this page open.`;
      const { problem } = await (await post("/manage/restore", { ...piece, isFirst: i === 0 })).json();
      if (problem) return fail(problem);
    }
  } catch {
    return fail("The connection was lost. Choose the file again to start over.");
  }
  location.assign("/manage?message=restored");
});

// The live view beside an editor

const frame = $("view");
let viewWidth = Number(document.querySelector("[data-width]")?.dataset.width);
function fit() {
  // Shrinks a full-size page to fit the pane, so its real layout shows.
  const box = frame.parentElement;
  const scale = Math.min(1, box.clientWidth / viewWidth);
  frame.style.width = `${viewWidth}px`;
  frame.style.height = `${box.clientHeight / scale}px`;
  frame.style.transform = `scale(${scale}) translateX(-50%)`;
}
function showView(text) {
  const inside = frame.contentDocument;
  const scroll = inside.documentElement?.scrollTop ?? 0;
  inside.open();
  inside.write(text);
  inside.close();
  dressSelects(inside);
  // Links and buttons in the view shouldn't lead anywhere.
  for (const type of ["click", "submit"]) inside.addEventListener(type, (event) => (type === "submit" || event.target.closest("a")) && event.preventDefault());
  inside.documentElement.scrollTop = scroll;
}
if (frame) {
  new ResizeObserver(fit).observe(frame.parentElement);
  for (const button of document.querySelectorAll("[data-width]")) {
    button.addEventListener("click", () => {
      viewWidth = Number(button.dataset.width);
      for (const other of document.querySelectorAll("[data-width]")) other.setAttribute("aria-pressed", String(other === button));
      fit();
    });
  }
}
const viewOnly = readState("news-view");
if (viewOnly) fetch(viewOnly.address).then((response) => response.text()).then(showView);

const post = (address, data) => fetch(address, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(data) });

// What the two editors share: a view that follows, and saving.
function editor(root, collect) {
  const note = $("save-note");
  const viewNote = $("view-note");
  let timer;
  let turn = 0;
  const draw = async () => {
    const mineIs = ++turn;
    try {
      const response = await post(root.dataset.view, collect());
      const text = await response.text();
      if (mineIs !== turn) return; // A newer change is already on its way.
      if (response.ok) showView(text);
      viewNote.textContent = response.ok ? "" : "Couldn't update. Reload the page.";
    } catch {
      if (mineIs === turn) viewNote.textContent = "Couldn't update. Check your connection.";
    }
  };
  let rev = 0;
  const changed = () => {
    isDirty = true;
    note.textContent = "Not saved yet";
    clearTimeout(timer);
    timer = setTimeout(draw, 300);
  };
  const save = async () => {
    const buttons = root.querySelectorAll(".save button");
    for (const button of buttons) button.disabled = true;
    note.textContent = "Saving";
    try {
      const response = await post(root.dataset.save, { ...collect(), rev });
      const answer = await response.json();
      if (answer.problem) {
        note.textContent = "Not saved";
        say(answer.problem, true);
        return null;
      }
      rev = answer.rev;
      isDirty = false;
      note.textContent = "Saved";
      return answer;
    } catch {
      note.textContent = "Not saved";
      say("Couldn't save. Check your connection and try again.", true);
      return null;
    } finally {
      for (const button of buttons) button.disabled = false;
    }
  };
  document.addEventListener("keydown", (event) => {
    if ((event.ctrlKey || event.metaKey) && event.key === "s") {
      event.preventDefault();
      $("save").click();
    }
  });
  return { changed, save, draw, start: (value) => { rev = value; draw(); } };
}

// A list you can sort by dragging an item's dots, or with the arrow keys.
const GRIP = svg("M6 3v0M6 8v0M6 13v0M10 3v0M10 8v0M10 13v0");
const grip = (label) => {
  const button = make("button", { type: "button", class: "icon grip", "aria-label": `Move ${label}. Drag, or use the arrow keys.` });
  button.innerHTML = GRIP;
  return button;
};
function sortable(list, move) {
  let drag = null;
  const indexOf = (item) => [...list.children].indexOf(item);
  const end = (isCancelled) => {
    const { item, ghost, from } = drag;
    drag = null;
    if (!ghost) return;
    ghost.remove();
    item.classList.remove("dragging");
    document.documentElement.classList.remove("is-dragging");
    const to = indexOf(item);
    if (isCancelled) list.insertBefore(item, list.children[from + (to < from ? 1 : 0)] ?? null);
    else if (to !== from) move(from, to);
  };
  list.addEventListener("pointerdown", (event) => {
    if (event.button !== 0 || !event.isPrimary || !event.target.closest(".grip")) return;
    const item = event.target.closest(".block");
    drag = { item, from: indexOf(item), startX: event.clientX, startY: event.clientY };
  });
  document.addEventListener("pointermove", (event) => {
    if (!drag || !event.isPrimary) return;
    const { item } = drag;
    if (!drag.ghost) {
      // A few pixels of leeway, so a click isn't taken for a drag.
      if (Math.hypot(event.clientX - drag.startX, event.clientY - drag.startY) < 5) return;
      const box = item.getBoundingClientRect();
      drag.ghost = item.cloneNode(true);
      drag.ghost.classList.add("ghost");
      Object.assign(drag.ghost.style, { width: `${box.width}px`, maxHeight: "220px", overflow: "hidden" });
      drag.dx = event.clientX - box.left;
      drag.dy = event.clientY - box.top;
      document.body.append(drag.ghost);
      item.classList.add("dragging");
      document.documentElement.classList.add("is-dragging");
    }
    drag.ghost.style.left = `${event.clientX - drag.dx}px`;
    drag.ghost.style.top = `${event.clientY - drag.dy}px`;
    const scroller = document.querySelector("main");
    if (event.clientY < 70) scroller.scrollBy(0, -14);
    else if (event.clientY > innerHeight - 90) scroller.scrollBy(0, 14);
    const over = [...list.children].find((other) => {
      const box = other.getBoundingClientRect();
      return other !== item && event.clientY > box.top && event.clientY < box.bottom;
    });
    if (!over) return;
    const box = over.getBoundingClientRect();
    // Only past its middle, or items of different heights would swap back and forth.
    const isAfter = indexOf(over) > indexOf(item);
    if (isAfter ? event.clientY > box.top + box.height / 2 : event.clientY < box.top + box.height / 2) over[isAfter ? "after" : "before"](item);
  });
  document.addEventListener("pointerup", () => drag && end(false));
  document.addEventListener("pointercancel", () => drag && end(true));
  document.addEventListener("keydown", (event) => {
    if (event.key === "Escape" && drag) return end(true);
    const step = { ArrowUp: -1, ArrowDown: 1 }[event.key];
    if (!step || !event.target.closest?.(".grip") || !list.contains(event.target)) return;
    event.preventDefault();
    const from = indexOf(event.target.closest(".block"));
    const to = from + step;
    if (to < 0 || to >= list.children.length) return;
    move(from, to);
    list.children[to].querySelector(".grip").focus();
  });
}
const moveIn = (items, from, to) => items.splice(to, 0, ...items.splice(from, 1));

let ids = 0;
// A labelled input that writes to `item[key]`.
function input(item, key, label, changed, { tag = "input", hint, ...attributes } = {}) {
  const id = `in-${++ids}`;
  const box = make(tag, { id, ...attributes });
  box.value = item[key] ?? "";
  box.addEventListener("input", () => {
    item[key] = box.value;
    changed();
  });
  return make("div", { class: "field" }, make("label", { for: id }, label), box, hint ? make("p", { class: "hint" }, hint) : null);
}
function check(item, key, label, changed) {
  const box = make("input", { type: "checkbox", checked: item[key] === true });
  box.addEventListener("change", () => {
    item[key] = box.checked;
    changed();
  });
  return make("label", { class: "choice" }, box, make("span", {}, label));
}
// A small picture for each kind of field and block.
const PICTURES = {
  name: "M8 7.500A2.500 2.500 0 1 0 8 2.500a2.500 2.500 0 0 0 0 5zM3 13.500c.400-2.600 2.300-4 5-4s4.600 1.400 5 4",
  email: "M2 3.500h12v9H2zM2.200 4 8 8.700 13.800 4",
  text: "M3 5.500h10M3 9.500h6",
  textarea: "M3 3.500h10M3 6.500h10M3 9.500h10M3 12.500h6",
  tel: "M4.300 2.500H6l1.200 3-1.500 1.100a7 7 0 0 0 3.700 3.700l1.100-1.500 3 1.200v1.700c0 1-.700 1.800-1.700 1.800A9.300 9.300 0 0 1 2.500 4.200c0-1 .800-1.700 1.800-1.700z",
  url: "M8 14A6 6 0 1 0 8 2a6 6 0 0 0 0 12zM2 8h12M8 2c1.800 2 2.500 4 2.500 6S9.800 12 8 14c-1.800-2-2.500-4-2.500-6S6.200 4 8 2z",
  number: "M6.500 2.500l-1.500 11M11 2.500l-1.500 11M3 6h10.500M2.500 10H13",
  date: "M2.500 4h11v9.500h-11zM2.500 7h11M5.500 2v3M10.500 2v3",
  select: "M2.500 4h11v8h-11zM6 7.200l2 2 2-2",
  radio: "M8 14A6 6 0 1 0 8 2a6 6 0 0 0 0 12zM8 9.300a1.300 1.300 0 1 0 0-2.600 1.300 1.300 0 0 0 0 2.600z",
  checks: "M2 4.500l1.200 1.200L5.500 3M8 4.500h6M2 11l1.200 1.200L5.500 9.500M8 11h6",
  check: "M8 14A6 6 0 1 0 8 2a6 6 0 0 0 0 12zM5.300 8.200l1.900 1.900 3.600-3.900",
  heading: "M4 3v10M12 3v10M4 8h8",
  picture: "M2 3h12v10H2zM2 11l3.500-3.500L9 11l2-2 3 3M10.500 6v0",
  button: "M2 5h12v6H2zM5.500 8h5",
  line: "M2 8h12",
};
const palette = (types, add) => Object.entries(types).map(([type, label]) => {
  const button = make("button", { type: "button", onclick: () => add(type) }, make("span", {}, label));
  button.insertAdjacentHTML("afterbegin", svg(PICTURES[type]));
  return button;
});
const removeButton = (label, onclick) => make("button", { type: "button", class: "small danger push", "aria-label": `Remove ${label}`, onclick }, "Remove");

// The form editor

const formRoot = $("form-editor");
if (formRoot) {
  const { form, rev, types, maxFields } = readState("form-state");
  const list = $("fields");
  const { changed, save, start } = editor(formRoot, () => ({ name: $("form-name").value, open: document.querySelector("[name=form-open]").checked, form }));
  const hasOptions = (type) => ["select", "radio", "checks"].includes(type);

  // "Only show it sometimes". It lists the questions above the field, so it's
  // drawn again whenever one of those changes.
  const whens = new Map();
  function drawWhen(field) {
    const place = whens.get(field);
    if (!field.when) return place.replaceChildren();
    const above = form.fields.slice(0, form.fields.indexOf(field)).filter((one) => hasOptions(one.type) || one.type === "check");
    if (above.length === 0) return place.replaceChildren(make("p", { class: "hint" }, "Put a dropdown, a choice or a checkbox above this field first. Then you can choose here which answer makes it show."));
    const source = above.find((one) => one.id === field.when.field);
    const id = `in-${++ids}`;
    const question = make("select", { id }, make("option", { value: "" }, "Choose a question"), ...above.map((one) => make("option", { value: one.id, selected: one === source }, one.label || types[one.type])));
    question.addEventListener("change", () => {
      const chosen = above.find((one) => one.id === question.value);
      field.when = { field: question.value, is: chosen?.type === "check" ? ["Yes"] : [] };
      changed();
      drawWhen(field);
    });
    const answers = source?.type === "check" ? make("p", { class: "hint" }, "It shows once that's ticked.") : source && make("fieldset", {}, make("legend", {}, "is"), make("div", { class: "checks" }, ...source.options.map((option) => {
      const box = make("input", { type: "checkbox", checked: field.when.is.includes(option) });
      box.addEventListener("change", () => {
        field.when.is = source.options.filter((one) => (one === option ? box.checked : field.when.is.includes(one)));
        changed();
      });
      return make("label", { class: "choice" }, box, make("span", {}, option));
    })));
    place.replaceChildren(make("div", { class: "field" }, make("label", { for: id }, "Show it when"), question), answers ?? "");
  }
  // Each field is one row, and the one you're working on is open below it.
  let opened = null;
  const rowOf = (field) => list.children[form.fields.indexOf(field)];
  const open = (field) => {
    opened = field;
    drawAll();
  };
  function drawField(field) {
    const isOpen = field === opened;
    const name = make("span", { class: "name" });
    const about = make("span", { class: "tags" });
    // What the row says, without opening it.
    const describe = () => {
      name.textContent = field.label || "No label yet";
      about.replaceChildren(make("span", {}, types[field.type]), ...[field.required && "Required", field.half && "Half width", field.when && "Sometimes"].filter(Boolean).map((tag) => make("i", {}, tag)));
    };
    describe();
    const change = () => {
      describe();
      changed();
    };
    const row = make("button", { type: "button", class: "field-row", "aria-expanded": String(isOpen), onclick: () => {
      open(isOpen ? null : field);
      rowOf(field).querySelector(".field-row").focus();
    } }, name, about);
    row.insertAdjacentHTML("afterbegin", svg(PICTURES[field.type]));
    row.insertAdjacentHTML("beforeend", svg("M4.500 6.500 8 10l3.500-3.500"));
    const remove = make("button", { type: "button", class: "icon quiet", "aria-label": `Remove ${field.label || "this field"}`, title: "Remove", onclick: () => {
      form.fields.splice(form.fields.indexOf(field), 1);
      changed();
      drawAll();
    } });
    remove.innerHTML = svg("M4 4l8 8M12 4l-8 8");
    const block = make("div", { class: `block field${isOpen ? " open" : ""}` }, make("div", { class: "block-head" }, grip(field.label || "this field"), row, remove));
    if (!isOpen) return block;

    const kindId = `in-${++ids}`;
    const kind = make("select", { id: kindId }, ...Object.entries(types).map(([value, label]) => make("option", { value, selected: value === field.type }, label)));
    kind.addEventListener("change", () => {
      field.type = kind.value;
      if (hasOptions(field.type)) field.options ??= ["First choice", "Second choice"];
      changed();
      open(field);
      rowOf(field).querySelector("select").focus();
    });
    const body = make("div", { class: "block-body" }, make("div", { class: "two" },
      input(field, "label", field.type === "check" ? "Text next to the checkbox" : "Label", change, { maxlength: "200" }),
      make("div", { class: "field" }, make("label", { for: kindId }, "Kind"), kind)));
    if (hasOptions(field.type)) {
      const id = `in-${++ids}`;
      const box = make("textarea", { id, rows: String(Math.max(3, field.options.length + 1)) });
      box.value = field.options.join("\n");
      box.addEventListener("input", () => {
        const before = field.options;
        field.options = box.value.split("\n").map((line) => line.trim()).filter(Boolean);
        // Fields that wait for an answer keep up when you reword it.
        const isReworded = before.length === field.options.length;
        for (const { when } of form.fields) {
          if (when?.field === field.id) when.is = when.is.flatMap((one) => (field.options.includes(one) ? one : isReworded ? field.options[before.indexOf(one)] ?? [] : []));
        }
        changed();
      });
      body.append(make("div", { class: "field" }, make("label", { for: id }, "Choices, one on each line"), box));
    }
    const state = { isOn: Boolean(field.when) };
    const place = make("div", { class: "only-if" });
    whens.set(field, place);
    const sometimes = check(state, "isOn", "Only show it sometimes", () => {
      if (state.isOn) field.when = { field: "", is: [] };
      else delete field.when;
      change();
      drawWhen(field);
    });
    body.append(make("div", { class: "checks" }, check(field, "required", "Has to be filled in", change), check(field, "half", "Half width", change), sometimes), place);
    const more = make("div", { class: "two gap" }, input(field, "help", "Hint below it (optional)", changed, { maxlength: "300" }));
    if (!hasOptions(field.type) && !["check", "date"].includes(field.type)) more.append(input(field, "placeholder", "Example inside it (optional)", changed, { maxlength: "120" }));
    body.append(more);
    block.append(body);
    return block;
  }
  function drawAll() {
    whens.clear();
    list.replaceChildren(...form.fields.map(drawField));
    if (opened) drawWhen(opened);
    for (const button of $("add-field").children) button.disabled = form.fields.length >= maxFields;
  }
  sortable(list, (from, to) => {
    moveIn(form.fields, from, to);
    changed();
    drawAll();
  });
  const newId = (type) => {
    let id = type;
    for (let n = 2; form.fields.some((field) => field.id === id); n++) id = `${type}-${n}`;
    return id;
  };
  const LABELS = { name: "Name", email: "Email", tel: "Phone", url: "Website", textarea: "Message", check: "I agree" };
  $("add-field").append(...palette(types, (type) => {
    const field = { id: newId(type), type, label: LABELS[type] ?? "", required: false, ...(hasOptions(type) && { options: ["First choice", "Second choice"] }) };
    form.fields.push(field);
    changed();
    open(field);
    const input = rowOf(field).querySelector("input");
    input.focus();
    input.select();
    rowOf(field).scrollIntoView({ block: "nearest" });
  }));

  // The parts of the form. The address remembers which one is open.
  const tabs = [...formRoot.querySelectorAll("[role=tab]")];
  const showPart = (tab) => {
    for (const one of tabs) {
      one.setAttribute("aria-selected", String(one === tab));
      one.tabIndex = one === tab ? 0 : -1;
      $(one.getAttribute("aria-controls")).hidden = one !== tab;
    }
  };
  for (const [i, tab] of tabs.entries()) {
    tab.addEventListener("click", () => {
      showPart(tab);
      history.replaceState(null, "", `#${tab.id.slice(4)}`);
    });
    tab.addEventListener("keydown", (event) => {
      const step = { ArrowLeft: -1, ArrowRight: 1 }[event.key];
      if (!step) return;
      const next = tabs[(i + step + tabs.length) % tabs.length];
      next.focus();
      next.click();
    });
  }
  const asked = tabs.find((tab) => tab.id === `tab-${location.hash.slice(1)}`);
  if (asked) showPart(asked);

  const follow = (box, item, key) => {
    box.value = item[key];
    box.addEventListener("input", () => {
      item[key] = box.value;
      changed();
    });
  };
  for (const key of ["button", "thanks", "redirect", "subscribeLabel", "emailTo"]) follow($(`form-${key}`), form, key);
  for (const key of ["subject", "text"]) follow($(`reply-${key}`), form.reply, key);
  const reply = document.querySelector("[name=form-reply]");
  reply.checked = form.reply.on;
  reply.addEventListener("change", () => {
    form.reply.on = reply.checked;
    changed();
  });
  $("form-name").addEventListener("input", changed);
  document.querySelector("[name=form-open]").addEventListener("change", changed);
  const keep = document.querySelector("[name=form-keep]");
  const showTo = () => { $("form-to").hidden = !keep.checked; };
  keep.checked = form.keep;
  keep.addEventListener("change", () => {
    form.keep = keep.checked;
    showTo();
    changed();
  });
  showTo();
  const showLabel = () => { $("subscribe-label").hidden = form.subscribe !== "ask"; };
  for (const choice of document.querySelectorAll("[name=subscribe]")) {
    choice.checked = choice.value === form.subscribe;
    choice.addEventListener("change", () => {
      form.subscribe = choice.value;
      showLabel();
      changed();
    });
  }
  showLabel();
  drawAll();
  start(rev);
  $("save").addEventListener("click", async () => {
    const answer = await save();
    if (!answer) return;
    if (answer.to) return location.assign(answer.to);
    // The server gives new fields their names, and those have to stay the same.
    answer.form.fields.forEach((field, i) => { if (form.fields[i]) form.fields[i].id = field.id; });
    document.querySelector("h1").textContent = $("form-name").value;
    say("Saved. It's on your website within a minute.");
  });
}

// The newsletter editor

const newsRoot = $("news-editor");
if (newsRoot) {
  const news = readState("news-state");
  const list = $("content");
  const { changed, save, start } = editor(newsRoot, () => ({ subject: news.subject, preview: news.preview, blocks: news.blocks }));

  // Puts marks around what's selected, or takes a word to start from.
  function wrap(box, before, after, fallback) {
    const { selectionStart: from, selectionEnd: to, value } = box;
    const inside = value.slice(from, to) || fallback;
    box.setRangeText(before + inside + after, from, to, "end");
    box.setSelectionRange(from + before.length, from + before.length + inside.length);
    box.focus();
    box.dispatchEvent(new Event("input"));
  }
  const tools = (box) => make("div", { class: "tools", role: "toolbar", "aria-label": "Format" },
    ...[
      ["Bold", make("strong", {}, "B"), () => wrap(box, "**", "**", "bold")],
      ["Italic", make("em", {}, "I"), () => wrap(box, "*", "*", "italic")],
      ["Link", "Link", () => {
        const address = prompt("Where should the link go?", "https://");
        if (address && address !== "https://") wrap(box, "[", `](${address.trim().replaceAll(" ", "%20").replaceAll(")", "%29")})`, "link text");
      }],
      ["List", "List", () => {
        const from = box.value.lastIndexOf("\n", box.selectionStart - 1) + 1;
        const text = box.value.slice(from, box.selectionEnd) || "First point";
        box.setRangeText((from > 1 && box.value[from - 2] !== "\n" ? "\n" : "") + text.split("\n").map((line) => (line.startsWith("- ") ? line : `- ${line}`)).join("\n"), from, box.selectionEnd, "end");
        box.focus();
        box.dispatchEvent(new Event("input"));
      }],
      ["The reader's first name", "Name", () => wrap(box, "{{name|", "}}", "there")],
    ].map(([label, content, onclick]) => make("button", { type: "button", class: "small", "aria-label": label, title: label, onclick }, content)));

  // Photos from a phone are far bigger than an email needs. This makes them
  // smaller before they're uploaded, apart from GIFs, which would stop moving.
  async function shrink(file) {
    if (file.type === "image/gif") return file;
    const bitmap = await createImageBitmap(file);
    const scale = Math.min(1, 1200 / bitmap.width);
    if (scale === 1 && file.size < 300 * 1024 && file.type !== "image/webp") return file;
    const canvas = make("canvas", { width: Math.round(bitmap.width * scale), height: Math.round(bitmap.height * scale) });
    canvas.getContext("2d").drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    const save = (type) => new Promise((resolve) => canvas.toBlob(resolve, type, 0.85));
    // PNG keeps see-through parts. Outlook doesn't know WebP.
    const png = file.type === "image/jpeg" ? null : await save("image/png");
    return png && png.size < 700 * 1024 ? png : save("image/jpeg");
  }
  async function upload(file, block, name) {
    name.textContent = "Uploading";
    try {
      const body = new FormData();
      const small = await shrink(file);
      body.set("picture", new File([small], "picture", { type: small.type }));
      const response = await fetch(newsRoot.dataset.upload, { method: "POST", body });
      const answer = response.headers.get("Content-Type")?.includes("json") ? await response.json() : { problem: await response.text() };
      if (answer.problem) throw new Error(answer.problem);
      block.picture = answer.picture;
      changed();
      drawAll();
    } catch (error) {
      name.textContent = error instanceof TypeError || error instanceof DOMException ? "That picture couldn't be read or uploaded. Try another one." : error.message;
    }
  }

  function drawBlock(block) {
    const label = news.kinds[block.type];
    const element = make("div", { class: `block${block.type === "line" ? " flat" : ""}` }, make("div", { class: "block-head" }, grip(label.toLowerCase()), make("span", { class: "kind" }, label), removeButton(label.toLowerCase(), () => {
      news.blocks.splice(news.blocks.indexOf(block), 1);
      changed();
      drawAll();
    })));
    if (block.type === "heading") {
      const box = make("input", { "aria-label": "Heading", maxlength: "200", placeholder: "What's new" });
      box.value = block.text;
      box.addEventListener("input", () => { block.text = box.value; changed(); });
      element.append(box);
    }
    if (block.type === "text") {
      const box = make("textarea", { "aria-label": "Text", rows: "6", maxlength: "10000", placeholder: "Write here. An empty line starts a new paragraph." });
      box.value = block.text;
      const grow = () => { box.style.height = "auto"; box.style.height = `${box.scrollHeight + 2}px`; };
      box.addEventListener("input", () => { block.text = box.value; grow(); changed(); });
      element.append(tools(box), box);
      requestAnimationFrame(grow);
    }
    if (block.type === "picture") {
      const name = make("span", { role: "status" }, block.picture ? "Drop another picture here, or click to choose" : "Drop a picture here, or click to choose");
      const drop = make("div", { class: "drop" }, block.picture ? make("img", { src: `/picture/${block.picture}`, alt: "" }) : null, name, make("input", { type: "file", accept: "image/png,image/jpeg,image/webp,image/gif", "aria-label": "Choose a picture" }));
      dropBox(drop, (file) => upload(file, block, name));
      element.append(drop, input(block, "alt", "What it shows", changed, { maxlength: "300", hint: "For people who can't see it, and mail apps that hide pictures." }), input(block, "link", "Goes to (optional)", changed, { type: "url", maxlength: "1000", placeholder: "https://" }));
    }
    if (block.type === "button") element.append(make("div", { class: "two" }, input(block, "text", "Text", changed, { maxlength: "80", placeholder: "Read more" }), input(block, "link", "Goes to", changed, { type: "url", maxlength: "1000", placeholder: "https://" })));
    return element;
  }
  const drawAll = () => list.replaceChildren(...news.blocks.map(drawBlock));
  sortable(list, (from, to) => {
    moveIn(news.blocks, from, to);
    changed();
    drawAll();
  });
  $("add-block").append(...palette(news.kinds, (type) => {
    news.blocks.push({ type, ...(type !== "line" && type !== "picture" && { text: "" }), ...(["picture", "button"].includes(type) && { link: "" }), ...(type === "picture" && { picture: "", alt: "" }) });
    changed();
    drawAll();
    list.lastElementChild.querySelector("input:not([type=file]), textarea")?.focus();
  }));
  for (const key of ["subject", "preview"]) {
    const box = $(`news-${key}`);
    box.value = news[key];
    box.addEventListener("input", () => { news[key] = box.value; changed(); });
  }
  drawAll();
  start(news.rev);
  $("save").addEventListener("click", async () => {
    const answer = await save();
    if (!answer) return;
    // A new one gets its own address, so saving again doesn't make another.
    if (answer.to) return location.replace(`${answer.to}?message=saved`);
    document.querySelector("h1").textContent = news.subject || "No subject yet";
    say("Saved.");
  });
  $("save-next").addEventListener("click", async () => {
    const answer = await save();
    if (answer) location.assign(`${answer.address}/send`);
  });
}
