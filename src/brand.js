import pkg from "../package.json" with { type: "json" };

// The product's name and icon are only written here, so a fork can change them
// in one place. They aren't covered by the software license. See BRAND.md.
export const NAME = "Postlight";
export const VERSION = pkg.version;
// From package.json, so that a fork points to itself and asks for its own versions.
export const REPOSITORY = /github\.com\/([\w.-]+\/[\w.-]+?)(?:\.git)?$/.exec(pkg.repository?.url ?? "")?.[1] ?? "";
export const HOME = pkg.homepage;

// A lamp post that is also the letter P.
export const ICON = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><defs><radialGradient id="g"><stop offset=".25" stop-color="#ffb650" stop-opacity=".55"/><stop offset="1" stop-color="#ffb650" stop-opacity="0"/></radialGradient></defs><rect width="64" height="64" rx="15" fill="#1b2330"/><circle cx="35" cy="25" r="24" fill="url(#g)"/><path d="M22.500 53V25a12.500 12.500 0 1 1 12.500 12.500h-3" fill="none" stroke="#fff" stroke-width="8" stroke-linecap="round" stroke-linejoin="round"/><circle cx="35" cy="25" r="5" fill="#ffb650"/></svg>';
export const ICON_URL = `data:image/svg+xml,${encodeURIComponent(ICON)}`;
