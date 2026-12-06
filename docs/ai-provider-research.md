# AI provider and voice integration notes

Research checked against the providers’ official documentation on 6 December 2026. Endpoint/model catalog and pricing details can change; keep model IDs configurable and check the provider account’s current rates and limits before enabling public traffic.

## Text APIs

- **Gemini**: `POST /v1beta/models/{model}:generateContent` at `generativelanguage.googleapis.com`; use the `X-Goog-Api-Key` header. Extract text from candidate content parts and handle `promptFeedback` or candidate safety blocks. Model eligibility and quotas vary by project/tier. [GenerateContent API](https://ai.google.dev/api/generate-content) · [API keys](https://ai.google.dev/gemini-api/docs/api-key)
- **xAI Grok**: `POST /v1/responses` at `api.x.ai`; use Bearer authentication and extract assistant text from the response `output` message content. Usage is billed and rate limits are team-tier dependent. [Responses API](https://docs.x.ai/developers/rest-api-reference/inference/responses) · [Rate limits](https://docs.x.ai/developers/rate-limits)
- **GroqCloud**: `POST /openai/v1/chat/completions` at `api.groq.com`; configure `GROQ_API_KEY` and a Groq-supported model. This is a separate inference provider from xAI/Grok, so their keys and model names are not interchangeable. [Groq API reference](https://console.groq.com/docs/api-reference) · [Groq quickstart](https://console.groq.com/docs/quickstart) · [xAI quickstart](https://docs.x.ai/developers/quickstart)
- **SambaNova**: `POST /v1/chat/completions` at `api.sambanova.ai`; use Bearer authentication and parse `choices[0].message.content`. The reviewed docs warn SambaCloud models are Preview and not production-guaranteed; quotas apply per model/account. [Chat Completions](https://docs.sambanova.ai/docs/api-reference/chat-completions/create-chat-based-completion) · [Models and limits](https://docs.sambanova.ai/docs/en/models/rate-limits)
- **Mistral**: `POST /v1/chat/completions` at `api.mistral.ai/v1`; use Bearer authentication. API access requires eligible account billing/credits; check current model access and quotas. [Chat endpoint](https://docs.mistral.ai/api/endpoint/chat) · [Usage limits](https://docs.mistral.ai/admin/billing-usage/usage-limits)
- **Cohere**: `POST /v2/chat` at `api.cohere.com`; use Bearer authentication and extract text from `message.content`. Trial and production access, quotas, and rates differ. Its documented audio endpoint is transcription, not TTS. [Chat v2](https://docs.cohere.com/v2/reference/chat) · [Rate limits](https://docs.cohere.com/docs/rate-limits) · [Audio transcription](https://docs.cohere.com/reference/create-audio-transcription)
- **OpenRouter**: `POST /api/v1/chat/completions` at `openrouter.ai`; use Bearer authentication. Catalog, rates, free models, and provider routing are dynamic. A fallback route may still incur charges. [Chat completion](https://openrouter.ai/docs/api-reference/chat-completion) · [Limits](https://openrouter.ai/docs/api_reference/limits) · [Live model catalog](https://openrouter.ai/api/v1/models)

Credentials belong only in server environment/secret storage. The implementation must never commit, expose, or log them. Provider failover should be sequential and bounded, and should not retry ordinary invalid-auth, billing, or safety-block responses. A timeout can still mean the provider processed the request, so avoid duplicate WhatsApp replies.

## Voice output

Gemini documents TTS as a separate Interactions API request, not as part of ordinary chat. Its unary response is a complete 24 kHz mono 16-bit PCM WAV. The bot must convert this to Ogg/Opus before sending a WhatsApp push-to-talk voice note. A rotated server-side Gemini key is required for `.tts` and optional voice auto-replies. [Gemini speech generation](https://ai.google.dev/gemini-api/docs/speech-generation)

xAI and Mistral also document separate TTS endpoints, and OpenRouter documents a unified TTS endpoint. SambaNova and Cohere TTS were not established by the official sources reviewed. Voice generation can be billable, so this feature should be bounded and owner-controlled. [xAI TTS](https://docs.x.ai/developers/model-capabilities/audio/text-to-speech) · [Mistral speech](https://docs.mistral.ai/api/endpoint/audio/speech) · [OpenRouter TTS](https://openrouter.ai/docs/guides/overview/multimodal/tts)

## KHAN-MD inspection

The referenced checkout at commit `ca53523` contains only top-level project files (`command.js`, `index.js`, `config.js`, package metadata, README, and license). A source search found no social-downloader command implementation to copy; it did find an `AUTO_VOICE` setting in `config.js`. Knight-XMD already has separate TikTok, Instagram, Facebook, X, MediaFire, and Pinterest handlers in `plugins/downloader.js`, in addition to `.play`/`.song`/`.video`. No KHAN-MD implementation code was copied. The source repository includes Apache-2.0 licensing and requests attribution in its README; if later code is adapted, retain its license/notices and attribute the source. [KHAN-MD source at inspected commit](https://github.com/JawadTechYT/KHAN-MD/tree/ca53523)

## iTunes Search discovery fallback

Apple's public endpoint is `https://itunes.apple.com/search` with `term`, `country`, `media=music`, `entity=song`, and `limit` parameters. Search results can include `trackName`, `artistName`, `collectionName`, `trackViewUrl`, and `previewUrl`. Apple says previews are promotional content only, must be displayed near a store badge, and must not be used for entertainment. Therefore Knight-XMD's `.play` fallback may return official iTunes/Apple Music result links, but must not download or send `previewUrl` audio as a music fallback. [Apple iTunes Search API](https://performance-partners.apple.com/search-api)
