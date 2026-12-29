import { NAME } from "./brand.js";
import { isEmail } from "./config.js";
import { DAY_MS, loadSetting, newToken, saveSetting } from "./store.js";

export const MIN_PASSWORD = 12;
const SESSION = "postlight_session";
const STATE = "postlight_state";
const SESSION_MS = 7 * DAY_MS;
const TIMEOUT_MS = 15_000;

// Where people are sent to sign in, and where Postlight asks who they are.
const PROVIDERS = {
  google: {
    scope: "openid email profile",
    authorize: "https://accounts.google.com/o/oauth2/v2/auth", token: "https://oauth2.googleapis.com/token", user: "https://openidconnect.googleapis.com/v1/userinfo",
    read: (user) => ({ email: user.email_verified && user.email, name: user.name }),
  },
  discord: {
    scope: "identify email",
    authorize: "https://discord.com/oauth2/authorize", token: "https://discord.com/api/oauth2/token", user: "https://discord.com/api/users/@me",
    read: (user) => ({ email: user.verified && user.email, name: user.global_name || user.username }),
  },
};
export const isProvider = (name) => Object.hasOwn(PROVIDERS, name);
export const WAYS = { access: "Cloudflare", google: "Google", discord: "Discord", password: "the password" };

const encoder = new TextEncoder();
const hmacKey = (secret) => crypto.subtle.importKey("raw", encoder.encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign", "verify"]);
const toHex = (buffer) => [...new Uint8Array(buffer)].map((byte) => byte.toString(16).padStart(2, "0")).join("");
const fromHex = (hex) => new Uint8Array((hex.match(/../g) ?? []).map((byte) => parseInt(byte, 16)));
const sign = async (secret, text) => toHex(await crypto.subtle.sign("HMAC", await hmacKey(secret), encoder.encode(text)));
// crypto.subtle.verify compares in constant time, which === does not.
const verify = async (secret, signature, text) => crypto.subtle.verify("HMAC", await hmacKey(secret), fromHex(signature), encoder.encode(text));

const toBase64 = (text) => btoa(String.fromCharCode(...encoder.encode(text))).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
const fromBase64 = (text) => new TextDecoder().decode(Uint8Array.from(atob(text.replace(/-/g, "+").replace(/_/g, "/")), (c) => c.charCodeAt(0)));

const readCookie = (request, name) => new RegExp(`(?:^|;\\s*)${name}=([^;]*)`).exec(request.headers.get("Cookie") ?? "")?.[1] ?? "";

// Who may open the manager. The choices are made there and kept in the database.
// The password is a secret on the Worker, and is where a new install starts from.
export class Auth {
  constructor({ db, config, key, password = "", access, url, endpoints = {} }) {
    this.db = db;
    this.config = { people: [], url: "", passwordOff: false, ...config };
    this.key = key;
    this.password = password;
    this.access = access;
    this.url = url;
    this.providers = Object.fromEntries(Object.entries(PROVIDERS).map(([name, one]) => [name, { ...one, ...endpoints[name] }]));
  }

  static async load({ db, ...rest }) {
    const config = await loadSetting(db, "sign-in");
    let key = await loadSetting(db, "session-key");
    if (!key) {
      // Two first requests at once must end up with the same key.
      await db.prepare("INSERT OR IGNORE INTO settings (name, data) VALUES ('session-key', ?)").bind(JSON.stringify(newToken(32))).run();
      key = await loadSetting(db, "session-key");
    }
    return new Auth({ db, config, key, ...rest });
  }

  methods(config = this.config) {
    const ready = (one) => Boolean(config.url && config.people.length && one?.id && one.secret);
    return {
      access: Boolean(config.access?.aud),
      google: ready(config.google),
      discord: ready(config.discord),
      password: !config.passwordOff && this.password.length >= MIN_PASSWORD,
    };
  }

  isSetUp() {
    return Object.values(this.methods()).some(Boolean);
  }

  find(email, config = this.config) {
    const address = String(email ?? "").toLowerCase();
    return (address && config.people.find((one) => one.email === address)) || null;
  }

  // Changes with the password, so an old one's sessions end.
  passwordMark() {
    return sign(this.key, `password:${this.password}`);
  }

  async valid(person, config = this.config) {
    if (!person || !this.methods(config)[person.method]) return false;
    if (person.method === "password") return person.mark === (await this.passwordMark());
    // Cloudflare sets ctx.access only on requests that Access has let through.
    // Matching the audience ties it to the one application the owner chose, so
    // people let in by some other policy on the account aren't.
    if (person.method === "access") return person.aud === config.access.aud;
    return Boolean(this.find(person.email, config));
  }

  // Whether someone may change who gets in, and delete a website. The password
  // can, and so can everyone Cloudflare lets in, unless the list says otherwise.
  manages(person, config = this.config) {
    if (person.method === "password") return true;
    const known = this.find(person.email, config);
    return known ? known.manages === true : person.method === "access";
  }

  // Who's asking

  async fromAccess() {
    if (!this.access?.aud) return null;
    let identity;
    try {
      identity = await this.access.getIdentity();
    } catch {} // Only used to tell who it is. The audience is what counts.
    return { method: "access", aud: this.access.aud, email: String(identity?.email ?? "").toLowerCase(), name: String(identity?.name ?? "").slice(0, 80) };
  }

  async fromSession(request) {
    const [body, signature] = readCookie(request, SESSION).split(".");
    if (!body || !/^[0-9a-f]{64}$/.test(signature ?? "") || !(await verify(this.key, signature, body))) return null;
    const { until, ...person } = JSON.parse(fromBase64(body));
    return until > Date.now() ? person : null;
  }

  async who(request) {
    if (this.config.access) {
      const person = await this.fromAccess();
      if (await this.valid(person)) return person;
    }
    const person = await this.fromSession(request);
    return (await this.valid(person)) ? person : null;
  }

  // Cookies

  cookie(name, value, seconds, path = "/manage") {
    return `${name}=${value}; Path=${path}; HttpOnly; SameSite=Lax; Max-Age=${seconds}${this.url.protocol === "https:" ? "; Secure" : ""}`;
  }

  async startSession(person) {
    const body = toBase64(JSON.stringify({ ...person, until: Date.now() + SESSION_MS }));
    return this.cookie(SESSION, `${body}.${await sign(this.key, body)}`, SESSION_MS / 1000);
  }

  endSession() {
    return this.cookie(SESSION, "", 0);
  }

  // Signing in

  async passwordMatches(given) {
    return given.length > 0 && this.methods().password && verify(this.password, await sign(given, "login"), "login");
  }

  async passwordPerson() {
    return { method: "password", mark: await this.passwordMark() };
  }

  callback(name) {
    return `${this.config.url}/manage/sign-in/${name}/callback`;
  }

  // Where a sign-in with Google or Discord starts.
  begin(name) {
    if (!this.methods()[name]) return { to: "/manage?problem=off" };
    // The cookie below has to be set on the address people come back to.
    if (new URL(this.config.url).host !== this.url.host) return { to: `${this.config.url}/manage/sign-in/${name}` };
    const provider = this.providers[name];
    const state = newToken(24);
    const query = new URLSearchParams({ client_id: this.config[name].id, redirect_uri: this.callback(name), response_type: "code", scope: provider.scope, state, ...(name === "google" && { prompt: "select_account" }) });
    return { to: `${provider.authorize}?${query}`, cookies: [this.cookie(STATE, `${name}-${state}`, 600, "/manage/sign-in")] };
  }

  // Someone comes back from Google or Discord.
  async finish(request, name) {
    const clear = this.cookie(STATE, "", 0, "/manage/sign-in");
    const problem = (code) => ({ to: `/manage?problem=${code}`, cookies: [clear] });
    if (!this.methods()[name]) return problem("off");
    const query = this.url.searchParams;
    const state = query.get("state") ?? "";
    if (!state || readCookie(request, STATE) !== `${name}-${state}`) return problem("expired");
    if (!query.get("code")) return problem("cancelled");
    const provider = this.providers[name];
    const { id, secret } = this.config[name];
    let user;
    try {
      const body = new URLSearchParams({ client_id: id, client_secret: secret, code: query.get("code"), grant_type: "authorization_code", redirect_uri: this.callback(name) });
      const answer = await fetch(provider.token, { method: "POST", body, headers: { Accept: "application/json" }, signal: AbortSignal.timeout(TIMEOUT_MS) });
      const { access_token: token } = await answer.json();
      if (!answer.ok || !token) return problem("refused");
      const reply = await fetch(provider.user, { headers: { Authorization: `Bearer ${token}` }, signal: AbortSignal.timeout(TIMEOUT_MS) });
      if (!reply.ok) return problem("refused");
      user = provider.read(await reply.json());
    } catch {
      return problem("unreachable");
    }
    const person = { method: name, email: String(user.email || "").toLowerCase(), name: String(user.name ?? "").slice(0, 80) };
    if (!person.email || !(await this.valid(person))) return problem("not_allowed");
    return { to: "/manage", cookies: [clear, await this.startSession(person)] };
  }

  // People. These return a message for whoever is changing it, or null.

  async save(next) {
    await saveSetting(this.db, "sign-in", next);
    this.config = next;
    return null;
  }

  async addPerson({ email, manages }) {
    const address = email.trim().toLowerCase();
    if (!isEmail(address)) return "That isn't an email address.";
    if (this.find(address)) return `${address} is on the list already.`;
    return this.save({ ...this.config, people: [...this.config.people, { email: address, manages }] });
  }

  async changePerson(person, email, manages) {
    if (!this.find(email)) return "That person isn't on the list any more.";
    if (email === person.email) return "You can't change what you may do yourself. Ask someone else who manages this.";
    return this.save({ ...this.config, people: this.config.people.map((one) => (one.email === email ? { ...one, manages } : one)) });
  }

  async removePerson(person, email) {
    if (!this.find(email)) return "That person isn't on the list any more.";
    if (email === person.email) return "You can't take yourself off the list. Ask someone else who manages this.";
    const next = { ...this.config, people: this.config.people.filter((one) => one.email !== email) };
    if (!Object.values(this.methods(next)).some(Boolean)) return "Nobody could sign in any more after this.";
    return this.save(next);
  }

  // Refuses a change that would lock out whoever makes it.
  async change(person, given) {
    const next = { ...this.config };
    let address = null;
    if (given.url) {
      const url = /^https?:\/\//i.test(given.url) ? given.url : `https://${given.url}`;
      if (!URL.canParse(url)) return "The address people open isn't a web address, such as https://forms.example.com.";
      address = new URL(url);
      if (address.protocol !== "https:" && address.hostname !== "localhost") return "The address people open has to start with https://. Google and Discord ask for that.";
    }
    next.url = address?.origin ?? "";

    for (const name of Object.keys(PROVIDERS)) {
      const { on, id, secret } = given[name];
      if (!on) {
        delete next[name];
        continue;
      }
      next[name] = { id, secret: secret || this.config[name]?.secret || "" };
      if (!next[name].id || !next[name].secret) return `${WAYS[name]} needs both its client ID and its client secret.`;
      if (!next.url) return `${WAYS[name]} needs the address people open ${NAME} at.`;
      if (!next.people.length) return `Add the people who may sign in with ${WAYS[name]} first, under People. Without them, nobody can.`;
    }

    if (given.access.on) {
      const aud = given.access.aud.toLowerCase();
      if (!/^[0-9a-f]{64}$/.test(aud)) return "The application's AUD tag has 64 letters and numbers.";
      next.access = { aud };
    } else delete next.access;

    if (given.password.on && this.password.length < MIN_PASSWORD) return `Add a secret named ADMIN_PASSWORD with at least ${MIN_PASSWORD} characters to this Worker first.`;
    next.passwordOff = !given.password.on;

    if (!Object.values(this.methods(next)).some(Boolean)) return "Switch on a way to sign in.";
    if (!(await this.valid(person, next)) && !(await this.valid(await this.fromAccess(), next))) {
      return `Sign out and sign in another way first. Then you can switch off ${WAYS[person.method]} without locking yourself out.`;
    }
    return this.save(next);
  }
}
