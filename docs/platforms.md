# Platform fit: the numbers and where they came from

The platform-fit read (`scripts/watchplatform.mjs`, PLAN R-135) holds a video against YouTube
Shorts, TikTok, Instagram Reels and a regular YouTube upload: shape, length, resolution,
loudness, and whether burnt-in text or most of the picture's detail sits under the app's
buttons and caption. It writes `platform` in design.json and a "Platform fit" section in
summary.md.

Every number below was read from the page named, on 2026-12-05. Platforms change these (Shorts
went from 60 s to 3 minutes on 2024-10-15; Meta moved its Reels safe zone in March 2026), so
they live in one table, `PLATFORMS` in the module, with the page and the date beside each. When
one changes, change it there and here, with the new date.

## What is the platforms' own word and what is not

| Number | Source | Kind |
|---|---|---|
| Shorts: up to 3 minutes, square or vertical | YouTube Help, [Understand three-minute YouTube Shorts](https://support.google.com/youtube/answer/15424877) ("up to three minutes", "a square or vertical aspect ratio"; uploads after 2024-10-15) | published |
| YouTube: 15 minutes until the account is verified; 12 hours or 256 GB | YouTube Help, [Upload videos longer than 15 minutes](https://support.google.com/youtube/answer/71673) | published |
| YouTube: 16:9 standard, 1080p and up, 48 kHz sound | YouTube Help, [Recommended upload encoding settings](https://support.google.com/youtube/answer/1722171) | published |
| TikTok: 10 minutes recorded in the app, 60 minutes uploaded; 1080x1920 at 9:16 | [Kapwing's TikTok size guide](https://www.kapwing.com/resources/the-best-tiktok-video-size-guide-for-2022/) (TikTok's own help pages give the same in the app, not in one page we could cite) | reported |
| Reels: up to 20 minutes in the app; not recommended to non-followers past 3 minutes; 9:16, at least 720 px | [Socialync's Reels specs](https://www.socialync.io/tools/video-specs/instagram-reels), citing Instagram's Help Center and API reference | reported |
| Shorts safe zone, 1080x1920: top 288, bottom 672, left 48, right 192 px | Google Ads Help, [Safe zones for vertical video ads on YouTube](https://support.google.com/google-ads/answer/9128498) (printed on Google's template image; read via [Socialync](https://www.socialync.io/tools/safe-zones/youtube-shorts)) | published, for ads |
| TikTok safe zone, 1080x1920: top 240, bottom 660, left and right 120 px, and the icon column 180 px wide from 1080 px above the bottom | Measured off TikTok's In-Feed standard template ([TikTok ad specs](https://ads.tiktok.com/help/article/video-ads-specifications)) by [ManyPixels](https://www.manypixels.co/blog/social-media-design/tiktok-ad-specs); TikTok prints no pixels | measured, for ads |
| Reels safe zone: top 14%, bottom 35%, sides 6% | Meta's unified Reels safe zone, March 2026, as reported by [Billo](https://billo.app/blog/meta-ads-safe-zones) | reported, for ads |
| About -14 LUFS integrated, under -1 dBTP | YouTube turns loud uploads down to about -14 LUFS and never turns quiet ones up; it has never published the number. TikTok and Instagram level adaptively (xHE-AAC loudness metadata) and publish no target ([Fora Soft's survey, 2026](https://www.forasoft.com/learn/audio-for-video/articles-audio/lufs-targets-per-platform-2026)) | measured by others |

So the safe zones are the ad templates: no platform publishes one for ordinary posts. An
organic post's caption and buttons sit in about the same places, and the ad zones are the only
numbers printed, so the read uses them and says so. They are a guide to where the buttons are,
not a rule the platform enforces.

## How each check is made

- **Shape**: the stored size as a player shows it, turned by a phone's rotation flag and
  stretched by a display aspect in the header. Within 2% of 9:16 (16:9 for YouTube) passes;
  otherwise it says how much of the screen the video fills when the app fits it in. Wider than
  square fails Shorts outright: YouTube files it as a regular video.
- **Length**: the watched span (all of it unless `--from`/`--to`).
- **Resolution**: the short side against 1080; under 720 is called soft.
- **Loudness**: ffmpeg's `ebur128` (BS.1770 integrated loudness and true peak) over the watched
  span. The test makes a 997 Hz tone at amplitude 0.5 and 0.1, which BS.1770 puts at -9.0 and
  -23.0 LUFS, and reads -9.0 and -22.9 through a Vorbis encode.
- **Safe zone**: the video placed on the platform's screen as the app places it (fitted,
  centred), then two things checked against the zones: the still sharp overlays the footage
  read finds (burnt-in captions, logos), each named when a quarter or more of it is under the
  app; and where the picture's detail is (luma gradient summed over every sample on a 36x36
  grid), flagged when the clear middle holds under 40% of its share. The zones are large (61%
  of a Shorts screen), so even detail puts 61% under them and is not flagged; a subject framed
  in the bottom fifth puts all of it there and is.

## What it does not do yet

- Read text. The on-screen text read is being built beside this one; when it lands, its boxes
  go in as `textBoxes` and are checked like the overlays.
- Faces. "Is the face under the buttons" wants the face read's boxes (watchscale.mjs) placed
  the same way.
- Say what length does well. The limits are facts; what length a platform's audience watches
  through is not published and differs by topic. That is audience data, which the owner left
  out of this round.
