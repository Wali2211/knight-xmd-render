# Auto-reply API and view-once command assessment

## No-key AI endpoint

The current official Pollinations API documentation says generation requests use a secret key (`sk_`) via an authorization header or `key` parameter. It lists model discovery endpoints as unauthenticated, but does not say that generation is keyless. It also documents budgets and request charges. Therefore the current official API is not a verified free/unlimited/no-key generation option. The bot's `plugins/ai.js` still calls the legacy `text.pollinations.ai` endpoint without a key; treat this as best-effort legacy behavior, not as a guaranteed or documented service. Do not add user-message fallback providers merely because an old tutorial advertises them. An authenticated provider must remain optional and must never be committed as a secret.

A single harmless GET against the exact legacy route used by the bot returned HTTP 200 with a short greeting during this check on 2026-12-04 23:39 UTC. This demonstrates that the route answered at that moment, but does not establish a published service guarantee, free quota, or unlimited use. The AI prompt therefore remains bounded and the provider remains best-effort.

## `.vv` / `.vv2`

The latest Baileys-specific evidence found during this check is open issue #2930, opened 2026-11-24. It reports that recent WhatsApp updates may deliver a web-class companion only an empty view-once envelope or a `Message absent from node` stub; a quoted message may have an empty `mediaKey`, so the classic `.vv` quote/download path fails. The report discusses Android-class companion behavior, but it requires re-pairing, may be incompatible with WhatsApp Business accounts, and is not a reliable or appropriate workaround to add blindly. A public `vublich/wa-bot` README describes a simple quote-and-forward workflow but does not establish that it works against the newer protocol behavior. YouTube results returned consumer instructions for WhatsApp view-once use, not verified recent bot code demonstrations.

The safe implementation decision is to avoid adding bypass methods or automatic forwarding of incoming view-once content. Keep failures graceful and only add features that do not defeat the sender's view-once intent.

The unused view-once event engine in `plugins/vv.js` was removed so incoming view-once media cannot be forwarded automatically. The owner-only `.vv` command remains manual and reports a clear error if WhatsApp did not provide the media key or path. No `.vv2` alias or new extraction workaround was added.

## Screenshot feature limits

Thum.io documents ordinary `width`, `crop`, `noanimate`, and `maxAge` modifiers for its URL API. It says `fullpage`, custom `viewportWidth`, and named mobile-device emulation are only available to its “better” plan. The bot therefore adds public-HTTPS validation, DNS/IP filtering, image checks, bounded downloads, and a six-hour cache hint, but does not add paid mobile or full-page modes. Existing `.ssfull` remains best-effort and returns a clear limitation message if the provider does not support the request ([official URL API documentation](https://www.thum.io/documentation/api/url)).

## Sources

- Official Pollinations API documentation: https://gen.pollinations.ai/docs
- Baileys issue #2930, opened 2026-11-24: https://github.com/WhiskeySockets/Baileys/issues/2930
- Public Baileys view-once bot README, unverified implementation claim: https://github.com/vublich/wa-bot
- YouTube query returned user-facing WhatsApp view-once tutorials, not bot command implementation evidence: https://www.youtube.com/watch?v=U6I0IGGWjN8
- Official Thum.io URL API documentation: https://www.thum.io/documentation/api/url
