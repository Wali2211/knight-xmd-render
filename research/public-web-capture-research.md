# Public webpage capture research

Research checked 2026-12-04 for a bot feature that captures public webpages without signing in.

## Findings

No reliable free, no-key hosted API for scrolling screen-recorded webpage video was verified. ScreenshotAPI.net accepts a token, and its pricing/docs distinguish still full-page screenshots from scrolling video capture. ScreenshotOne also needs an access key; its documented free quota is for screenshots, not scroll-recorded video. HCTI's URL screenshot endpoint requires API ID/key and documents still images only.

The zero-key technical option is self-hosted Playwright on Node 22. Playwright supports full-page screenshots and browser-context video recording, but a scroll-through recording must be implemented by scrolling the viewport in steps; `fullPage: true` is a still image, not a video. Chromium and encoding add material CPU and memory requirements. Render Free services have 512 MB RAM, less than one CPU, ephemeral files, and no one-off jobs; this is a poor production fit for browser capture and video encoding.

If implemented, expose only a bounded public-page capture mode. Require canonical HTTPS URLs; reject credentials, localhost/private/reserved IPs, and unsafe redirects; do not pass cookies, authorization headers, or browser state; do not attempt to sign in, solve CAPTCHAs, use stealth, or bypass access restrictions. URL validation alone does not stop redirects or private subresource requests, so a secure browser capture also needs network egress restrictions and DNS/redirect checks. For Render Free, prefer a small full-page screenshot or defer video capture to an operator-controlled local/hosted worker rather than running Chromium in the bot process.

## Sources

- [ScreenshotAPI.net API documentation](https://www.screenshotapi.net/docs/apiReference)
- [ScreenshotAPI.net pricing](https://www.screenshotapi.net/pricing)
- [ScreenshotAPI.net scrolling screenshots](https://www.screenshotapi.net/scrolling-screenshot)
- [ScreenshotOne getting started](https://screenshotone.com/docs/getting-started/)
- [ScreenshotOne pricing](https://screenshotone.com/pricing/)
- [HCTI API getting started](https://docs.htmlcsstoimage.com/getting-started/using-the-api/)
- [HCTI URL screenshot feature](https://web2.hcti.io/features/url-screenshots)
- [Playwright for Node.js](https://playwright.dev/docs/intro)
- [Playwright video recording](https://playwright.dev/docs/videos)
- [Playwright screenshots](https://playwright.dev/docs/screenshots)
- [Render pricing](https://render.com/pricing)
- [Render Free services](https://render.com/docs/free)
