# Knight-XMD pairing failure follow-up

**Checked:** 30 November 2026

## What failed, and why

Render logs show that the server issued a pairing code at 17:47:38 UTC and the unregistered socket closed with status `408` at 17:50:17 UTC, about 160 seconds later. The inspected logs contained neither the phone number nor the pairing code. This confirms the backend connection ended before five minutes; it cannot show whether the phone entered the code or whether WhatsApp accepted it.

The previous backend used `fetchLatestBaileysVersion()` and did not set `qrTimeout`. Its `try/catch` kept the hard-coded `[2, 3000, 0]` fallback if the helper failed, and it did not reject a non-latest result. In Baileys 6.7.24, the socket’s default QR-reference intervals are 60 seconds initially and 20 seconds afterward, and exhausting them closes the connection with `408` (“QR refs attempts ended”). That is consistent with the observed timing, although it is not proof of the phone-side rejection cause. [1]

Baileys issue #2679 describes “Couldn’t link device” followed by `408` when the WhatsApp Web version is stale. Its reporter says fetching the live WA Web version fixed their case; follow-up comments also describe the older helper providing an obsolete version. This is the strongest match to Knight-XMD’s prior configuration, but remains community evidence rather than proof for this account. [2]

The update switches to Baileys’ `fetchLatestWaWebVersion()` helper, which reads WhatsApp Web’s live service-worker revision [14], and sets a 300,000 ms `qrTimeout`. A live helper test from this sandbox succeeded after 21,717 ms and returned WA Web version `[2, 3000, 1056570173]`. That demonstrates why the former 15-second timeout was inadequate here. The code now permits up to 45 seconds, coalesces concurrent lookups, caches only a verified live result for 15 minutes, and fails closed instead of using a stale bundled fallback. The returned revision is a point-in-time observation, not a version to hard-code. See [`src/connection.js`](../src/connection.js).

The app-side pairing policy and page countdown are five minutes. That is the requested window for reusing the app’s issued code and keeping the socket’s QR references active; it cannot extend WhatsApp’s own validity period. Baileys’ guide explains how to request and enter a pairing code but does not promise that WhatsApp will accept one for five minutes. The service reports a closed attempt early instead of implying the code remains valid. [3]

## Community reports and linked-repository review

Issue #2590 records pairing-code generation followed by phone-side failure and a `408`. Issue #2560 explains a related failure mode: Baileys may return its locally generated code before WhatsApp acknowledges the `companion_hello` request. PR #2559 was still open at the initial Nov 30 check, but GitHub now marks it merged. The fix is not present in the published Baileys 7.0.0 tarball inspected on Dec 1, so it is not a released fix in that package. [4] [5] [6] [16] [21]

OpenWA issue #1666 reports a similar phone-side message in another WhatsApp wrapper and later identifies a nonstandard browser label as a cause in that project. Knight-XMD already uses Baileys’ `Browsers.macOS('Chrome')`, so the report is a useful comparison, not evidence that Knight-XMD’s label caused this failure. A Reddit post describes four automation libraries failing to link one account; its comments speculate about an account restriction, but that is anecdotal and does not establish a restriction here. [7] [8]

The inspected `Simontechempire/Knight-xmd` main branch uses Baileys `^6.7.0`, Node 20, and `Browsers.macOS('Safari')`. Its connection code logs the phone number and pairing code, which should not be copied. Its Render Blueprint hard-codes `PORT=10000`; this deployment instead lets Render provide `PORT`. [9] [10]

Knight-XMD’s Render Free service has ephemeral storage and no configured persistent `SESSION_DIR`. A restart or spin-down can therefore lose an authenticated session. That is a separate reliability problem, not an explanation for this fresh attempt’s 160-second `408`. The service Blueprint is in [`render.yaml`](../render.yaml), and the deployment settings are documented in [`README.md`](../README.md).

A Render Linux service cannot become a physical Android or iPhone by setting environment variables. Baileys creates a WhatsApp Web companion session and sends browser/platform metadata; WhatsApp controls whether it accepts the link and what label appears under Linked Devices. The engineering goal is a current compatible protocol version, canonical metadata, persistent auth storage, and a stable open connection—not a hardware-emulation setting.

## Video walkthrough findings

