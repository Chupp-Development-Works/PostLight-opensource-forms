import { renderNewsletter, sendProblem } from "./email.js";
import { OutOfBudget, senderOf, setupProblem } from "./resend.js";
import { markChanged } from "./store.js";
import { ensureSegment } from "./subscribers.js";

const HOLD_MS = 2 * 60_000;
const WAIT_FOR_SYNC_MS = 30 * 60_000;

export const readRow = (row) => ({ ...row, blocks: JSON.parse(row.blocks) });

const setBack = (db, id, problem) => db.prepare("UPDATE newsletters SET status = 'draft', send_at = 0, broadcast = '', held_at = 0, problem = ? WHERE id = ? AND status = 'sending'").bind(problem, id).run();

// Hands one newsletter to Resend, which sends it to everyone on the list. It
// must never go out twice, so it happens in steps that can each be picked up
// again: first a draft in Resend, then its id is kept, then that draft is sent.
// If an answer is lost, Resend is asked what became of the draft.
export async function deliver(db, env, resend, website, id, now) {
  // Only one run at a time may work on it.
  const held = await db.prepare("UPDATE newsletters SET held_at = ?1 WHERE id = ?2 AND status = 'sending' AND held_at < ?1 - ?3 RETURNING *").bind(now, id, HOLD_MS).first();
  if (!held) return;
  const newsletter = readRow(held);
  const problem = setupProblem(env, website) ?? sendProblem(newsletter);
  if (problem) return setBack(db, id, problem);

  let { broadcast } = newsletter;
  if (broadcast) {
    const known = await resend.call("GET", `/broadcasts/${broadcast}`);
    if (known.ok && known.data.status !== "draft") return finish(db, id, now);
    if (!known.ok && known.status !== 404) return note(db, id, known.problem);
    if (known.status === 404) broadcast = "";
  }
  if (!broadcast) {
    const segment = await ensureSegment(db, resend, website);
    if (!segment.ok) return segment.isSure ? setBack(db, id, segment.problem) : note(db, id, segment.problem);
    const { subject, text, html } = renderNewsletter(website, newsletter, { origin: newsletter.origin, isLive: true });
    const made = await resend.call("POST", "/broadcasts", { segment_id: segment.id, from: senderOf(website), subject, html, text, name: `${website.name}: ${subject}`.slice(0, 200), ...(website.replyTo && { reply_to: website.replyTo }) });
    // An extra draft in Resend does no harm, so this can simply be tried again.
    if (!made.ok) return made.isSure ? setBack(db, id, made.problem) : note(db, id, made.problem);
    broadcast = made.data.id;
    await db.prepare("UPDATE newsletters SET broadcast = ? WHERE id = ?").bind(broadcast, id).run();
  }
  const sent = await resend.call("POST", `/broadcasts/${broadcast}/send`);
  if (sent.ok) return finish(db, id, now);
  return sent.isSure ? setBack(db, id, sent.problem) : note(db, id, sent.problem);
}

const note = (db, id, problem) => db.prepare("UPDATE newsletters SET problem = ? WHERE id = ?").bind(problem, id).run();

const finish = (db, id, now) => db.prepare("UPDATE newsletters SET status = 'sent', sent_at = ?, held_at = 0, problem = '' WHERE id = ? AND status = 'sending'").bind(now, id).run();

// Starts sending: from here on it can't be edited. Returns false if someone else
// was faster.
export async function startSending(db, websiteId, id, from, now) {
  const row = await db.prepare("UPDATE newsletters SET status = 'sending', held_at = 0, problem = '', send_at = ?1, people = (SELECT COUNT(*) FROM subscribers WHERE website_id = ?2 AND status = 'active') WHERE id = ?3 AND website_id = ?2 AND status = ?4 RETURNING id")
    .bind(now, websiteId, id, from).first();
  return Boolean(row);
}

// Every minute: the ones that are due, and the ones that didn't get through.
export async function sendDue(db, env, resend, websites, now) {
  const { results } = await db.prepare("SELECT id, website_id, status, send_at FROM newsletters WHERE status IN ('scheduled', 'sending') AND send_at <= ? ORDER BY send_at LIMIT 5").bind(now).all();
  for (const row of results) {
    const website = websites.find((one) => one.id === row.website_id);
    if (!website) continue;
    if (row.status === "scheduled") {
      // People who joined a moment ago shouldn't miss it, so it waits for Resend
      // to know them, but not forever.
      const waiting = await db.prepare("SELECT COUNT(*) AS n FROM subscribers WHERE website_id = ? AND status = 'active' AND sync = 1").bind(website.id).first();
      if (waiting.n > 0 && now - row.send_at < WAIT_FOR_SYNC_MS) continue;
      if (!(await startSending(db, website.id, row.id, "scheduled", now))) continue;
    }
    try {
      await deliver(db, env, resend, website, row.id, now);
    } catch (error) {
      if (!(error instanceof OutOfBudget)) throw error;
      return;
    }
    await markChanged(db, now);
  }
}
