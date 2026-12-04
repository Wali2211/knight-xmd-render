# yt-dlp installer and Render build compatibility

Render's build for commit `3ded5b28a8ee70be732bf6fa060797eb3545bae0` failed during `npm install`. Its log identifies `youtube-dl-exec`'s preinstall check as the cause: the service's `python3` is below 3.11. The package documentation says yt-dlp needs Python 3.11+ and that `YOUTUBE_DL_SKIP_PYTHON_CHECK` skips the Python step during installation. Skipping that check alone would not ensure the runtime's downloader works.

The official yt-dlp README lists `yt-dlp_linux` as a standalone x86_64 Linux executable for glibc 2.17+, and `yt-dlp_linux_aarch64` as the equivalent for aarch64. It states standalone release binaries are built with the Python interpreter and required packages included. This supports using the official standalone asset instead of depending on system Python in Render's Node service. The repo installer selects an asset by platform/architecture, bounds download size, checks the executable signature, and stores it under ignored `.runtime/`.

The latest official release page inspected during this change identified version `2026.11.23`. A sandbox download of the official aarch64 standalone binary completed at 38.9 MiB and `--version` returned `2026.11.23`.

## Sources

- Official yt-dlp release assets and standalone-binary notes: https://github.com/yt-dlp/yt-dlp/blob/master/README.md
- Latest official yt-dlp release: https://github.com/yt-dlp/yt-dlp/releases/latest
- `youtube-dl-exec` local package README: `node_modules/youtube-dl-exec/README.md` (install note and `YOUTUBE_DL_SKIP_PYTHON_CHECK` documentation)
- Render build log: service `srv-dc61n30u01pc73au5s6g`, deploy `dep-dc92jkuq1p3s73c9jbj0`, 2026-12-04T02:48:14Z; emitted `Error: youtube-dl-exec needs Python 3.11 or newer as python3`.
