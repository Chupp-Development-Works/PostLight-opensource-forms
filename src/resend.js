const API = "https://api.resend.com";
const TIMEOUT_MS = 10_000;

// Thrown when this run has used up the outside requests it may make. The free
// plan allows 50, and whatever is left is done a minute later.
export class OutOfBudget extends Error {}

export class Resend {
  constructor(env, budget = 40) {
    this.key = env.RESEND_API_KEY ?? "";
    this.api = env.RESEND_API_URL || API; // Only changed by the tests.
    this.left = budget;
  }

  get isSetUp() {
    return this.key.length > 0;
  }

  // Never throws for an answer it doesn't like. `isSure` is false when it can't
  // be known whether Resend did it, such as after a timeout.
  async call(method, path, body) {
    if (this.left <= 0) throw new OutOfBudget();
    this.left--;
    try {
      const response = await fetch(`${this.api}${path}`, {
        method,
        headers: { Authorization: `Bearer ${this.key}`, "User-Agent": "postlight", ...(body && { "Content-Type": "application/json" }) },
        ...(body && { body: JSON.stringify(body) }),
        signal: AbortSignal.timeout(TIMEOUT_MS),
      });
      const data = await response.json().catch(() => ({}));
      if (response.ok) return { ok: true, status: response.status, data };
      const name = data?.name ?? "";
      return { ok: false, status: response.status, isSure: response.status < 500 && response.status !== 429, isQuota: /quota/.test(name), isTheirs: isTheirs(response.status, data?.message), problem: problemOf(response.status, name, data?.message) };
    } catch (error) {
      return { ok: false, status: 0, isSure: false, problem: error?.name === "TimeoutError" ? "Resend took too long to answer." : "Resend couldn't be reached." };
    }
  }
}

// Whether it's about the one person it was for, and not the key, the sender or
// the plan. Those are the same for everyone.
const isTheirs = (status, message = "") => [400, 422].includes(status) && /\bto\b|email|address|recipient/i.test(message) && !/api key|\bfrom\b|reply|domain/i.test(message);

function problemOf(status, name, message) {
  if (name === "restricted_api_key") return "This Resend key can only send email. Make one with full access.";
  if (name === "daily_quota_exceeded") return "Resend's daily limit is used up. It starts again at midnight UTC.";
  if (name === "monthly_quota_exceeded") return "Resend's monthly limit is used up.";
  if (/api key is invalid/i.test(message ?? "") || name === "missing_api_key") return "Resend doesn't accept this key. Check RESEND_API_KEY.";
  if (status === 429) return "Resend is busy. It's tried again in a minute.";
  return message ? `Resend says: ${String(message).slice(0, 300)}` : `Resend answered with an error (${status}).`;
}

export function senderOf(website) {
  const name = (website.senderName || website.name).replace(/[<>"\\\r\n]/g, "");
  // A comma or a dot in a name has to be in quotes, or it splits the address.
  return `${/^[\w ]+$/.test(name) ? name : `"${name}"`} <${website.senderEmail}>`;
}

// What is still missing before a website can send email to visitors, or null.
export function mailProblem(env, website) {
  if (!env.RESEND_API_KEY) return "Add your Resend key to this Worker, as a secret named RESEND_API_KEY.";
  return website.senderEmail ? null : "Choose the address newsletters come from, under Settings.";
}

// The same for newsletters.
export function setupProblem(env, website) {
  const problem = mailProblem(env, website);
  if (problem) return problem;
  if (!website.address) return "Add your postal address, under Settings. The law asks for one in newsletters.";
  return null;
}
