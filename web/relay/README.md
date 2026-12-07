# Emmanuel's message relay

The app's "Napisz do autora" form and its "Discord for supporters" invite request post here. The relay sends each
message to two places: an embed in a private Discord channel, and an e-mail to the author. If the sender left an
address, the e-mail's Reply goes straight to them.

The app is a static site, so it cannot hold the Discord webhook or the e-mail key: anyone who reads its code could
post, edit or delete through a webhook. Both keys live here, as the Worker's secrets. Design: `DESIGN.md` §21.

Everything below runs on free plans: Cloudflare Workers (100,000 requests a day), Resend (100 e-mails a day, 3,000 a
month) and Discord webhooks.

## 1. Discord: the feedback channel and its webhook

1. In your Discord server, create a private text channel, for example `#feedback` (only you and moderators can see it).
2. Open the channel's settings: **Integrations → Webhooks → New Webhook**, name it "Emmanuel", then **Copy Webhook URL**.
3. Optional: a second private channel, for example `#zaproszenia`, with its own webhook, so invite requests are kept
   apart from feedback. Without it they go to the first channel.

## 2. Resend: the e-mail

1. Sign up at resend.com with the address where you want the messages.
2. **API Keys → Create API Key**, with the "Sending access" permission. Copy the key.

Without a verified domain, Resend sends from `onboarding@resend.dev` and delivers only to your own account's address.
That is all the relay needs. Later, with a domain of your own, verify it in Resend and change `MAIL_FROM` in
`wrangler.toml`.

## 3. Cloudflare: deploy the Worker

The quickest way: copy `.env.example` to `.env` (git-ignored), fill in the values, and upload them all at once:

```bash
cd web/relay
npx wrangler@4 login
cp .env.example .env       # then fill in .env
npx wrangler@4 secret bulk .env
npx wrangler@4 deploy
```

Or one at a time, pasting each value when asked:

```bash
cd web/relay
npx wrangler@4 login
npx wrangler@4 secret put DISCORD_WEBHOOK_URL        # paste the webhook URL from step 1
npx wrangler@4 secret put RESEND_API_KEY             # paste the key from step 2
npx wrangler@4 secret put MAIL_TO                    # your address (the Resend account's)
npx wrangler@4 secret put DISCORD_ACCESS_WEBHOOK_URL # optional: the second webhook from step 1
npx wrangler@4 deploy
```

`deploy` prints the address, for example `https://emmanuel-relay.<your-subdomain>.workers.dev`. To check that it is
up, open that address in a browser. It should answer `Emmanuel relay: POST /feedback`.

## 4. The app: turn it on

On GitHub, open the repository's **Settings → Secrets and variables → Actions → Variables** and add:

| Variable | Value |
|---|---|
| `RELAY_URL` | `https://emmanuel-relay.<your-subdomain>.workers.dev/feedback` |
| `DISCORD_SUPPORTERS` | `1`, once step 5 is done |

Then run the deploy workflow again (or push). The build reads these variables: `RELAY_URL` turns on "Napisz
wiadomość" and adds the relay to the page's Content-Security-Policy; `DISCORD_SUPPORTERS` shows the supporters'
Discord.

## 5. The supporters' Discord

The payment is the gate: the invite is never shown in the app.

1. In the server, create the supporters' channels, then **Invite People → Edit invite link**: expire after *Never*,
   max uses *No limit*. Copy the link.
2. Paste it into the thank-you message shown after a payment:
   - **buycoffee.to** (Polish players): the creator panel's thank-you message (podziękowanie po wpłacie);
   - **Buy Me a Coffee** (everyone else): the thank-you message for supporters.
   For example: "Dziękuję! Zaproszenie na Discord wspierających Emmanuela: https://discord.gg/…".
3. If someone supported you but lost the link, they can ask for it in the app. The request comes to Discord and to
   your e-mail with the name or e-mail they paid with. Check it against your payments and reply to the e-mail with the
   invite.

If the link spreads, create a new one in Discord, revoke the old one and update both thank-you messages.

### What is set up now (2026-12-07)

- **The server**: "Emmanuel – wspierający", channel `#ogólny`, its own server (Teleo has another). The invite never
  expires and has no use limit. It is not written here on purpose: this repository is public, and the payment is the
  gate.
- **The coffee jars are shared** with Teleo, GYM TRACKER and the author's other apps (`buycoffee.to/uriel`,
  `buymeacoffee.com/atd_uriel`). So one thank-you carries both invites, Teleo's and Emmanuel's, and its first line
  names no app: whoever pays for any of them reads it.
- **buycoffee.to**: *Podziękowania → Kreator podziękowań* holds two templates, "Discord Teleo i Emmanuel" (one-time)
  and "Discord Teleo i Emmanuel (subskrypcja)" (recurring). *Ustawienia wysyłki* assigns the first to all four
  one-time ranges (5–1500 PLN) and the second to all five subscription tiers. A range or tier added later starts on
  the default template, so assign it too. buycoffee.to sends the thank-you by e-mail after the payment.
- **Buy Me a Coffee**: *Supporters → Settings → Thank you message*, shown after the payment and in the receipt
  e-mail.
- **Replacing a leaked link** means editing those three texts (two templates and the BMC message). The app does not
  change.

Links that open the app's forms directly, for the server's welcome text or an e-mail:

- `https://aleksanderdudek.github.io/Emmanuel-brain-bluetooth-integration/#napisz`: the message form;
- `https://aleksanderdudek.github.io/Emmanuel-brain-bluetooth-integration/#napisz/discord`: the invite request.

If the app ever moves to another address, add it to `ALLOWED_ORIGINS` in `wrangler.toml` and deploy the Worker again;
the relay refuses every other page.

## Limits and privacy

- A message can be up to 2,000 characters. Technical details (version, language, screen, band) are attached only if
  the sender ticks the box, and they see what is sent first.
- Five messages a minute from one address, twenty a minute from everyone together. A form filled in under 2.5
  seconds, or with the hidden field filled, is dropped as a bot, and the bot is told it was sent.
- The form and these limits stop casual spam, not a determined attacker with many addresses. If that ever happens,
  the Discord embed still arrives when the e-mail quota runs out; the next step would be Cloudflare Turnstile.
- Nothing is stored: the relay forwards and forgets. Discord never pings anyone from a message.
- Tests: `npx vitest run test/relay.test.ts` (in `web/`).
