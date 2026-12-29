import { FORM, WEBSITE } from "./config.js";

export const DAY_MS = 86_400_000;

const hex = (bytes) => [...bytes].map((byte) => byte.toString(16).padStart(2, "0")).join("");
export const newToken = (bytes = 16) => hex(crypto.getRandomValues(new Uint8Array(bytes)));

// Left out: 0, 1, I, L, O and U, which are easy to misread or misspell.
const CODE_CHARACTERS = "23456789ABCDEFGHJKMNPQRSTVWXYZ";
export const CODE = /^[2-9A-HJKMNP-TV-Z]{8}$/;

// What an answer is called, such as 7K4M2QXD. Always a mix of numbers and letters.
export function newCode() {
  let code;
  do {
    // Bytes from 240 up are skipped, so every character is equally likely.
    const bytes = [...crypto.getRandomValues(new Uint8Array(24))].filter((byte) => byte < 240);
    code = bytes.slice(0, 8).map((byte) => CODE_CHARACTERS[byte % 30]).join("");
  } while (code.length < 8 || !/\d/.test(code) || !/[A-Z]/.test(code));
  return code;
}

let schemaReady;

// Creating tables here means there is no migration step to run or forget.
export function ensureSchema(db) {
  schemaReady ??= createTables(db).catch((error) => {
    schemaReady = undefined; // Let the next request try again.
    throw error;
  });
  return schemaReady;
}

export async function createTables(db) {
  await db.batch([
    "CREATE TABLE IF NOT EXISTS settings (name TEXT PRIMARY KEY, data TEXT NOT NULL) WITHOUT ROWID",
    "CREATE TABLE IF NOT EXISTS websites (id TEXT PRIMARY KEY, name TEXT NOT NULL, data TEXT NOT NULL, segment TEXT NOT NULL DEFAULT '', created_at INTEGER NOT NULL) WITHOUT ROWID",
    "CREATE TABLE IF NOT EXISTS forms (id TEXT PRIMARY KEY, website_id TEXT NOT NULL, name TEXT NOT NULL, data TEXT NOT NULL, open INTEGER NOT NULL DEFAULT 1, rev INTEGER NOT NULL DEFAULT 1, created_at INTEGER NOT NULL) WITHOUT ROWID",
    "CREATE INDEX IF NOT EXISTS forms_website ON forms (website_id)",
    // The form's name and the labels are kept with each answer, so it still reads
    // right after the form changes or goes.
    "CREATE TABLE IF NOT EXISTS answers (id INTEGER PRIMARY KEY, code TEXT NOT NULL UNIQUE, website_id TEXT NOT NULL, form_id TEXT NOT NULL, form_name TEXT NOT NULL, created_at INTEGER NOT NULL, email TEXT NOT NULL, who TEXT NOT NULL, data TEXT NOT NULL, words TEXT NOT NULL, page TEXT NOT NULL, done INTEGER NOT NULL DEFAULT 0, seen INTEGER NOT NULL DEFAULT 0, moved_at INTEGER NOT NULL DEFAULT 0, problem TEXT NOT NULL DEFAULT '', caught TEXT NOT NULL DEFAULT '')",
    "CREATE INDEX IF NOT EXISTS answers_area ON answers (website_id, done, id)",
    "CREATE INDEX IF NOT EXISTS answers_recent ON answers (website_id, created_at)",
    // `mail` is 1 while a confirmation email has to go out, and 2 while it's the
    // welcome email. `sync` is 1 while
    // Resend doesn't know about the last change yet.
    "CREATE TABLE IF NOT EXISTS subscribers (id INTEGER PRIMARY KEY, website_id TEXT NOT NULL, email TEXT NOT NULL, name TEXT NOT NULL DEFAULT '', status TEXT NOT NULL, token TEXT NOT NULL UNIQUE, source TEXT NOT NULL DEFAULT '', added_by TEXT NOT NULL DEFAULT '', created_at INTEGER NOT NULL, origin TEXT NOT NULL DEFAULT '', asked_at INTEGER NOT NULL DEFAULT 0, confirmed_at INTEGER NOT NULL DEFAULT 0, left_at INTEGER NOT NULL DEFAULT 0, mail INTEGER NOT NULL DEFAULT 0, sync INTEGER NOT NULL DEFAULT 0, problem TEXT NOT NULL DEFAULT '', UNIQUE (website_id, email))",
    "CREATE INDEX IF NOT EXISTS subscribers_status ON subscribers (website_id, status, id)",
    "CREATE INDEX IF NOT EXISTS subscribers_mail ON subscribers (id) WHERE mail = 1",
    "CREATE INDEX IF NOT EXISTS subscribers_welcome ON subscribers (id) WHERE mail = 2",
    "CREATE INDEX IF NOT EXISTS subscribers_sync ON subscribers (id) WHERE sync = 1",
    "CREATE TABLE IF NOT EXISTS newsletters (id INTEGER PRIMARY KEY, website_id TEXT NOT NULL, subject TEXT NOT NULL, preview TEXT NOT NULL DEFAULT '', blocks TEXT NOT NULL, status TEXT NOT NULL, rev INTEGER NOT NULL DEFAULT 1, updated_at INTEGER NOT NULL, send_at INTEGER NOT NULL DEFAULT 0, sent_at INTEGER NOT NULL DEFAULT 0, people INTEGER NOT NULL DEFAULT 0, broadcast TEXT NOT NULL DEFAULT '', origin TEXT NOT NULL DEFAULT '', held_at INTEGER NOT NULL DEFAULT 0, problem TEXT NOT NULL DEFAULT '', hidden INTEGER NOT NULL DEFAULT 0)",
    "CREATE INDEX IF NOT EXISTS newsletters_website ON newsletters (website_id, id)",
    "CREATE INDEX IF NOT EXISTS newsletters_due ON newsletters (send_at) WHERE status IN ('scheduled', 'sending')",
    "CREATE TABLE IF NOT EXISTS pictures (name TEXT PRIMARY KEY, website_id TEXT NOT NULL, type TEXT NOT NULL, data TEXT NOT NULL) WITHOUT ROWID",
    "CREATE TABLE IF NOT EXISTS activity (id INTEGER PRIMARY KEY, at INTEGER NOT NULL, who TEXT NOT NULL, what TEXT NOT NULL)",
    "CREATE TABLE IF NOT EXISTS attempts (name TEXT PRIMARY KEY, count INTEGER NOT NULL, since INTEGER NOT NULL) WITHOUT ROWID",
  ].map((sql) => db.prepare(sql)));
  // Columns that came later. A database made by an older version gets them here.
  for (const [table, column] of [["newsletters", "hidden INTEGER NOT NULL DEFAULT 0"], ["answers", "caught TEXT NOT NULL DEFAULT ''"]]) {
    const { results } = await db.prepare(`PRAGMA table_info(${table})`).all();
    if (results.some((one) => one.name === column.split(" ")[0])) continue;
    await db.prepare(`ALTER TABLE ${table} ADD COLUMN ${column}`).run().catch((error) => {
      // Another request was a moment faster.
      if (!/duplicate column/i.test(error.message)) throw error;
    });
  }
}

