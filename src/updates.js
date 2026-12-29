import { NAME, REPOSITORY, VERSION } from "./brand.js";
import { loadSetting, saveSetting } from "./store.js";

const HOUR_MS = 3_600_000;

// The versions in a CHANGELOG.md, newest first. Each has a heading such as
// "## 0.5.0" and a list.
export function readChangelog(text) {
  return String(text).split(/^## /m).slice(1).flatMap((part) => {
    const [heading, ...lines] = part.split(/\r?\n/);
    const version = /^v?(\d+\.\d+\.\d+)(?!\S)/.exec(heading)?.[1];
    if (!version) return [];
    const changes = lines.filter((line) => /^[-*] /.test(line)).map((line) => line.slice(2).replaceAll("**", "").trim().slice(0, 300));
    return [{ version, changes: changes.slice(0, 20) }];
  });
}

export function isNewer(a, b) {
  const [one, two] = [a, b].map((version) => version.split(".").map(Number));
  const at = one.findIndex((number, i) => number !== two[i]);
  return at >= 0 && one[at] > two[at];
}

const summary = (saved, problem = null) => {
  const releases = (saved.releases ?? []).filter((one) => isNewer(one.version, VERSION));
  return { version: VERSION, latest: releases[0]?.version ?? VERSION, releases, auto: saved.auto !== false, problem };
};

// Asks GitHub for the list of versions, once a day at most unless someone asks
// for it. It only sends the request itself.
export async function checkUpdates(db, now, asked = false) {
  const saved = (await loadSetting(db, "updates")) ?? {};
  if (!asked && (saved.auto === false || now - (saved.at ?? 0) < 24 * HOUR_MS)) return summary(saved);
  let text = null;
  let problem = null;
  try {
    const response = await fetch(`https://raw.githubusercontent.com/${REPOSITORY}/HEAD/CHANGELOG.md`, { headers: { "User-Agent": NAME }, signal: AbortSignal.timeout(8000) });
    if (response.ok) text = await response.text();
    else problem = response.status === 404 ? `GitHub doesn't show ${NAME}'s list of versions. That's the case while its repository is private.` : `GitHub answered with an error (${response.status}). Try again later.`;
  } catch {
    problem = "GitHub can't be reached right now. Try again in a few minutes.";
  }
  const releases = text === null ? saved.releases ?? [] : readChangelog(text).filter((one) => isNewer(one.version, VERSION));
  // After a problem, it waits an hour before trying by itself again.
  const next = { ...saved, releases, at: problem ? now - 23 * HOUR_MS : now };
  await saveSetting(db, "updates", next);
  return summary(next, problem);
}

export async function setAutoUpdates(db, auto) {
  await saveSetting(db, "updates", { ...((await loadSetting(db, "updates")) ?? {}), auto });
}
