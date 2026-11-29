# Review of public XMD bot patterns

Reviewed 26 November 2026. This was a static source review; it did not run these bots against live WhatsApp. No code was copied into this fork.

## Findings

Toxic-MD's inspected connection, command, and pairing modules use a centralized command path, plugin categories, group authorization, and persisted multi-file auth. Its pairing flow also reinforces that pairing codes and session IDs need secret handling. [1]

BLAZE-XMD checks group roles in its mute code, but its entry point serves a public directory that appears to include authentication material. That is a deployment risk: ignore rules do not protect runtime credentials. Obfuscation and third-party download dependencies also made some behavior difficult to verify. [2] [3]

Atlas-MD has modular plugins, LID-aware sender resolution, anti-link and group authorization checks. Its remote plugin installer executes downloaded JavaScript inside the bot process, while its Mongo auth adapter's Base64 representation is not encryption. [4] [5] [6]

Hasi-MD's mute handler checks both the caller's and bot's admin status. However, the reviewed anti-link plugin's event registration did not clearly match the command dispatch path visible in its entry point, so live behavior could not be established from static review alone. [7] [8] [9]

senku-xmd has explicit command modules and reconnect logic, but some inspected destructive group commands lacked local caller-admin checks. Its play command also contained a hard-coded provider key. These findings illustrate why README claims, syntax checks, or a command file alone do not prove a command works. [10] [11] [12]

The patterns applied here are explicit sender and bot permission checks for moderation, per-group state, small mock-based moderation tests, and Baileys socket `sendMessage` calls for media. Baileys documents buffer support while recommending streams or URLs for large media. [13] The Cobalt fallback now uses the documented `POST /` API format only when the operator configures an instance they own or are allowed to use; it no longer assumes a public hosted endpoint is available to third-party bots. [14]

Baileys' group documentation confirms `groupRequestParticipantsList(jid)` for listing requests and `groupRequestParticipantsUpdate(jid, jids, 'approve' | 'reject')` for handling them. [15]

The fork's tests verify mocked mute, deletion/removal attempt, group mute toggling, and join-request approval and rejection. They do not establish live WhatsApp pairing, permission behavior, or third-party downloader availability. The bot still needs deployment testing with a real account and the necessary group role.

## References

[1]: https://github.com/xhclintohn/Toxic-MD/blob/main/handlers/connectionHandler.js "Toxic-MD connection handler"
[2]: https://raw.githubusercontent.com/blazetech-glitch/BLAZE-XMD/main/plugins/Group/mute.js "BLAZE-XMD mute plugin"
[3]: https://raw.githubusercontent.com/blazetech-glitch/BLAZE-XMD/main/index.js "BLAZE-XMD entry point"
[4]: https://raw.githubusercontent.com/FantoX/Atlas-MD/main/Core.js "Atlas-MD core"
[5]: https://raw.githubusercontent.com/FantoX/Atlas-MD/main/Plugins/plugin.js "Atlas-MD remote plugin installer"
[6]: https://raw.githubusercontent.com/FantoX/Atlas-MD/main/System/MongoAuth/MongoAuth.js "Atlas-MD Mongo auth adapter"
[7]: https://github.com/chhaseeb47/Hasi-MD/blob/main/plugins/group-mute.js "Hasi-MD group mute"
[8]: https://github.com/chhaseeb47/Hasi-MD/blob/main/plugins/anti-link.js "Hasi-MD anti-link plugin"
[9]: https://github.com/chhaseeb47/Hasi-MD/blob/main/index.js "Hasi-MD entry point"
[10]: https://raw.githubusercontent.com/Danscot/senku-xmd/main/events/messageHandler.js "senku-xmd message handler"
[11]: https://raw.githubusercontent.com/Danscot/senku-xmd/main/commands/group.js "senku-xmd group commands"
[12]: https://raw.githubusercontent.com/Danscot/senku-xmd/main/commands/play.js "senku-xmd play command"
[13]: https://baileys.wiki/messaging/media-messages "Baileys media messages"
[14]: https://github.com/imputnet/cobalt/blob/main/docs/api.md "Cobalt API documentation"
[15]: https://baileys.wiki/features/groups "Baileys group management documentation"
