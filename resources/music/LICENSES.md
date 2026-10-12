# Bundled music beds

Every file in this folder must have a row here before it ships.

| File | Title | Author | Source | License | Retrieved |
|---|---|---|---|---|---|
| `kornevmusic-upbeat-happy-corporate-487426.mp3` | Upbeat Happy Corporate | KornevMusic | https://pixabay.com/music/-487426/ | Pixabay Content License | 2026-08-20 |
| `paulyudin-background-background-music-574010.mp3` | Background Music | PaulYudin | https://pixabay.com/music/-574010/ | Pixabay Content License | 2026-08-20 |

> Both tracks were downloaded from Pixabay by the repo owner on 2026-08-20 (copied from the
> `create-product-demo-video` skill's assets); the filenames are Pixabay's `artist-title-id` download
> convention, kept as-is because the id is the provenance. The license page itself was not loaded
> during commit (Pixabay blocks automated fetches), so the row records the owner's retrieval, not an
> independent check. Confirm the track page if you redistribute.

## Replix music names → files

The app offers four beds; there are two licensed tracks, so two names are derived variants made at
render time with ffmpeg (the Pixabay Content License allows modification). Mapping lives in
`src/main/render/audio.ts` (`TRACKS`).

| Name | Track | Start | Processing |
|---|---|---|---|
| `soft-focus` | `paulyudin-background-background-music-574010.mp3` | 0 s | none |
| `calm-drive` | `paulyudin-background-background-music-574010.mp3` | 38 s | `atempo=0.94` (6% slower, same pitch), `lowpass=6.5 kHz` (warmer) |
| `bright-start` | `kornevmusic-upbeat-happy-corporate-487426.mp3` | 0 s | none |
| `pulse` | `kornevmusic-upbeat-happy-corporate-487426.mp3` | 26 s | `atempo=1.05` (5% faster), `bass=+4 dB @110 Hz` (punchier) |

Every bed is looped if shorter than the video, faded in 1.5 s / out 2.5 s, normalised to −18 LUFS
(−22 LUFS under narration), scaled by `musicVolume` and ducked under narration when `duck` is on.

## Adding a track

1. Download from a source that states the license on the page (Pixabay Music, Free Music Archive
   per-track CC, incompetech.com CC-BY with credit, or something you own outright).
2. Save it here, add the row above (`Source` = the page you read the license on), and map a name to
   it in `TRACKS`.
3. Good beds: 60 s+ (looping seams are audible), no vocals, no hard drops, flat dynamics.
