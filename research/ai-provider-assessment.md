# Keyless AI provider assessment

Checked 2026-12-04. Pollinations Free API Classic at `text.pollinations.ai` is the only hosted, no-account text endpoint verified in this review. Pollinations’ current generation API at `gen.pollinations.ai` requires a secret API key; Gemini and Cloudflare Workers AI also require credentials, even where free allowances exist. Ollama needs no provider key only when the operator runs the model on infrastructure they control. No verified numeric Classic quota, uptime SLA, or guaranteed rate limit was found, so it should be treated as an experimental best-effort provider rather than reliable always-on service.

Pollinations’ privacy policy says it processes prompts transiently and uses request metadata for abuse prevention, but its community models may route prompts to independent providers with separate practices. Do not send credentials or sensitive personal information. The current bot silently falls back to two unrelated public AI hosts whose ownership, retention, privacy, limits, and security were not established. Remove those opaque fallbacks; keep the single documented legacy endpoint and optional configured Ollama, with graceful failure. The owner-facing `.autoreply on` warning should continue to disclose that chat text may be sent to the configured provider.

## References

[1]: https://pollinations.ai/legal/PRIVACY_POLICY.md "Pollinations privacy policy"
[2]: https://gen.pollinations.ai/docs "Pollinations API documentation"
[3]: https://ai.google.dev/gemini-api/docs/quickstart "Gemini API authentication"
[4]: https://developers.cloudflare.com/workers-ai/get-started/rest-api/ "Cloudflare Workers AI REST API authentication"
[5]: https://ollama.com/blog/openai-compatibility "Ollama OpenAI-compatible local endpoint"
