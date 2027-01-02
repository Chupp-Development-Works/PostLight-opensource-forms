<img src="docs/icon.svg" width="72" height="72" alt="Postlight icon" >

# Postlight

Open source forms and newsletters for your websites. Put a contact form on any website with one line, read the answers in an inbox, let people sign up, and send them newsletters.

It runs as a single Cloudflare Worker with a D1 database and fits in Cloudflare's free plan. One install looks after as many websites as you like, each with its own forms, subscribers and look.

[![Deploy to Cloudflare](https://deploy.workers.cloudflare.com/button)](https://deploy.workers.cloudflare.com/?url=https://github.com/Chupp-Development-Works/PostLight-opensource-forms)

![Adding a question that only shows for catering, a visitor answering it on a bakery's website, the answer in the inbox, and a newsletter going out to 214 people](docs/demo.gif)

## Contents

- [What it does](#what-it-does)
- [Install](#install): [which way to choose](#which-way-to-choose), [first steps](#first-steps)
- [Sign-in](#sign-in): [Cloudflare](#cloudflare), [Google](#google), [Discord](#discord), [people](#people)
- [Forms](#forms): [fields that only show sometimes](#fields-that-only-show-sometimes), [automatic reply](#automatic-reply), [put one on your website](#put-a-form-on-your-website), [match your design](#match-your-design), [your own HTML](#your-own-html), [spam](#spam)
- [Answers](#answers): [by email](#get-new-answers-by-email), [automations](#send-answers-to-an-automation)
- [Subscribers](#subscribers): [welcome email](#welcome-email)
- [Newsletters](#newsletters): [set up](#set-up-newsletters), [write](#write-one), [send](#send-it), [past ones on the web](#past-newsletters-on-the-web)
- [Use your own domain](#use-your-own-domain)
- [Back up and move](#back-up-and-move)
- [Update Postlight](#update-postlight)
- [Troubleshooting](#troubleshooting)
- [Work on it locally](#work-on-it-locally)
- [Limits](#limits)
- [License](#license)

## What it does

- Builds forms with 12 kinds of fields, sorted by drag and drop, with a live view
- Shows a field only after a certain answer, such as "How many people?" after "Catering"
- Puts a form on any website with one script tag, in that website's own font and text color. A plain HTML form works too, with no script at all.
- Gives every form a page of its own, for a link or a QR code
- Collects answers in an inbox with search, filters, and areas for Done, Archive and Spam
- Sends new answers to your email, Discord, Slack or any webhook, and an automatic reply to whoever wrote
- Keeps spam out with a honeypot, a timer, limits per visitor and, if you want, Cloudflare Turnstile. What it catches goes to Spam, so nothing is lost by mistake.
- Signs people up for your newsletter, asks them to confirm by email first, and then welcomes them
- Builds newsletters from headings, text, pictures and buttons, and sends them now or on a schedule
- Puts past newsletters on the web, if you want
- Handles unsubscribing, and never adds someone back who left
- Keeps several websites apart, each with its own name, logo, color and list
- Lets you invite people, who sign in with Cloudflare, Google or Discord
- Saves everything to one file, and puts it back in this copy or another one
- Tells you when there's a newer version

## Install

You need a free [Cloudflare account](https://dash.cloudflare.com/sign-up). For newsletters you also need a free [Resend](https://resend.com) account and a domain. Forms work without either.

### Which way to choose

| | Best for | How you update later |
| --- | --- | --- |
| [From a fork](#from-a-fork) | Most people | Press **Sync fork** on GitHub |
| [One click](#one-click) | Trying it out quickly | Run a few commands |
| [From a terminal](#from-a-terminal) | Working on the code | Run a few commands |

### One click

1. Select the **Deploy to Cloudflare** button at the top of this page.
2. Connect your GitHub or GitLab account. Cloudflare puts your own copy of Postlight there.
3. Enter a password of at least 12 characters for `ADMIN_PASSWORD`. Keep the other defaults.
4. Start the deploy and wait for the build to finish.
5. Open the `workers.dev` address you're given, add `/manage`, and sign in with that password.

Then follow the [first steps](#first-steps).

### From a fork

1. Fork this repository.
2. In the Cloudflare dashboard, open **Workers & Pages** and select **Create application**.
3. Choose **GitHub**, then your fork. Create a Worker, not a Pages project. Pages can't send scheduled newsletters.
4. Leave the build command empty and keep the deploy command as `npx wrangler deploy`.
5. Deploy. Then open the Worker's settings and add a **Secret** named `ADMIN_PASSWORD` with at least 12 characters.
6. Open the Worker's address, add `/manage`, and sign in with that password.

Every push to your main branch then deploys automatically.

### From a terminal

You need Node.js 22.15 or newer.

```sh
git clone https://github.com/Chupp-Development-Works/PostLight-opensource-forms
cd PostLight-opensource-forms
npm install
npx wrangler login
npm run deploy
npx wrangler secret put ADMIN_PASSWORD
```

### First steps

Everything here is done at `/manage`, with no code.

1. **Use your own address first.** [Add a domain](#use-your-own-domain), such as `forms.example.com`. The code you put on your websites has this address in it, so it's best to settle it before you start.
2. **Add a website.** Enter its name and web address. Forms only work on the addresses you list.
3. **Make a form.** Pick a contact form or a newsletter sign-up to start from, and change what you like.
4. **Put it on your website.** Copy the line you're given and [paste it](#put-a-form-on-your-website) where the form should be.
5. **Make it yours.** Under **Settings**, open **Look** and add your logo and color.
6. **Hear about new answers.** [Get them by email](#get-new-answers-by-email) or through a webhook.
7. **Send newsletters.** [Connect Resend](#set-up-newsletters).

![The settings: eight blocks that show what's set, and open when you select them](docs/settings.png)

## Sign-in

You start with one password, the `ADMIN_PASSWORD` secret on the Worker. Whoever has it manages everything, so keep it to yourself.

- After five wrong passwords, an address has to wait 15 minutes.
- You stay signed in for seven days. Changing the password signs out everyone who used it.
- Never put the password in `wrangler.jsonc` or anywhere else in the repository.

To sign in another way, select your account at the bottom of the side panel, then **Sign-in settings**. Each way has a switch. Postlight refuses a change that would lock you out.

### Cloudflare

This uses [Cloudflare Access](https://developers.cloudflare.com/cloudflare-one/), so nobody reaches the manager without signing in to Cloudflare first.

1. In the Cloudflare dashboard, open **Zero Trust**. If you haven't used it before, finish its setup.
2. Go to **Access controls**, then **Applications**, and create a new **Self-hosted** application.
3. For the address, enter Postlight's hostname, with `manage` as the path. Don't leave the path empty, or visitors will have to sign in to use your forms.
4. Add an **Allow** policy that includes **Cloudflare Account Member**, or your own email address.
5. Save, open `/manage`, and sign in through Access and then with your password.
6. Open **Sign-in settings**, switch on **Cloudflare**, select **Use it**, and save.

After that you can switch off **Password**. Everyone your policy allows manages everything, unless you list them under **People** with less.

The application should list only that one address. Don't use the **Protect this Worker behind Access** switch with **All traffic**. It covers the whole Worker, forms included.

### Google

1. Add yourself under **People** first. Google only lets in the people listed there.
2. In the [Google Cloud console](https://console.cloud.google.com/apis/credentials), create an **OAuth client ID** for a **Web application**. If it asks for a consent screen first, fill that in.
3. Copy the redirect address from **Sign-in settings** into **Authorized redirect URIs**.
4. Paste the client ID and secret into **Sign-in settings** and save.

### Discord

1. Add yourself under **People** first, with the email address of your Discord account.
2. In the [Discord Developer Portal](https://discord.com/developers/applications), create an application and open **OAuth2**.
3. Copy the redirect address from **Sign-in settings** into **Redirects**.
4. Paste the client ID and secret into **Sign-in settings** and save.

### People

| They can | What that means |
| --- | --- |
| Work on everything | Read answers, and change forms, subscribers, newsletters and settings, for every website |
| Manage everything | The same, plus add people, change how you sign in, download everything and remove websites |

Removing someone signs them out right away.

## Forms

On the **Forms** tab, select **New form**. Each field is a row that opens when you select it, and the view on the right follows as you type.

![The form editor, with the form as visitors see it on the right](docs/forms.png)

- **Fields.** Name, email, short and long text, phone, web address, number, date, dropdown, choose one, choose several, and a checkbox. Drag one by its dots to move it, or focus the dots and use the arrow keys.
- **Newsletter.** Off, a checkbox people can tick, or a form that's only for signing up. People always [confirm by email](#subscribers).
- **After sending.** Show a message, or send people to a page of yours.
- **Email them to,** under **Answers.** Sends this form's answers to an address of its own, such as one for orders and one for questions.
- **Takes answers.** Switch it off to close the form. It disappears from your website.
- **Make a copy,** under **More.** For a form that's almost the same. The copy is closed until you switch it on.

Changes reach your website within a minute. You don't have to paste anything again.

### Fields that only show sometimes

Tick **Only show it sometimes** on a field, then choose a dropdown, choice or checkbox above it and the answers that make it show. You can try it in the live view.

- A field can depend on one that only shows sometimes itself.
- If someone fills in a field and then changes the answer it depends on, what they wrote there isn't sent.
- When you reword an answer, the fields that wait for it keep up.

### Automatic reply

Under **Answers**, switch on **Send an automatic reply** to write back to everyone who fills in the form. It needs an email field, and [Resend](#set-up-newsletters).

It holds only what you wrote, plus their first name if you like. What visitors type is never in it, so nobody can use your form to send their own text to a stranger. One address gets at most three a day.

### Put a form on your website

Open the form, select **Put on website**, and copy the line. It looks like this:

```html
<script src="https://forms.example.com/form.js" data-form="0a1b2c3d4e" async></script>
```

Paste it into your page where the form should be. In a website builder, use a block for custom code or HTML.

To put the form in an element you already have, add `data-into` with a CSS selector:

```html
<div id="contact"></div>
<script src="https://forms.example.com/form.js" data-form="0a1b2c3d4e" data-into="#contact" async></script>
```

If your website sends a Content Security Policy, allow your Postlight address in `script-src` and `connect-src`, and `'unsafe-inline'` in `style-src`.

### Match your design

The form takes the font and text color of the page around it. Set any of these in your CSS for the rest:

```css
:root {
  --postlight-accent: #7a3b10;      /* the button */
  --postlight-button-text: #ffffff;
  --postlight-radius: 0;
  --postlight-line: #c9b8a4;        /* borders */
  --postlight-field: #ffffff;       /* background of the fields */
  --postlight-problem: #b3261e;     /* messages about mistakes */
}
```

When someone sends the form, the page gets a `postlight:sent` event, for example for analytics:

```js
document.addEventListener("postlight:sent", (event) => console.log(event.detail.form));
```

### Your own HTML

For full control, copy the plain HTML under **Your own HTML**. It works without any script. Change whatever you like, as long as each `name` stays the same and the hidden field stays in.

If your website sends the header `Referrer-Policy: no-referrer`, browsers hide where the form came from, and Postlight can't accept it. Use the script instead, or a policy such as `strict-origin-when-cross-origin`.

### Spam

Every form has a honeypot: a field called "subject" that people don't see. Bots fill it in and give themselves away. So does anyone who answers within two seconds.

Those answers go to **Spam**, are never sent on, and are deleted after 30 days. Open one to see what gave it away. If it's real, select **Not spam**.

Newsletters are covered the same way. Sign-up forms have the hidden field too, and a bot that's caught isn't signed up. The pages to confirm and to unsubscribe have it as well, and don't count a button that's pressed within a second. That stops most virus scanners that open the links in an email and press what they find.

A visitor can send 10 answers in 15 minutes, and a website takes 500 a day.

If that isn't enough, add [Turnstile](https://www.cloudflare.com/application-services/products/turnstile/), Cloudflare's free check:

1. In the Cloudflare dashboard, open **Turnstile** and add a widget. List your website's addresses, and Postlight's own.
2. Copy both keys into **Settings**, **Spam**, and save.

With Turnstile, a visitor can send 40 answers in 15 minutes, which helps when a whole school or office shares one address.

## Answers

Answers arrive in the **Inbox**, and open next to the list. Each has a code, such as `7K4M2QXD`, that you can search for. Move the ones you've dealt with to **Done**, and the ones you want to hold on to to **Archive**. **Reply** opens your mail app.

**Download** saves them as a CSV file for a spreadsheet, for one form or all of them.

To delete old answers automatically, choose how long to keep them under **Settings**, **Old answers**.

### Get new answers by email

Postlight sends through your own Cloudflare account, to your own inbox. There's no email password or API key to add. Sending to addresses you've verified is free on every Cloudflare plan.

You need a domain on your Cloudflare account. A `workers.dev` address can't send email.

> [!WARNING]
> **Does this domain already receive email,** for example through Google Workspace, Microsoft 365 or your web host? Don't turn on Email Routing for it. Email Routing takes over the domain's incoming mail, and your current mailboxes would stop receiving. Use another domain, look into [a subdomain](https://developers.cloudflare.com/email-service/configuration/subdomains/), or [use a webhook](#send-answers-to-an-automation).

1. In the Cloudflare dashboard, go to **Compute**, **Email Service**, then **Email Routing**. Select **Onboard Domain** and choose your domain. Cloudflare adds the DNS records for you.
2. Still under Email Routing, add the address where you read your mail as a **destination address**. Cloudflare emails you a link. Open it to verify the address.
3. In Postlight, open **Settings**, then **New answers**. Enter the address you verified under **Email to**, and any address on the domain from step 1 under **Email from**. It doesn't need a mailbox.
4. Select **Save and send a test**, then check your inbox and your spam folder.

Replying to the email goes straight to the person who filled in the form. Answers are always saved first, so one that fails to send isn't lost. It's marked "Not all sent", with the reason.

### Send answers to an automation

Paste a webhook address from Discord, Slack, Zapier, Make, n8n or your own server into **Settings**, **New answers**. Postlight sends it JSON:

```json
{
  "text": "My website: Contact (7K4M2QXD)\n\nName: Ana\nEmail: ana@example.com",
  "content": "the same text, for Discord",
  "answer": {
    "code": "7K4M2QXD",
    "website": "my-website",
    "form": "0a1b2c3d4e",
    "formName": "Contact",
    "email": "ana@example.com",
    "page": "https://example.com/contact",
    "sentAt": "2026-12-29T15:04:05.000Z",
    "answers": { "name": "Ana", "email": "ana@example.com" }
  }
}
```

## Subscribers

Someone who signs up gets an email with a link. The link opens a page with a button, and only pressing the button puts them on the list. That way nobody can sign up a stranger, and mail apps that open links by themselves don't confirm anything.

- A link works for 7 days. People who don't confirm are forgotten after 14.
- One address gets at most three of these emails a day, whatever a bot does with your form.
- The form gives the same reply whether or not someone is on the list already.

**Add people** takes a list you have, typed in or as a CSV file from another service. They're added right away, so only add people who agreed to it. Anyone marked as unsubscribed in the file is left out, and so is anyone who left here before.

**Download** saves everyone with the dates they signed up and confirmed.

### Welcome email

Under **Settings**, **Welcome email**, switch on **Welcome new subscribers by email**. It goes out once, right after someone confirms. People you add yourself don't get it.

## Newsletters

### Set up newsletters

Cloudflare's own email service doesn't allow newsletters, so they go out through [Resend](https://resend.com). Postlight keeps your list and tells Resend about it. As of December 2026, Resend's free plan covers 1,000 subscribers, newsletters for 3 websites, and 100 single emails a day. Those are the ones to confirm, welcome emails, automatic replies and tests.

1. Create a Resend account and [add your domain](https://resend.com/domains). Resend shows you a few DNS records. If the domain is on Cloudflare, it can add them for you.
2. Under **API Keys** in Resend, create a key with **Full access**. A key that can only send isn't enough, because Postlight also keeps your list there.
3. Add it to the Worker as a **Secret** named `RESEND_API_KEY`. In a terminal: `npx wrangler secret put RESEND_API_KEY`
4. In Postlight, open **Settings**, then **Newsletters**. Enter the address they come from, on the domain from step 1, and your postal address.
5. Enter your own address under **Send a test to** and select **Save and send a test**.

The postal address appears at the bottom of every newsletter. The law in the US asks for one in this kind of email, and so do many other countries. A PO box is fine.

People who signed up before you did this get their email with the link once it's set up.

### Write one

On the **Newsletters** tab, select **New newsletter**. Add blocks and drag them into order.

![The newsletter editor](docs/newsletters.png)

In a text block, the buttons above it add bold, italic, links and lists. **Name** adds the reader's first name: `{{name|there}}` becomes "Ana", or "there" if you don't know it.

Big photos are made smaller before they're uploaded, so you can use one straight from your phone.

### Send it

Select **Save and go to sending**. Send yourself a test first. Then send it now, or pick a day and time.

Postlight never sends a newsletter twice, even if the connection to Resend drops halfway. It asks Resend what happened before it tries again.

Every newsletter has an unsubscribe link, which Resend handles. Within about an hour, whoever used it shows up under **Unsubscribed** here too. To see who opened a newsletter, follow the link to Resend on its page.

> [!NOTE]
> Resend's link unsubscribes someone from everything you send through that Resend account. If a person reads newsletters from two of your websites and leaves one, they leave both. They can sign up again at any time.

### Past newsletters on the web

Under **Settings**, **Past newsletters**, switch on **Put past newsletters on the web**. They get a page of their own, such as `https://forms.example.com/news/my-website`, and each email links to its page there.

This includes the ones you've already sent. To keep one private, open it and select **Leave it off**. You can do that before sending it too. Search engines can find these pages. Your postal address isn't on them.

## Use your own domain

The domain must be on your Cloudflare account. Open the Worker in the dashboard, go to its domain settings, and add a custom domain such as `forms.example.com`.

If you use Cloudflare login, protect `/manage` on the new address too. If you use Google or Discord, change the address in **Sign-in settings**, and the redirect address on their side.

Forms you've already put on websites keep using the old address, so leave that one in place or replace the line.

## Back up and move

To save everything, select your account, then **Download everything**. You get one file with all websites, forms, answers, subscribers, newsletters and pictures. It holds personal data, so keep it somewhere safe. Your keys, your passwords and the people you invited aren't in it.

To put it back, open a copy of Postlight with no websites in it and drop the file on the first page. That also works for moving to another Cloudflare account.

- Newsletters that were scheduled come back as drafts, so nothing goes out twice.
- If you use Turnstile, enter its keys again under **Settings**, **Spam**.
- If the copy has no Resend key yet, or one from another account, everyone is added to a new list in Resend. Set `RESEND_API_KEY` first to keep using the list you have.
- Whoever unsubscribed after you made the file may be on the list again. Use a fresh one.
- On a new address, paste your forms again.

## Update Postlight

Copies don't update themselves. When there's a newer version, a yellow button appears in the side panel. To check at any time, select your account, then **Check for updates**. You see what's new in each version. Postlight reads the list from this repository on GitHub and sends nothing about you.

Everything you've made is in the database, so an update doesn't touch it. To be safe, [make a backup](#back-up-and-move) first.

- **From a fork:** open your copy on GitHub, select **Sync fork**, then **Update branch**. Cloudflare then deploys it.
- **From the one-click button or a terminal:** your copy isn't a fork, so it has no **Sync fork** button. Clone your repository and run these commands in it.

The first time, this takes over everything except `wrangler.jsonc`, which has your database id:

```sh
git remote add postlight https://github.com/Chupp-Development-Works/PostLight-opensource-forms
git fetch postlight
git merge postlight/main --allow-unrelated-histories -X theirs --no-commit
git checkout HEAD -- wrangler.jsonc
git commit -m "Update Postlight"
git push
```

After that, an update is only this:

```sh
git fetch postlight
git merge postlight/main
git push
```

If you installed from a terminal without Cloudflare's builds, finish with `npm run deploy`. If Git reports a conflict in `wrangler.jsonc`, keep your own Worker name and database id.

## Troubleshooting

| Problem | What to do |
| --- | --- |
| "This form isn't set up for ... yet" | Add that address under **Settings**, **Website**. For a preview address, use a pattern such as `*.my-site.pages.dev`. |
| The form doesn't appear on the website | Open the browser's console. A line starting with `Postlight:` says why. If it's about a Content Security Policy, see [Put a form on your website](#put-a-form-on-your-website). |
| Visitors have to sign in to use a form | The Access application covers more than the manager. Set its path to `manage`, and remove its other addresses. |
| An answer says "Not all sent" | The email, the webhook or the automatic reply didn't go out. Open the answer to see which, and why. |
| The test email says it was sent but never arrives | Check your spam folder, then the log in Cloudflare or Resend. |
| People don't get the email to confirm | Look at **Waiting to confirm** on the **Subscribers** tab. If Resend refused it, the reason is there. |
| "This Resend key can only send email" | Create a new key with **Full access** and replace `RESEND_API_KEY`. |
| Resend says a segment can't be made | Each website with subscribers uses one. The free plan has 3. Remove one in Resend, or upgrade there. |
| A newsletter stays on "Sending" | Postlight tries again every few minutes. The reason is shown on its page. |
| Nobody can sign in any more | Run `npx wrangler d1 execute postlight --remote --command "DELETE FROM settings WHERE name = 'sign-in'"`. That brings back the password and clears the list of people. |
| The build fails with a permissions error for D1 | Give the build's API token D1 edit access, or deploy once from a terminal. |

## Work on it locally

```sh
cp .dev.vars.example .dev.vars   # then add a password for /manage
npm install
npm test
npm run dev
curl "http://localhost:8787/cdn-cgi/handler/scheduled?cron=*+*+*+*+*"   # do what happens every minute
```

Add `localhost` to a website's addresses to try its forms on your own computer.

## Limits

- **50 websites,** with 50 forms each and 30 fields in a form.
- **No file uploads** in forms yet.
- **New subscribers reach Resend at about 15 a minute,** because the free plan allows 50 outside requests per run. A list of 1,000 people takes a little over an hour. A scheduled newsletter waits up to 30 minutes for the last ones.
- **Requests.** The free plan has 100,000 a day. A form on your website uses up to two each time a page loads, sending it uses one, and an open manager tab asks for news every 8 seconds while it's in view.
- **Pictures in newsletters** can be up to 1 MB each, and are kept in the database.
- **Everyone you invite sees every website.** To keep people apart, run a second copy.

## License

Postlight is open source under the [GNU Affero General Public License, version 3](LICENSE).

- **You can** use it, change it and share it for free.
- **If you change it and other people use your version,** even only over the internet, you have to offer them the source code of that version under the same license.
- **If those terms don't work for your company,** [ask about a separate license](https://github.com/Chupp-Development-Works/PostLight-opensource-forms/issues).

This is a summary. The license itself is what counts.

The Postlight name and icon aren't included. See [BRAND.md](BRAND.md). The font is Hanken Grotesk, under the [SIL Open Font License](src/fonts/OFL.txt). The logos of Cloudflare, Google and Discord belong to them, and Postlight isn't affiliated with or endorsed by them or by Resend.
