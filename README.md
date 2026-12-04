# Knight XMD

Knight XMD is a Node.js WhatsApp bot built with Express and the Baileys socket library. This fork uses the Lord Knight branding and pairing page.

This repository contains the extracted, sanitized source files. It does not include a live `.env`, WhatsApp session/auth data, generated credentials, dependencies, or Git history.

## Run locally

Use Node.js 22.x, as declared in `package.json`. Copy `.env.example` to `.env`, set the values appropriate for your deployment, then install dependencies and start the server:

```sh
cp .env.example .env
npm install
npm start
```

The pairing page is public and does not ask for an access key. Request a code only for your own WhatsApp number, including the country code, and enter it promptly under **Linked devices → Link with phone number**. The app keeps a pairing attempt open for up to five minutes and displays a countdown; WhatsApp controls the code's server-side validity and may reject or close it earlier. The backend reads the current WhatsApp Web revision from WhatsApp instead of relying on Baileys' bundled revision. The pinned Baileys pairing request now waits for WhatsApp's IQ response before showing a code as ready, instead of treating a sent request as accepted. This improves backend correctness but cannot guarantee WhatsApp will accept or complete linking. Keep the one-time code private. `PAIRING_ACCESS_KEY` is still used to protect the legacy GET pairing endpoint, logout, and multi-device administration endpoints. Do not publish `.env`, `sessions/`, `database.json`, or generated authentication data.
The pairing page also has a muted, looping space-and-planet video backdrop with a compact poster fallback; reduced-motion preferences disable the animation. Pairing remains public and is not gated by an access code.

## Deploy on Render

The repository includes a `render.yaml` Blueprint for a Node.js web service. It uses `npm install` to build, `npm start` to run, and `/health` for health checks. Render supplies `PORT`; do not hard-code it on the service. Render generates `PAIRING_ACCESS_KEY` during Blueprint setup for protected logout and multi-device administration operations; the public pairing page does not need it. The `.env.example` file is a template only; never commit a real `.env` file.

Render's **Public Git Repository** import does not support automatic deploys; a Git provider connection is the normal way to deploy your own repository. The connected Knight-XMD service is currently on Render's Free plan, has no persistent disk configured, and uses local multi-file WhatsApp auth. Render documents that Free services can spin down after 15 minutes without inbound traffic, can restart, and lose local files on restarts/spin-down; Free services cannot attach persistent disks. An UptimeRobot HTTP monitor for `https://knight-xmd-jln5.onrender.com/health` was created on 2026-12-03; its onboarding confirmation says checks will run every five minutes. This may reduce idle spin-down, but it cannot prevent every restart or preserve WhatsApp auth. The bot now retries transient WhatsApp reconnects with capped backoff, but this does not make an ephemeral filesystem durable or guarantee a ten-day session. For longer-lived operation, use an always-on paid service with a persistent disk mounted at `/var/data` and set `SESSION_DIR=/var/data/sessions`, or use another host with persistent storage. Adding a disk or changing plans can incur charges; review Render pricing and explicitly approve any paid change before applying it. WhatsApp can still revoke or close linked devices.

Render is configured to auto-deploy commits pushed to `main`. After each push, verify that Render reports a successful deploy for the same Git commit before treating the change as live; a successful GitHub push alone is not deployment confirmation. Logout cleanup drains pending credential writes before removing a session so a logged-out number can request a fresh pairing code without stale auth being recreated. Repeated WhatsApp message upserts are deduplicated per socket, and history-append events do not run commands again.

## Commands added or updated

