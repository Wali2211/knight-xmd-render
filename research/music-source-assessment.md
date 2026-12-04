# Music API assessment

Checked 2026-12-04. The supplied `saavn.dev` reference points to an unofficial JioSaavn API wrapper. Its docs describe song searches whose results include `downloadUrl` entries. That response shape does not grant permission to redistribute the audio. JioSaavn’s API policy says the API is private/restricted and not publicly licensed to developers, and restricts unauthorized programmatic retrieval, transfer of content, stream ripping, and making permanent copies. JioSaavn’s Terms likewise require use through its provided interface unless separately permitted. Do not call the unofficial Saavn endpoints or relay returned music, lyrics, or artwork from the bot unless the operator obtains explicit authorization and applicable rights. [1] [2] [3]

Deezer search returns track metadata and a `preview` URL in a live unauthenticated check, and its developer guidelines describe 30-second API extracts. However, Deezer’s current developer Terms reserve API access for applicants who are expressly approved; restrict use to the approved, private, non-commercial app; say audio access is authorized only through the Deezer Widget; forbid local copies and enabling users to make local copies; and prohibit creating an on-demand streaming service. Sending those preview files as WhatsApp audio would not satisfy those conditions, so do not relay them. [4] [5]

Internet Archive’s public Item Metadata API and Advanced Search endpoint were reachable without credentials. A live search returned item-level `licenseurl` results, and a separate metadata read confirmed that the same item listed an audio media type and a CC BY 4.0 declaration. That example did not contain an accepted original audio file, so it confirms metadata access rather than successful real-track delivery. [6] [7]

The supplied Saavn hosts were not dependable at research time: `saavn.dev` did not resolve from the research environment, and the supplied Vercel backup returned HTTP 402 with `DEPLOYMENT_DISABLED`. These findings may change, but a working endpoint or the absence of an API key would not change the access and redistribution restrictions. [1] [5]

A constrained Internet Archive fallback is now wired behind `.play`/`.song` after the existing YouTube route fails. It accepts only item-level CC0, Public Domain Mark, and CC BY 2.0–4.0 declarations, downloads only original MP3/OGG/FLAC/WAV files up to 16 MiB, validates the file signature, and includes the creator, declared license, and source item in the WhatsApp response. The bot does not relay Saavn or Deezer audio and does not bypass YouTube bot checks. The metadata is explicitly identified as uploader-declared, not independently verified; Internet Archive's terms leave noninfringing use to the user. Unit tests cover the filter and byte checks, but no real third-party audio file was sent during testing.

## References

[1]: https://www.jiosaavn.com/corporate/api-policy "JioSaavn API Policy"
[2]: https://www.jiosaavn.com/corporate/terms/ "JioSaavn Terms of Use"
[3]: https://saavn.sumit.co/docs "Unofficial Saavn API documentation mirror"
[4]: https://developers.deezer.com/guidelines "Deezer developer guidelines"
[5]: https://developers.deezer.com/termsofuse "Deezer developer Terms of Use"
[6]: https://archive.org/developers/md-read.html "Internet Archive Item Metadata API read documentation"
[7]: https://archive.org/advancedsearch.php "Internet Archive Advanced Search API"


Internet Archive’s Terms make the user responsible for noninfringing use and say users may rely on a declared Creative Commons or other license only to the extent they trust the declaration and declarer; the Archive says it rarely makes the declaration itself. Therefore a license-filtered Internet Archive fallback must label rights as “declared by uploader,” include the source item, and remain best-effort—not present Archive metadata as a legal guarantee. [8]

[8]: https://help.archive.org/help/rights/ "Internet Archive rights guidance"