// Settings

export async function loadSetting(db, name) {
  const row = await db.prepare("SELECT data FROM settings WHERE name = ?").bind(name).first();
  return row ? JSON.parse(row.data) : null;
}

export async function saveSetting(db, name, data) {
  await db.prepare("INSERT INTO settings (name, data) VALUES (?1, ?2) ON CONFLICT (name) DO UPDATE SET data = ?2").bind(name, JSON.stringify(data)).run();
}

// Limits

// Counts a try before it's checked, so a burst of them at once can't slip past
// the limit. Returns false once there were too many.
export async function mayTry(db, name, limit, windowMs, now) {
  const cutoff = now - windowMs;
  const existing = await db.prepare("SELECT count FROM attempts WHERE name = ? AND since > ?").bind(name, cutoff).first();
  if (existing?.count >= limit) return false; // No write, so hammering can't use up the daily limit.
  const row = await db.prepare("INSERT INTO attempts (name, count, since) VALUES (?1, 1, ?2) ON CONFLICT (name) DO UPDATE SET count = CASE WHEN since > ?3 THEN count + 1 ELSE 1 END, since = CASE WHEN since > ?3 THEN since ELSE ?2 END RETURNING count")
    .bind(name, now, cutoff).first();
  return row.count <= limit;
}

export const forgetTries = (db, name) => db.prepare("DELETE FROM attempts WHERE name = ?").bind(name).run();

// Websites

const readWebsite = (row) => {
  const saved = JSON.parse(row.data);
  // Options added in a later version get their default.
  return { ...WEBSITE, ...saved, keepDays: { ...WEBSITE.keepDays, ...saved.keepDays }, id: row.id, name: row.name, segment: row.segment, createdAt: row.created_at };
};