- `.menu` and `.menu2` use compact Unicode borders, Aura-inspired accents, and the bundled Knight hero artwork; both list `.play`, `.song` as its alias, and `.video`, and send the full menu separately from the short image caption.
- Owner-related commands use the optional `OWNER_NUMBER` environment variable. Leave it blank unless you intend the number to be visible to users.
- `.mute @member` deletes that member's group messages and attempts removal after the sixth successfully deleted message. Knight XMD must be a group admin; WhatsApp may still refuse removals in some circumstances.
- `.mutegc` and `.unmutegc` restrict or reopen group messaging.
- `.accept all` and `.acceptall` approve all pending group join requests; `.rejectall` rejects them. These commands require the caller and bot to be group admins, and the installed Baileys version must support the join-request methods.
- `.antilink on` and `.antilink off` toggle link moderation for the current group.
- `.antibug on/off` controls group checks for oversized or malformed payloads and WhatsApp group/channel invite links, including links with hidden zero-width characters. Text size is checked before expensive normalization, and message-structure traversal is bounded. Checks still apply to admins and owners; a group's own valid invite link is exempt. It is enabled by default when group moderation settings are first initialized; the command is group-admin-only, and the bot needs group-admin rights to delete flagged messages. Ordinary stickers and normal contact cards are not blocked. It cannot stop an exploit that crashes a client before WhatsApp delivers the message to the bot.
- `.joke` and `.jokes` each send one joke reply. `.hug`, `.kiss`, `.slap`, `.poke`, `.cuddle`, `.pat`, `.bite`, `.dance`, `.cry`, `.smile`, `.happy`, `.wink`, `.highfive`, `.bonk`, and `.nom` each send one animated reaction sticker on success or one short error reply on failure. `.kill` deliberately uses the harmless `bonk` category because the provider's `kill` endpoint returned 404. Provider uptime and live sticker conversion depend on the external service and installed image-processing dependencies.
- `.ai` uses the best-effort, no-key Pollinations Classic endpoint; operators may instead configure a reachable, self-hosted Ollama endpoint with `OLLAMA_BASE_URL` and `OLLAMA_MODEL`. Set `AI_LOCAL_ONLY=true` to prevent public-provider fallback. The opt-in `.autoreply on` feature responds to direct-chat text/captions and only to group messages that mention the bot or reply to one of its messages. It keeps a bounded 15-minute conversation context, uses cooldowns and a cap on concurrent requests, and acknowledges supported media without claiming to see or hear it. Incoming text and quoted context may be sent to the configured AI provider unless local-only mode is enabled; no hosted uptime or response is guaranteed.
- `.play` and `.song` first use yt-dlp's official standalone executable, downloaded to `.runtime/` during `npm install`; this avoids a system Python dependency on Render. `YTDLP_BIN` can point to a separately installed official executable. If YouTube audio is unavailable, a plain song-title search can fall back to Internet Archive only when both search results and item metadata declare CC0, the Public Domain Mark, or CC BY 2.0–4.0. The bot rechecks item-level metadata, downloads only supported audio up to 16 MiB, validates the file signature, and sends creator, license, and source attribution. Internet Archive says rights declarations are generally made by uploaders and may not be verified; the bot labels them as uploader-declared, so this is not a rights guarantee. It does not relay Saavn or Deezer audio. `.video` uses yt-dlp and does not bypass YouTube sign-in or bot checks. yt-dlp's JavaScript runtime is set to Node 22.
- `.spam <1-100> <message>` is owner-only and creates one bounded WhatsApp message containing the repetitions. It deliberately does not send separate messages gradually or attempt to evade anti-spam systems.
- `.vv` remains an owner-only, explicit quoted-media command and was not modified in this update. The view-once plugin does not follow or join channels.
- `.track @member` sends a request for a one-time WhatsApp location share in the group. The bot cannot locate someone from their number, does not monitor live location, and only formats coordinates that the person voluntarily posts while the request is active.
- `.creact` no longer follows a channel automatically. The bot must already follow the channel, which the operator can do manually.
- Public webpage capture was not added: no safe, no-key hosted capture service was verified, and running Chromium plus video encoding inside the current Free Render service is a poor resource fit. No login state, cookies, or access-control bypass is used.

Moderation actions are group-scoped and require appropriate administrator permissions. The six-violation mute counter is stored in the per-session database.

A source-cited review of six recent public XMD/Baileys repositories, focusing on downloader registration and Anti-Bug/message-guard patterns, is in [`research/downloader-antibug-repo-audit.md`](research/downloader-antibug-repo-audit.md). The implementation notes also cover deployment, sticker evidence, and the no-key Ollama option.

A source-cited comparison of the linked Knight-xmd repository and current WhatsApp client pairing models is in [`research/whatsapp-pairing-repo-audit.md`](research/whatsapp-pairing-repo-audit.md). It distinguishes Baileys' direct protocol flow from browser-automation clients and does not treat code issuance as proof of a successful link.

## Checks

The automated regression suite currently passes 110 tests, including opt-in conversational AI triggers and bounds, Aura menu and downloader restrictions, Internet Archive license and audio validation, bounded `.spam`, reconnect backoff, Anti-Bug cases, message-upsert deduplication, serialized credential writes and cleanup, sticker/joke output bounds, installer asset validation, pairing readiness and stale-session cleanup, rate limits, five-minute pairing-window boundaries, and protected logout behavior. The pairing tests use fakes and source assertions; they do not prove an end-to-end WhatsApp account link. Run tests and JavaScript syntax checks with:

```sh
npm test
find . -path './node_modules' -prune -o -path './.git' -prune -o -name '*.js' -print0 | xargs -0 -n1 node --check
```

Automated tests use mocks and a fake local downloader binary; they prove command wiring, license filtering, and input/error handling, not real YouTube or Internet Archive audio availability. A live Archive.org metadata/search probe confirmed public search and an uploader-declared CC BY result, but no third-party audio file was delivered during testing. A live sandbox sticker-conversion smoke test successfully converted a Nekos.best GIF into 36-frame animated WebP under 1 MiB, but WhatsApp delivery was not tested. A live sandbox YouTube download attempt was stopped by YouTube's sign-in/bot check. The connected Render service is still Free and has no persistent disk. The UptimeRobot monitor's initial state was `Preparing monitor`; its setup confirmation says checks will run every five minutes. The live Render logs showed a WhatsApp `515` close followed by a successful reconnect, and a later cold start; they do not demonstrate ten days of uninterrupted WhatsApp operation. Ollama local inference uses no paid external API key, but requires an operator-run model server and adequate hardware; secure that service and do not expose its unauthenticated local API publicly.

## Source and artwork

The project began from [Simontechempire/Knight-xmd](https://github.com/Simontechempire/Knight-xmd). The menu/pairing artwork was resolved from the Pinterest link supplied for this customization and is included locally at `public/assets/knight-hero.jpg`. The source-backed review of six recently updated public XMD/Baileys repositories and Ollama is in [`research/implementation-notes.md`](research/implementation-notes.md), including licensing and test-status caveats.
