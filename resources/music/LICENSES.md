# Bundled music beds

Every file in this folder must have a row here before it ships.

| File | Title | Author | Source | License | Retrieved |
|---|---|---|---|---|---|
| `kornevmusic-upbeat-happy-corporate-487426.mp3` | Upbeat Happy Corporate | KornevMusic | https://pixabay.com/music/-487426/ | Pixabay Content License | 2026-08-20 |
| `paulyudin-background-background-music-574010.mp3` | Background Music | PaulYudin | https://pixabay.com/music/-574010/ | Pixabay Content License | 2026-08-20 |
| `calm-drive.mp3` | Background Music (variant) | PaulYudin | derived from `paulyudin-background-background-music-574010.mp3` | Pixabay Content License (modification allowed) | 2026-10-12 |
| `pulse.mp3` | Upbeat Happy Corporate (variant) | KornevMusic | derived from `kornevmusic-upbeat-happy-corporate-487426.mp3` | Pixabay Content License (modification allowed) | 2026-10-12 |
| `atlasaudio-advertising-marketing-617541.mp3` | Advertising Marketing | AtlasAudio | https://pixabay.com/music/-617541/ | Pixabay Content License | 2026-11-05 |
| `starostin-presentation-presentation-music-590418.mp3` | Presentation - Presentation Music | STAROSTIN | https://pixabay.com/music/-590418/ | Pixabay Content License | 2026-11-05 |
| `atlasaudio-inspiration-corporate-613522.mp3` | Inspiration Corporate | AtlasAudio | https://pixabay.com/music/-613522/ | Pixabay Content License | 2026-11-05 |
| `folk_tales-corporate-time-566525.mp3` | Corporate - Time | Folk_Tales | https://pixabay.com/music/-566525/ | Pixabay Content License | 2026-11-05 |
| `bombinsound-technology-tech-technology-499582.mp3` | Technology - Tech Technology | BombinSound | https://pixabay.com/music/-499582/ | Pixabay Content License | 2026-11-05 |
| `atlasaudio-digital-technology-617560.mp3` | Digital Technology | AtlasAudio | https://pixabay.com/music/-617560/ | Pixabay Content License | 2026-11-05 |
| `atlasaudio-corporate-ambient-625699.mp3` | Corporate Ambient | AtlasAudio | https://pixabay.com/music/-625699/ | Pixabay Content License | 2026-11-05 |
| `kulakovka-medical-tech-618594.mp3` | Medical Tech | Kulakovka | https://pixabay.com/music/-618594/ | Pixabay Content License | 2026-11-05 |
| `bombinsound-advertising-traveling-571352.mp3` | Advertising - Traveling | BombinSound | https://pixabay.com/music/-571352/ | Pixabay Content License | 2026-11-05 |
| `bombinsound-promo-advertising-music-down-under-588369.mp3` | Promo Advertising Music (Down Under) | BombinSound | https://pixabay.com/music/-588369/ | Pixabay Content License | 2026-11-05 |
| `kulakovka-inspiring-interview-614874.mp3` | Inspiring Interview | Kulakovka | https://pixabay.com/music/-614874/ | Pixabay Content License | 2026-11-05 |

