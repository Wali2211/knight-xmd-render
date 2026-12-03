# Uptime and session persistence

## What the current deployment can and cannot do

The connected Render workspace currently has `knight-xmd` on the **Free** web-service plan. Its service configuration has no persistent disk attached. Render's official documentation says a Free web service can spin down after 15 minutes without inbound traffic, may restart at any time, and loses local filesystem changes on restart or spin-down; Free services cannot attach persistent disks. A paid Render web service can use a disk, but only files written below the configured mount path persist. [1][2]

Knight-XMD saves Baileys multi-file credentials under `SESSION_DIR` when configured, otherwise in the local `sessions/` directory. A Render restart or spin-down can therefore remove the credentials needed to automatically restore a paired WhatsApp device. To retain them on Render, use an always-on paid web service, attach a disk at `/var/data`, and set `SESSION_DIR=/var/data/sessions`. A disk preserves auth files across restarts; it does not prevent WhatsApp from revoking a linked device, nor guarantee uninterrupted connectivity. A plan upgrade and disk may incur charges and must be explicitly approved before application.

A monitor request to `/health` can help keep a Free service from idling if its inbound requests arrive more frequently than the 15-minute idle period. It is not a durability mechanism: Render may still restart a Free service, and an HTTP 200 from `/health` only proves that the Express process answered—not that WhatsApp is linked or connected. Render health checks are designed to determine whether a service instance is ready/responding; they are not a promise of continuous WhatsApp connectivity. [1][3]

## External monitor setup

UptimeRobot's official Free plan currently advertises 50 monitors and a five-minute interval. Its setup instructions allow an HTTP monitor to be created from the dashboard by entering a URL, choosing alert contacts and the interval, then saving the monitor. [4][5]

Suggested monitor:

- Type: HTTP(s)
- Friendly name: `Knight-XMD Render`
- URL: `https://knight-xmd-jln5.onrender.com/health`
- Interval: 5 minutes
- Expected response: HTTP 2xx
- Alert contact: the account owner's preferred notification method

An UptimeRobot HTTP monitor for `https://knight-xmd-jln5.onrender.com/health` was created in the account on 2026-12-03. UptimeRobot's onboarding confirmed that it will check the endpoint every five minutes; immediately after creation it displayed `Preparing monitor`, so initial status history was not yet available. This monitor can help reduce Free-service idling but does not guarantee WhatsApp session continuity or ten-day uptime.

## What the service logs showed on 2026-12-03

Render logs show the bot issued a pairing code at 04:50:46 UTC, received a WhatsApp connection close with status `515` at 04:51:19 UTC, scheduled a reconnect, and was online at 04:51:31 UTC. It processed WhatsApp commands through 05:04 UTC. A later Render app instance started at 18:04 UTC after the service had been idle for hours; the captured log excerpt shows process startup but no bot restoration messages. That sequence confirms an expected reconnect after `515` and a later Render instance start; it does **not** establish an exact seven-minute WhatsApp disconnect or prove a ten-day paired session.

A direct request to `/health` later returned HTTP 200 after Render started the service. That confirms the HTTP endpoint answered, not that the WhatsApp socket was authenticated. The service configuration also currently has no explicit Render HTTP health-check path, although `/health` is implemented by the app and is configured in the repository's Blueprint.

## Commit and Render status after changes on 2026-12-03

The source, tests, and documentation were committed and pushed to GitHub `main` as `31f568a` (`Improve menus, downloader, and connection reliability`). Render service metadata reports auto-deploy enabled on `main`, but its deployment list continued to show the earlier commit `31fb985` as live, and the Render build-log query for 18:16–18:50 UTC returned no build entries. Application logs at 18:49 UTC show `npm start` and `[PLUGINS] Loaded 186 commands from 26 files`; local tests for the updated code loaded 187 commands from 27 files. The `/health` endpoint returned HTTP 200, but that response and the application restart do not prove the new source was deployed. The update is therefore **not confirmed live**; the GitHub-to-Render auto-deploy path needs investigation. No manual deploy was triggered.

## yt-dlp JavaScript runtime

yt-dlp's official EJS guide says YouTube downloads need a supported JavaScript runtime; Node can be enabled with `--js-runtimes node` and requires Node 22 or newer. The project targets Node 22, so the wrapper explicitly selects Node instead of assuming Deno is installed in Render's native Node runtime. EJS challenge solving is not a bypass for YouTube sign-in or bot-check restrictions. [6]

## Sources

[1]: https://render.com/docs/free "Render: Deploy for Free"
[2]: https://render.com/docs/disks "Render: Persistent Disks"
[3]: https://render.com/docs/health-checks "Render: Health Checks"
[4]: https://help.uptimerobot.com/en/articles/11358364-how-to-create-your-first-monitor-on-uptimerobot-quick-setup-guide "UptimeRobot: Create your first monitor"
[5]: https://uptimerobot.com/pricing/ "UptimeRobot: Plans and pricing"
[6]: https://github.com/yt-dlp/yt-dlp/wiki/EJS "yt-dlp: EJS setup guide"