The Render/XMD walkthrough shows a Node service started with `npm install` and `npm start`, followed by phone-number pairing. Its Linked Devices screen labels the companion “Safari (Mac OS).” That demonstrates displayed browser metadata, not a physical-device emulator or a fix for Knight-XMD’s `408`. The XSTRO MD walkthrough shows that project’s `SESSION_ID` and other variables; they are project-specific. Its Better Stack pinger may reduce idle time in that example, but cannot extend WhatsApp’s code validity or repair a rejected pairing handshake. [11] [12]

The general “Couldn’t Link Device” video focuses on consumer-side checks such as network, clock, app updates, VPN, and cache. It does not discuss Baileys, Render, or backend pairing expiry. Those checks may help rule out phone-side conditions, but they do not replace the backend changes above. [13]




## Dec 1, 2026 update

The current npm registry now tags Baileys `7.0.0` as `latest` and `6.7.24` as `legacy`. The published v7 migration guide says the major release is ESM-only and includes auth-state changes, so it is not a safe one-line upgrade for this CommonJS bot. Inspection of the published v7.0.0 package source showed its `requestPairingCode()` still uses `sendNode()` and returns the code without waiting for the IQ reply. The v7.0.0 source inspected also has no `companion_reg_refresh` handler. [15] [16] [18] [21]

The merged pairing-flow PR #2559 waits for the `companion_hello` IQ response, clears provisional code state on rejection, normalizes pairing metadata, and queues calls until `pair-device` readiness. That fix is not present in the published v7.0.0 package or the installed legacy 6.7.24 implementation checked here. The separate QR refresh PR #2765 covers the July `companion_reg_refresh` QR-path issue, but that is not evidence that phone-number code pairing itself will succeed. [6] [16] [20] [21]

The current Knight-XMD Render deploy started cleanly and its startup logs show the service live. The recent filtered logs contained no pairing-attempt result after that deploy, so there is no new phone-side failure trace to validate against. The code patch in this update targets the confirmed optimistic-code-return behavior on the existing pinned version; it does not claim to fix account restrictions or guarantee WhatsApp acceptance.

## References

[1]: https://github.com/WhiskeySockets/Baileys/blob/v6.7.24/src/Socket/socket.ts "Baileys 6.7.24 socket source"
[2]: https://github.com/WhiskeySockets/Baileys/issues/2679 "Baileys issue 2679 on stale WhatsApp Web versions"
[3]: https://baileys.wiki/authentication/pairing-code "Baileys pairing-code guide"
[4]: https://github.com/WhiskeySockets/Baileys/issues/2590 "Baileys issue 2590 on phone-side failure and 408"
[5]: https://github.com/WhiskeySockets/Baileys/issues/2560 "Baileys issue 2560 on unacknowledged pairing codes"
[6]: https://github.com/WhiskeySockets/Baileys/pull/2559 "Baileys pull request 2559 on pairing acknowledgments"
[7]: https://github.com/rmyndharis/OpenWA/issues/1666 "OpenWA issue 1666 on phone-number pairing rejection"
[8]: https://www.reddit.com/r/whatsapp/comments/1vqby9b/whatsapp_refuses_to_link_a_new_device_tried_4/ "Reddit report of multi-library linked-device failure"
[9]: https://raw.githubusercontent.com/Simontechempire/Knight-xmd/main/src/connection.js "Linked Knight-xmd connection source"
[10]: https://raw.githubusercontent.com/Simontechempire/Knight-xmd/main/render.yaml "Linked Knight-xmd Render configuration"
[11]: https://www.youtube.com/watch?v=cLhKKLly0BI "Render walkthrough for a WhatsApp bot"
[12]: https://www.youtube.com/watch?v=CkEHcD4nVQs "XSTRO MD Render deployment walkthrough"
[13]: https://www.youtube.com/watch?v=iPfg7JQ_W00 "Consumer troubleshooting video for WhatsApp link errors"
[14]: https://web.whatsapp.com/sw.js "WhatsApp Web service-worker script"
[15]: https://registry.npmjs.org/@whiskeysockets%2fbaileys "Baileys npm registry metadata"
[16]: https://github.com/WhiskeySockets/Baileys/blob/v7.0.0/src/Socket/socket.ts "Baileys v7.0.0 socket source"
[18]: https://whiskey.so/migrate-latest "Baileys v7 migration guide"
[20]: https://github.com/WhiskeySockets/Baileys/pull/2765 "Baileys pull request 2765 on companion registration refresh"
[21]: https://www.npmjs.com/package/@whiskeysockets/baileys "Published Baileys package and release tags"
