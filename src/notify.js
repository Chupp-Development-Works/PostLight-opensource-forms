import { NAME } from "./brand.js";
import { answerText } from "./config.js";
import { answerEmail, ICON_ID } from "./email.js";
import icon from "./email-icon.png";

const TIMEOUT_MS = 8000;

const DOMAIN = "The From address must be on a domain set up in Cloudflare Email Service.";
const RECIPIENT = "The To address isn't a verified destination address in Cloudflare.";
const EMAIL_PROBLEMS = {
  E_SENDER_NOT_VERIFIED: DOMAIN,
  E_SENDER_DOMAIN_NOT_AVAILABLE: DOMAIN,
  E_SENDER_DOMAIN_NOT_CONFIGURED: DOMAIN,
  E_EMAIL_SENDING_NOT_READY: "Cloudflare is still setting up email for this domain. Try again later.",
  E_RECIPIENT_NOT_ALLOWED: RECIPIENT,
  E_RECIPIENT_PLAN_RESTRICTED: RECIPIENT,
};

async function sendEmail(binding, website, email, replyTo) {
  if (!binding) return "This Worker has no EMAIL binding.";
  try {
    await binding.send({
      from: { name: NAME, email: website.emailFrom },
      to: website.emailTo,
      ...(replyTo && { replyTo }),
      ...email,
      // Sent along with the email, because many mail apps block outside images.
      attachments: [{ content: icon, filename: "postlight.png", type: "image/png", disposition: "inline", contentId: ICON_ID }],
    });
    return null;
  } catch (error) {
    console.error("Email failed", error);
    return EMAIL_PROBLEMS[error?.code] ?? `Cloudflare couldn't send it${error?.code ? ` (${error.code})` : ""}.`;
  }
}

// Slack reads "text" and Discord reads "content". Discord allows 2,000
// characters, and allowed_mentions stops a visitor pinging @everyone.
async function callWebhook(url, { text, ...extra }) {
  try {
    const response = await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ text, content: text.slice(0, 1900), allowed_mentions: { parse: [] }, ...extra }),
      redirect: "manual",
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    await response.body?.cancel();
    return response.ok ? null : `The webhook answered with HTTP ${response.status}.`;
  } catch (error) {
    return error?.name === "TimeoutError" ? "The webhook timed out." : "The webhook couldn't be reached.";
  }
}

// Returns the problems, so an empty list means it all arrived.
export async function forward(env, website, answer, origin) {
  const { code, formName, formId, answers, email, page, at } = answer;
  const text = [`${website.name}: ${formName} (${code})`, "", ...answers.map((a) => `${a.label}: ${answerText(a)}`)].join("\n");
  const problems = await Promise.all([
    website.emailTo && sendEmail(env.EMAIL, website, answerEmail(website, answer, origin), email),
    website.webhook && callWebhook(website.webhook, {
      text,
      answer: { code, website: website.id, form: formId, formName, email, page, sentAt: new Date(at).toISOString(), answers: Object.fromEntries(answers.map((a) => [a.id, a.value])) },
    }),
  ]);
  return problems.filter(Boolean);
}
