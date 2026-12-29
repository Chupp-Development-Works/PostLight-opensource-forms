import pkg from "../package.json" with { type: "json" };

// The product's name and icon are only written here, so a fork can change them
// in one place. They aren't covered by the software license. See BRAND.md.
export const NAME = "Postlight";
export const VERSION = pkg.version;
// From package.json, so that a fork points to itself and asks for its own versions.
export const REPOSITORY = /github\.com\/([\w.-]+\/[\w.-]+?)(?:\.git)?$/.exec(pkg.repository?.url ?? "")?.[1] ?? "";
export const HOME = pkg.homepage;

// A lighthouse: a light on a post.
export const ICON = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><rect width="64" height="64" rx="15" fill="#1b2330"/><g stroke-linecap="round" stroke-linejoin="round"><path d="M27.5 29.500h9l4 23h-17z" fill="#fff" stroke="#fff" stroke-width="5"/><path d="M20 44l24-9" stroke="#1b2330" stroke-width="5"/><path d="M26 12.500l6-4 6 4z" fill="#fff" stroke="#fff" stroke-width="4.5"/><rect x="26" y="17.3" width="12" height="7" rx="1.5" fill="#ffd84a"/><path d="M43 20.800l11.5-6.300v12.600zM21 20.800L9.5 14.500v12.600z" fill="#ffd84a" stroke="#ffd84a" stroke-width="3.5"/></g></svg>';
// Without the stripe and the round corners, which blur in a browser tab.
export const TAB_ICON = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><rect width="64" height="64" rx="15" fill="#1b2330"/><path d="M24 32h16l4 24H20zM20 16L32 6l12 10z" fill="#fff"/><path d="M4 16v16l16-6v-4zM60 16v16l-16-6v-4zM24 20h16v8H24z" fill="#ffd84a"/></svg>';
const url = (svg) => `data:image/svg+xml,${encodeURIComponent(svg)}`;
export const ICON_URL = url(ICON);
export const TAB_ICON_URL = url(TAB_ICON);