export async function loadWebsite(db, id) {
  const row = await db.prepare("SELECT * FROM websites WHERE id = ?").bind(id).first();
  return row && readWebsite(row);
}

export async function loadWebsites(db) {
  const { results } = await db.prepare("SELECT * FROM websites ORDER BY created_at, id").all();
  return results.map(readWebsite);
}

export async function saveWebsite(db, { id, name, segment, createdAt, ...data }) {
  await db.prepare("INSERT INTO websites (id, name, data, created_at) VALUES (?1, ?2, ?3, ?4) ON CONFLICT (id) DO UPDATE SET name = ?2, data = ?3")
    .bind(id, name, JSON.stringify(data), createdAt).run();
}

export async function removeWebsite(db, id) {
  await db.batch([
    ...["forms", "answers", "subscribers", "newsletters", "pictures"].map((table) => db.prepare(`DELETE FROM ${table} WHERE website_id = ?`).bind(id)),
    db.prepare("DELETE FROM websites WHERE id = ?").bind(id),
  ]);
}

// What the page with all websites shows for each.
export async function countAll(db) {
  const [answers, forms, people] = await db.batch([
    db.prepare("SELECT website_id AS id, COUNT(*) AS n FROM answers WHERE done = 0 AND seen = 0 GROUP BY website_id"),
    db.prepare("SELECT website_id AS id, COUNT(*) AS n FROM forms GROUP BY website_id"),
    db.prepare("SELECT website_id AS id, COUNT(*) AS n FROM subscribers WHERE status = 'active' GROUP BY website_id"),
  ]);
  const of = (result) => Object.fromEntries(result.results.map((row) => [row.id, row.n]));
  return { unread: of(answers), forms: of(forms), subscribers: of(people) };
}

// Forms

const readRow = (row) => ({ ...FORM, ...JSON.parse(row.data), id: row.id, websiteId: row.website_id, name: row.name, open: row.open === 1, rev: row.rev });

export async function loadForm(db, id) {
  const row = await db.prepare("SELECT * FROM forms WHERE id = ?").bind(id).first();
  return row && readRow(row);
}

// A form with its website, for the pages that visitors use.
export async function loadFormAndWebsite(db, id) {
  const [form, website] = await db.batch([
    db.prepare("SELECT * FROM forms WHERE id = ?").bind(id),
    db.prepare("SELECT * FROM websites WHERE id = (SELECT website_id FROM forms WHERE id = ?)").bind(id),
  ]);
  if (!form.results[0] || !website.results[0]) return null;
  return { form: readRow(form.results[0]), website: readWebsite(website.results[0]) };
}

export async function loadForms(db, websiteId) {
  const [forms, counts] = await db.batch([
    db.prepare("SELECT * FROM forms WHERE website_id = ? ORDER BY created_at, id").bind(websiteId),
    db.prepare("SELECT form_id, COUNT(*) AS n, MAX(created_at) AS last FROM answers WHERE website_id = ? AND done < 3 GROUP BY form_id").bind(websiteId),
  ]);
  const byForm = new Map(counts.results.map((row) => [row.form_id, row]));
  return forms.results.map((row) => ({ ...readRow(row), count: byForm.get(row.id)?.n ?? 0, last: byForm.get(row.id)?.last ?? 0 }));
}

// Returns the new revision, or null if someone else saved in the meantime.
export async function saveForm(db, { id, websiteId, name, data, rev }, now) {
  if (!rev) {
    await db.prepare("INSERT INTO forms (id, website_id, name, data, created_at) VALUES (?, ?, ?, ?, ?)").bind(id, websiteId, name, JSON.stringify(data), now).run();
    return 1;
  }
  const row = await db.prepare("UPDATE forms SET name = ?, data = ?, rev = rev + 1 WHERE id = ? AND rev = ? RETURNING rev").bind(name, JSON.stringify(data), id, rev).first();
  return row?.rev ?? null;
}

// Answers

// Where an answer is, as stored in its `done` column.
export const AREAS = { inbox: 0, done: 1, archive: 2, spam: 3 };

export const saveAnswer = (db, a) => db.prepare("INSERT INTO answers (code, website_id, form_id, form_name, created_at, email, who, data, words, page, done, caught, moved_at) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12, ?5)")
  .bind(a.code, a.websiteId, a.formId, a.formName, a.at, a.email, a.who, JSON.stringify(a.answers), a.words, a.page, a.isSpam ? AREAS.spam : AREAS.inbox, a.caught).run();

const SHOWN = 50;

