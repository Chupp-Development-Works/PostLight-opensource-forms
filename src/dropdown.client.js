// Chrome, Edge and new versions of Safari let CSS style the open list of a
// <select>. Firefox doesn't yet. There, this draws a list that looks the same.
// The real <select> stays in charge: it keeps the value, the focus and the
// keyboard, so screen readers and forms notice nothing. Once Firefox knows
// `appearance: base-select`, this file can go.
//
// `root` is a document or a shadow root. Phones keep their own list.
function dressSelects(root) {
  if (CSS.supports("appearance", "base-select") || !matchMedia("(pointer: fine)").matches) return;
  const page = root.ownerDocument ?? root;
  const view = page.defaultView;
  let select = null;
  let list = null;

  const close = () => {
    list?.remove();
    list = select = null;
  };
  const mark = () => {
    for (const [i, item] of [...list.children].entries()) item.classList.toggle("on", i === select.selectedIndex);
    list.children[select.selectedIndex]?.scrollIntoView({ block: "nearest" });
  };
  const open = (target) => {
    close();
    select = target;
    list = page.createElement("div");
    list.className = "select-list";
    list.setAttribute("popover", "manual"); // Above everything, also above an open window.
    list.setAttribute("aria-hidden", "true"); // The <select> says it all already.
    for (const option of select.options) {
      const item = page.createElement("div");
      item.textContent = option.label;
      list.append(item);
    }
    select.after(list);
    list.showPopover();
    const box = select.getBoundingClientRect();
    const below = view.innerHeight - box.bottom - 14;
    const above = box.top - 14;
    const goesUp = list.offsetHeight > below && above > below;
    list.style.minWidth = `${box.width}px`;
    list.style.maxHeight = `${Math.min(360, goesUp ? above : below)}px`;
    list.style.left = `${Math.max(8, Math.min(box.left, view.innerWidth - list.offsetWidth - 8))}px`;
    list.style.top = `${goesUp ? box.top - 6 - list.offsetHeight : box.bottom + 6}px`;
    mark();
  };
  const choose = (i) => {
    if (i < 0 || i >= select.options.length || i === select.selectedIndex) return;
    select.selectedIndex = i;
    for (const type of ["input", "change"]) select.dispatchEvent(new view.Event(type, { bubbles: true }));
  };

  root.addEventListener("mousedown", (event) => {
    if (list?.contains(event.target)) return event.preventDefault(); // Keeps the focus where it is.
    const target = event.target.closest?.("select");
    if (!target || target.disabled || event.button !== 0) return;
    event.preventDefault(); // No list from the browser.
    const wasOpen = target === select;
    target.focus();
    if (wasOpen) close();
    else open(target);
  });
  root.addEventListener("click", (event) => {
    const i = list ? [...list.children].indexOf(event.target) : -1;
    if (i < 0) return;
    const chosen = select;
    close();
    select = chosen;
    choose(i);
    select = null;
  });
  root.addEventListener("keydown", (event) => {
    const target = event.target.closest?.("select");
    if (!target) return;
    const step = { ArrowUp: -1, ArrowDown: 1, Home: -Infinity, End: Infinity }[event.key];
    if (!list) {
      if (![" ", "F4", "ArrowUp", "ArrowDown"].includes(event.key)) return;
      event.preventDefault();
      return open(target);
    }
    if (["Escape", "Enter", " ", "F4"].includes(event.key)) {
      event.preventDefault();
      event.stopPropagation(); // Escape closes the list, and not what's around it.
      return close();
    }
    if (!step) return;
    event.preventDefault();
    choose(Math.max(0, Math.min(select.options.length - 1, select.selectedIndex + step)));
    if (list) mark();
  }, true);
  root.addEventListener("change", () => list && mark()); // Typing a letter picks what starts with it.
  root.addEventListener("focusout", (event) => event.target === select && close());
  view.addEventListener("scroll", (event) => list && !list.contains(event.target) && close(), true);
  view.addEventListener("resize", close);
}
