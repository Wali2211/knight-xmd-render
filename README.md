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

## Deploy on Render

The repository includes a `render.yaml` Blueprint for a free Node.js web service. It uses `npm install` to build, `npm start` to run, and `/health` for health checks. Render supplies `PORT`; do not hard-code it on the service. Render generates `PAIRING_ACCESS_KEY` during Blueprint setup for protected logout and multi-device administration operations; the public pairing page does not need it. The `.env.example` file is a template only; never commit a real `.env` file.

Render's **Public Git Repository** import is documented for public repositories you don't belong to and does not support automatic deploys. A Git provider connection is the normal way to deploy your own repository and enable automatic deploys. Free web services spin down when idle and have an ephemeral filesystem. Knight XMD stores WhatsApp sessions locally, so a free Render service is only suitable for testing; it will not reliably keep a bot online or preserve sessions. If you later attach a persistent disk mounted at `/var/data`, set `SESSION_DIR=/var/data/sessions`; the current free service has no persistent disk configured. Continuous use requires a suitable always-on service with persistent storage or another host. Check current Render pricing before selecting a paid option.

## Commands added or updated

- `.menu` and `.menu2` show refreshed command guides using the requested Pinterest artwork.
- Owner-related commands use the optional `OWNER_NUMBER` environment variable. Leave it blank unless you intend the number to be visible to users.
- `.mute @member` deletes that member's group messages and attempts removal after the sixth successfully deleted message. Knight XMD must be a group admin; WhatsApp may still refuse removals in some circumstances.
- `.mutegc` and `.unmutegc` restrict or reopen group messaging.
- `.accept all` and `.acceptall` approve all pending group join requests; `.rejectall` rejects them. These commands require the caller and bot to be group admins, and the installed Baileys version must support the join-request methods.
- `.antilink on` and `.antilink off` toggle link moderation for the current group.
- `.antibug on/off` controls group checks for oversized or malformed payloads and WhatsApp group/channel invite links, including links with hidden zero-width characters. Traversal is bounded to avoid unbounded work on malformed message structures. It is enabled by default when a group’s moderation settings are first initialized; the command is group-admin-only, and the bot needs group-admin rights to delete flagged messages. Ordinary stickers and normal contact cards are not blocked. It cannot stop an exploit that crashes a client before WhatsApp delivers the message to the bot.
- `.hug`, `.kiss`, `.slap`, `.poke`, `.cuddle`, `.pat`, `.bite`, `.dance`, `.cry`, `.smile`, `.happy`, `.wink`, `.highfive`, `.bonk`, and `.nom` fetch SFW reaction GIFs from Nekos.best and convert them into animated stickers. `.kill` deliberately uses the harmless `bonk` category because the provider's `kill` endpoint returned 404. Provider uptime and live sticker conversion depend on the external service and installed image-processing dependencies.
- `.ai` uses the existing no-key public AI fallback; operators may instead configure a reachable, self-hosted Ollama endpoint with `OLLAMA_BASE_URL` and `OLLAMA_MODEL`. The live endpoint responded in a sandbox test, but Railway and WhatsApp end-to-end behavior was not tested.
- `.play`, `.song`, and `.video` use local `yt-dlp` to search and download public YouTube media without a paid API key. Railway deployments need the Nixpacks builder and the `yt-dlp`, `ffmpeg`, and `deno` packages configured in `nixpacks.toml`. A live sandbox smoke test was blocked by YouTube’s sign-in/bot check, so successful downloads are not guaranteed; the bot reports this rather than bypassing it.
- `.vv` remains an owner-only, explicit quoted-media command and was not modified in this update. The view-once plugin does not follow or join channels.
- `.track @member` sends a request for a one-time WhatsApp location share in the group. The bot cannot locate someone from their number, does not monitor live location, and only formats coordinates that the person voluntarily posts while the request is active.
- `.creact` no longer follows a channel automatically. The bot must already follow the channel, which the operator can do manually.

Moderation actions are group-scoped and require appropriate administrator permissions. The six-violation mute counter is stored in the per-session database.

A source-cited review of six recent public XMD/Baileys repositories, focusing on downloader registration and Anti-Bug/message-guard patterns, is in [`research/downloader-antibug-repo-audit.md`](research/downloader-antibug-repo-audit.md). The implementation notes also cover deployment, sticker evidence, and the no-key Ollama option.

A source-cited comparison of the linked Knight-xmd repository and current WhatsApp client pairing models is in [`research/whatsapp-pairing-repo-audit.md`](research/whatsapp-pairing-repo-audit.md). It distinguishes Baileys' direct protocol flow from browser-automation clients and does not treat code issuance as proof of a successful link.

## Checks

The automated regression suite passes 56/56 tests, including reaction-sticker commands, mocked `.play`/`.song`/`.video` command wiring, Anti-Bug cases, the Baileys pairing IQ-acknowledgment patch, pairing readiness and stale-session cleanup decisions, rate limiting for the keyless public form, five-minute pairing-window boundaries, and checks that logout remains protected and the live WhatsApp Web version is used. The pairing tests use fakes and source assertions; they do not prove an end-to-end WhatsApp account link. Run tests and JavaScript syntax checks with:

```sh
npm test
find . -path './node_modules' -prune -o -path './.git' -prune -o -name '*.js' -print0 | xargs -0 -n1 node --check
```

Automated tests use mocks and a fake local downloader binary; they prove command wiring and input/error handling, not real YouTube media availability. A live sandbox sticker-conversion smoke test successfully converted a Nekos.best GIF into 36-frame animated WebP under 1 MiB, but WhatsApp delivery and Railway access were not tested. A live sandbox YouTube download attempt was stopped by YouTube’s sign-in/bot check. A Railway deployment with Nixpacks, a real WhatsApp account, suitable group admin permissions, and public YouTube availability are still needed for end-to-end checks. Ollama local inference uses no paid external API key, but requires an operator-run model server and adequate hardware; secure that service and do not expose its unauthenticated local API publicly.

## Source and artwork

The project began from [Simontechempire/Knight-xmd](https://github.com/Simontechempire/Knight-xmd). The menu/pairing artwork was resolved from the Pinterest link supplied for this customization and is included locally at `public/assets/knight-hero.jpg`. The source-backed review of six recently updated public XMD/Baileys repositories and Ollama is in [`research/implementation-notes.md`](research/implementation-notes.md), including licensing and test-status caveats.