> Both tracks were downloaded from Pixabay by the repo owner on 2026-08-20 (copied from the
> `create-product-demo-video` skill's assets); the filenames are Pixabay's `artist-title-id` download
> convention, kept as-is because the id is the provenance. The license page itself was not loaded
> during commit (Pixabay blocks automated fetches), so the row records the owner's retrieval, not an
> independent check. Confirm the track page if you redistribute.

> The eleven tracks retrieved on 2026-11-05 are Pixabay's files unchanged, downloaded from its CDN
> (`https://cdn.pixabay.com/download/audio/…`) and named in the same `artist-title-id` convention. That day Pixabay,
> read in a browser, showed no AI badge and no Content ID shield for any of them (each track page's JSON-LD had no
> "Content ID Registered" property). The same check found both 2026-08-20 tracks Content ID registered, so a YouTube
> upload with `soft-focus`, `calm-drive`, `bright-start` or `pulse` can get a claim. An uploader can register a track
> later: check its page again before you dispute a claim.

## Replix music names → files

The app offers fifteen beds. Thirteen are licensed files played from the start. The other two are
pre-rendered variants (the Pixabay Content License allows modification), baked once with ffmpeg
and shipped next to the originals. Mapping lives in `src/main/render/audio.ts` (`TRACKS`).

| Name | File | How the file was made |
|---|---|---|
| `soft-focus` | `paulyudin-background-background-music-574010.mp3` | original, from 0 s |
| `calm-drive` | `calm-drive.mp3` | PaulYudin from 38 s, `atempo=0.94` (6% slower, same pitch), `lowpass=6.5 kHz` |
| `bright-start` | `kornevmusic-upbeat-happy-corporate-487426.mp3` | original, from 0 s |
| `pulse` | `pulse.mp3` | KornevMusic from 26 s, `atempo=1.05` (5% faster), `bass=+4 dB @110 Hz` |
| `advertising-marketing` | `atlasaudio-advertising-marketing-617541.mp3` | original, from 0 s (the default, `DEFAULT_OPTIONS.music`) |
| `presentation` | `starostin-presentation-presentation-music-590418.mp3` | original, from 0 s |
| `inspiration` | `atlasaudio-inspiration-corporate-613522.mp3` | original, from 0 s |
| `corporate-time` | `folk_tales-corporate-time-566525.mp3` | original, from 0 s |
| `technology` | `bombinsound-technology-tech-technology-499582.mp3` | original, from 0 s |
| `digital-technology` | `atlasaudio-digital-technology-617560.mp3` | original, from 0 s |
| `corporate-ambient` | `atlasaudio-corporate-ambient-625699.mp3` | original, from 0 s |
| `medical-tech` | `kulakovka-medical-tech-618594.mp3` | original, from 0 s |
| `traveling` | `bombinsound-advertising-traveling-571352.mp3` | original, from 0 s |
| `down-under` | `bombinsound-promo-advertising-music-down-under-588369.mp3` | original, from 0 s |
| `interview` | `kulakovka-inspiring-interview-614874.mp3` | original, from 0 s |

Rebuild either variant from its source (do not re-filter the variant itself):

```bash
ffmpeg -ss 38 -i paulyudin-background-background-music-574010.mp3 -af "atempo=0.94,lowpass=f=6500" -c:a libmp3lame -b:a 256k -ar 44100 -ac 2 calm-drive.mp3
ffmpeg -ss 26 -i kornevmusic-upbeat-happy-corporate-487426.mp3 -af "atempo=1.05,bass=g=4:f=110" -c:a libmp3lame -b:a 256k -ar 44100 -ac 2 pulse.mp3
```

Every bed is looped if shorter than the video, faded in 1.5 s / out 2.5 s, normalised to −18 LUFS
(−22 LUFS under narration), scaled by `musicVolume` and ducked under narration when `duck` is on.

## Adding a track

1. Download from a source that states the license on the page (Pixabay Music, Free Music Archive
   per-track CC, incompetech.com CC-BY with credit, or something you own outright).
2. Save it here, add the row above (`Source` = the page you read the license on), and map a name to
   it in `TRACKS`.
3. Good beds: 60 s+ (looping seams are audible), no vocals, no hard drops, flat dynamics.
4. Add its id to `Music` and `TRACKS` here (`src/shared`) and in `packages/api-interfaces`, with the `lufs` there too.
   Put its first 16 s in `apps/frontend/public/samples/music/<id>.mp3` for the web Audio tab
   (`ffmpeg -t 16 -i <file> -map 0:a -c copy <id>.mp3`) and add a row to that folder's `LICENSES.md`.
