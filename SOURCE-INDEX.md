# Knight XMD source mirror

This is a sanitized source snapshot of the Knight XMD project. It includes the Baileys bot commands, source modules, pairing page and artwork, automated tests, deployment configuration, README, and research notes.

Start with [`README.md`](README.md). The project expects Node.js 18 or newer. Copy `.env.example` to `.env`, configure deployment values privately, then install dependencies and run the service. Never publish `.env` or WhatsApp session/authentication data.

The mirror excludes `.env`, session/auth files, generated credentials, databases, dependency folders, temporary files, and Git history. Automated tests are local regressions and do not prove live WhatsApp, Railway, or YouTube availability.
