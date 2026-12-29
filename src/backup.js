import { isHttpUrl, readForm, WEBSITE, websiteProblem } from "./config.js";
import { readNewsletter } from "./email.js";
import { AREAS, CODE } from "./store.js";
import { STATUS } from "./subscribers.js";

// "Download everything" and putting such a file back. Both go in pieces, put
// together by the browser, because the free plan allows 10 ms for each request.

// What each table is sorted by, and how many rows fit in a piece.
const TABLES = { websites: ["id", 50], forms: ["id", 100], answers: ["id", 300], subscribers: ["id", 1000], newsletters: ["id", 40], pictures: ["name", 1] };
const hasNumbers = (table) => ["answers", "subscribers", "newsletters"].includes(table);
export const PICTURE_TYPES = ["image/png", "image/jpeg", "image/webp", "image/gif"];

// Secrets only go in, never out.
const withoutSecrets = (website) => ({ ...website, data: JSON.stringify({ ...JSON.parse(website.data), turnstileSecret: "" }) });

export async function takePiece(db, table, after) {
  if (!Object.hasOwn(TABLES, table)) return null;
  const [key, limit] = TABLES[table];
  const { results } = await db.prepare(`SELECT * FROM ${table} WHERE ${key} > ? ORDER BY ${key} LIMIT ?`).bind(hasNumbers(table) ? Number(after) || 0 : after, limit).all();
  return { rows: table === "websites" ? results.map(withoutSecrets) : results, next: results.length === limit ? results.at(-1)[key] : null };
}

// All of it at once, for a browser without scripts.
export async function takeAll(db) {
  const names = Object.keys(TABLES);
  const results = await db.batch(names.map((table) => db.prepare(`SELECT * FROM ${table}`)));
  return Object.fromEntries(names.map((table, i) => [table, table === "websites" ? results[i].results.map(withoutSecrets) : results[i].results]));
}

// Putting it back. The file may have been changed since, or come from someone
// else, so every row is read like something typed into the manager.

const must = (isRight) => {
  if (!isRight) throw new TypeError("not a download");
};
const isSlug = (value) => /^[a-z0-9-]{1,50}$/.test(value);
const isPictureName = (value) => /^[0-9a-f]{24}$/.test(value);

const READ = {
  websites(row) {
    must(isSlug(row.id));
    const data = JSON.parse(row.data);
    const site = { ...WEBSITE, ...data, welcome: { ...WEBSITE.welcome, ...data.welcome }, keepDays: { ...WEBSITE.keepDays, ...data.keepDays } };
    // Without its secret, Turnstile would turn everyone away.
    if (!site.turnstileSecret) site.turnstileKey = "";
    must(websiteProblem(row.name, site) === null && (site.logo === "" || isPictureName(site.logo)));
    return { ...row, data: JSON.stringify(site) };
  },
  forms(row) {
    must(/^[a-z0-9]{6,20}$/.test(row.id) && isSlug(row.website_id));
    return { ...row, data: JSON.stringify(readForm(JSON.parse(row.data))) };
  },
  answers(row) {
    const answers = JSON.parse(row.data);
    must(CODE.test(row.code) && isSlug(row.website_id) && Object.values(AREAS).includes(row.done) && answers.every((one) => typeof one.label === "string"));
    return { ...row, page: isHttpUrl(row.page) ? row.page : "" };
  },
  subscribers(row) {
    must(isSlug(row.website_id) && Object.hasOwn(STATUS, row.status) && /^[0-9a-f]{40}$/.test(row.token) && typeof row.email === "string");
    return { ...row, mail: row.mail === 1 ? 1 : 0 }; // No welcome email for people who've long been there.
  },
  newsletters(row) {
    must(isSlug(row.website_id) && ["draft", "scheduled", "sending", "sent"].includes(row.status));
    const { subject, preview, blocks } = readNewsletter({ ...row, blocks: JSON.parse(row.blocks) });
    const next = { ...row, subject, preview, blocks: JSON.stringify(blocks) };
    // One that was waiting may have gone out from the other copy since.
    return ["scheduled", "sending"].includes(row.status) ? { ...next, status: "draft", send_at: 0, broadcast: "", held_at: 0, problem: "It was still waiting to go out when this backup was made." } : next;
  },
  pictures(row) {
    must(isPictureName(row.name) && isSlug(row.website_id) && PICTURE_TYPES.includes(row.type) && typeof row.data === "string");
    return row;
  },
};

// Returns what went wrong, or null. Websites come last: until then, this copy
// still counts as empty, and it can simply be started again.
export async function putPiece(db, resend, { table, rows, isFirst }) {
  const { n } = await db.prepare("SELECT COUNT(*) AS n FROM websites").first();
  if (n > 0) return "There are websites here already. A backup only fits in an empty copy.";
  if (!Object.hasOwn(TABLES, table) || !Array.isArray(rows)) return "This isn't a backup from Postlight.";
  if (isFirst) await db.batch(Object.keys(TABLES).map((name) => db.prepare(`DELETE FROM ${name}`))); // Left over from a try that broke off.
  if (rows.length === 0) return null;
  try {
    const read = rows.map((row) => READ[table](row));
    const lost = table === "websites" ? await checkSegments(resend, read) : [];
    const { results: columns } = await db.prepare(`PRAGMA table_info(${table})`).all();
    const names = columns.map((column) => column.name).filter((name) => name in read[0]);
    await db.batch([
      db.prepare(`INSERT OR REPLACE INTO ${table} (${names.join(", ")}) SELECT ${names.map((name) => `value ->> '${name}'`).join(", ")} FROM json_each(?)`).bind(JSON.stringify(read)),
      // They have to be told to Resend again. "added_by" makes sure that whoever
      // has left there in the meantime stays out.
      db.prepare("UPDATE subscribers SET sync = 1, added_by = CASE WHEN added_by = '' THEN 'a backup' ELSE added_by END WHERE status = 'active' AND website_id IN (SELECT value FROM json_each(?))").bind(JSON.stringify(lost)),
    ]);
    return null;
  } catch (error) {
    if (error.isAway) return error.message;
    console.error("A backup couldn't be put back", error);
    return "This file can't be read. It may be damaged, or not a backup from Postlight.";
  }
}

// A list in Resend is only kept if this copy's key can still find it. Returns
// the websites that need a new one.
async function checkSegments(resend, websites) {
  const lost = [];
  for (const website of websites) {
    if (!website.segment) continue;
    const known = resend.isSetUp ? await resend.call("GET", `/segments/${encodeURIComponent(website.segment)}`) : { ok: false, isSure: true };
    if (!known.ok && !known.isSure) throw Object.assign(new Error(`${known.problem} Try again in a minute.`), { isAway: true });
    if (known.ok) continue;
    website.segment = "";
    lost.push(website.id);
  }
  return lost;
}
