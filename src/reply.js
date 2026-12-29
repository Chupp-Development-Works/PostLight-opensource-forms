import { renderNote } from "./email.js";
import { mailProblem, senderOf } from "./resend.js";
import { DAY_MS, mayTry } from "./store.js";
import { isWaiting, waitAfter } from "./subscribers.js";

// The automatic reply to whoever filled in a form. It's tried once: one that
// arrives hours later would only confuse. Returns what went wrong, or null.
export async function sendReply(db, env, resend, website, form, { email, name }, origin, now) {
  // Anyone can type in anyone's address, so nobody gets more than a few a day,
  // and the text never holds what the visitor wrote.
  if (!(await mayTry(db, `reply:${email.toLowerCase()}`, 3, DAY_MS, now))) return null;
  const problem = mailProblem(env, website) ?? (await isWaiting(db, "mail", now));
  if (problem) return problem;
  const result = await resend.call("POST", "/emails", {
    from: senderOf(website), to: [email], ...(website.replyTo && { reply_to: website.replyTo }),
    ...renderNote(website, form.reply, { origin, name, why: `You get this because this address was filled in on a ${website.name} form.` }),
    // Keeps out-of-office messages from answering it.
    headers: { "Auto-Submitted": "auto-replied", "X-Auto-Response-Suppress": "All" },
  });
  if (result.ok) return null;
  if (!result.isTheirs) await waitAfter(db, "mail", result, now);
  return result.problem;
}