// One screen of answers, newest first, and how many match in each area.
export async function findAnswers(db, websiteId, { area, search, form, unread, before }) {
  const where = "website_id = ?1 AND (?2 = '' OR instr(lower(words || ' ' || email || ' ' || code), lower(?2)) > 0) AND (?3 = '' OR form_id = ?3) AND (?4 = 0 OR seen = 0)";
  const filters = [websiteId, search, form, unread ? 1 : 0];
  const [items, counts] = await db.batch([
    db.prepare(`SELECT id, code, created_at, form_name, email, who, substr(words, 1, 240) AS start, problem, seen FROM answers WHERE ${where} AND done = ?5 AND id < ?6 ORDER BY id DESC LIMIT ?7`)
      .bind(...filters, AREAS[area], before || Number.MAX_SAFE_INTEGER, SHOWN + 1),
    db.prepare(`SELECT done, COUNT(*) AS n FROM answers WHERE ${where} GROUP BY done`).bind(...filters),
  ]);
  const shown = items.results.slice(0, SHOWN);
  return {
    items: shown,
    older: items.results.length > SHOWN ? shown.at(-1).id : null,
    counts: Object.fromEntries(Object.entries(AREAS).map(([name, done]) => [name, counts.results.find((row) => row.done === done)?.n ?? 0])),
  };
}

// Subscribers

export const PEOPLE_SHOWN = 100;

export async function findSubscribers(db, websiteId, { status, search, before }) {
  const where = "website_id = ?1 AND (?2 = '' OR instr(lower(email || ' ' || name), lower(?2)) > 0)";
  const [items, counts, waiting] = await db.batch([
    db.prepare(`SELECT * FROM subscribers WHERE ${where} AND (?3 = '' OR status = ?3) AND id < ?4 ORDER BY id DESC LIMIT ?5`).bind(websiteId, search, status, before || Number.MAX_SAFE_INTEGER, PEOPLE_SHOWN + 1),
    db.prepare(`SELECT status, COUNT(*) AS n FROM subscribers WHERE ${where} GROUP BY status`).bind(websiteId, search),
    db.prepare("SELECT COUNT(*) AS n, MAX(problem) AS problem FROM subscribers WHERE website_id = ? AND status = 'active' AND sync = 1").bind(websiteId),
  ]);
  const shown = items.results.slice(0, PEOPLE_SHOWN);
  return {
    items: shown,
    older: items.results.length > PEOPLE_SHOWN ? shown.at(-1).id : null,
    counts: Object.fromEntries(counts.results.map((row) => [row.status, row.n])),
    waiting: waiting.results[0].n,
    waitingProblem: waiting.results[0].problem ?? "",
  };
}

// Pictures. The free plan allows 10 ms of work for each request, and turning a
// photo into text and back only fits in that with the built-in functions.

const MAX_AGE = "public, max-age=31536000, immutable";

export async function savePicture(db, websiteId, { type, bytes }) {
  const name = newToken(12);
  await db.prepare("INSERT INTO pictures (name, website_id, type, data) VALUES (?, ?, ?, ?)").bind(name, websiteId, type, bytes.toBase64()).run();
  return name;
}

export async function servePicture(db, name) {
  const row = await db.prepare("SELECT type, data FROM pictures WHERE name = ?").bind(name).first();
  if (!row) return new Response("Not found", { status: 404 });
  return new Response(Uint8Array.fromBase64(row.data), {
    headers: { "Content-Type": row.type, "Cache-Control": MAX_AGE, "X-Content-Type-Options": "nosniff", "Access-Control-Allow-Origin": "*" },
  });
}

// Activity

const ACTIVITY_KEPT = 200;

export async function logActivity(db, at, who, what) {
  await db.batch([
    db.prepare("INSERT INTO activity (at, who, what) VALUES (?, ?, ?)").bind(at, who, what),
    db.prepare("DELETE FROM activity WHERE id <= (SELECT MAX(id) FROM activity) - ?").bind(ACTIVITY_KEPT),
  ]);
}

// Changes whenever something the manager shows might have. An open tab asks for
// it every few seconds, so it's one small query.
export async function loadVersion(db) {
  const row = await db.prepare(`SELECT
    (SELECT MAX(id) FROM activity) AS activity,
    (SELECT MAX(id) FROM answers) AS answer,
    (SELECT data FROM settings WHERE name = 'changed') AS changed`).first();
  return { version: [row.activity, row.answer, row.changed].join("-") };
}

// For changes that nobody made in the manager, such as someone confirming.
export const markChanged = (db, now) => saveSetting(db, "changed", now);
