---
name: reel
description: Record short vertical videos (Instagram Reels, TikTok, YouTube Shorts) of Kerfmate in use – a scripted screen recording with captions, timer, cursor, zooms, background music and an end card, plus the post captions. Use when asked to make, record, re-record or change a reel / short / video of the app ("natoč video", "udělej reel", "video na středu").
---

# Kerfmate reels

A scene script drives the real app in a headless browser; the screencast becomes a 1080×1920 video:
captions at the top, the app (1080×1350 iframe) in the middle, the bar "Kerfmate · 3D cabinet design → cut list"
at the bottom, an end card at the close.

```
.claude/skills/reel/
  lib.mjs        stage + helpers (reel(), endCard())
  stage.html     the 1080×1920 page: caption, timer, bottom bar, end card
  scenes/*.mjs   one file per video
  build.cjs      frame timings → ffmpeg list (cuts, fast parts, still pictures)
  make.sh        record → build → encode → music → cover → contact sheet
  out/<scene>/   frames, shots (dry-run snapshots), sheet.png (git-ignored)
```

## Make a video

```bash
.claude/skills/reel/make.sh <scene> --dry          # run without recording, snapshots in out/<scene>/shots
.claude/skills/reel/make.sh <scene> [music-offset] # record; videos land in ~/Videos
```

`make.sh` starts the app on port 5199 if it isn't running (and stops it after) and installs playwright into the
skill folder on first use (pnpm). Outputs: `~/Videos/kerfmate-reel-<scene>.mp4` (silent, for in-app music on
Instagram / TikTok), `…-music.mp4` (with the track, for YouTube Shorts), `…-cover.png`, and
`out/<scene>/sheet.png` (12 frames across the video).

Existing scenes: `dresser`, `wardrobe` (speed demos with timer), `drawers`, `doors` (one feature), `kitchen`,
`wider` (a problem from practice).

## Workflow for a new video

1. **Explore first.** Write a scene that builds the thing and calls `r.snap('…')` at each step; run `--dry` and
   look at the snapshots (Read them). Click positions are app-iframe px – read them off the snapshots. Read the
   dialog/cut-list numbers you want to show from the page (`r.frame().evaluate`, `dlg.locator('table')`) rather
   than typing them into captions; print them with `console.log` to check.
2. **Write the scene** (copy the closest one). Shape that works:
   - hook: the finished result built off camera before `r.startCast()`, caption with a question
     ("Wardrobe + cut list in 30 seconds?"), then `r.resetApp(setup)` – fresh app, setup done off camera;
   - `Step N` captions, one action each, key word in `<em>` (orange);
   - "Every part fits." with `o` (open drawers and doors);
   - the cut list, zoomed on what matters, numbers in the caption;
   - `r.finish(endCard('Line one.', 'Line two.'))` – link `app.kerfmate.com`.
   Speed demos use `r.timerStart()` / `r.timerStop()`; long building parts `r.fast(true, 3)` … `r.fast(false, 3)`;
   things the viewer needn't watch go in `r.offCamera(fn)`.
3. **Dry-run until every snapshot is right**, then record and check `sheet.png` (and single frames with
   `ffmpeg -ss <t> -i video -frames:v 1 x.png` where something happens fast). Captions are English.
4. **Write the post texts** (English): YouTube title (≤ 100 chars, ends with `#shorts`), description (what
   happens, a question, `Try it in your browser: https://app.kerfmate.com`, `Music: Whistle by Alex Productions`,
   3 hashtags), tags (comma list); Instagram caption (hook line, 2–3 sentences, question, "Link in bio.",
   `🎵 Whistle by Alex Productions`, ~8 hashtags); TikTok (one line + question, credit, 4–5 hashtags).
   Only claim what the video shows; never say "free".

Music offsets in the track: `7.15` = from its start (calmer, feature videos), `10.83` = straight into the full
part (speed demos, problems). Loudness is normalised to −14 LUFS.

## Helpers (lib.mjs)

`P(x, y)` app px → stage px (through the current zoom) · `moveTo` / `clickAt` / `clickHere` / `clickEl(loc)` /
`jump` (no visible move) · `at(loc)` element centre in stage px · `zoomTo(origin, s, ms)` (s = 1 back) ·
`caption(step, html)` · `choose(select, label)` · `props(on)` properties panel · `zoomOut(ticks)` ·
`nameProject()` · `hideCursor()` · `snap(label)` · `tool(/^Drawers/)` · `dlg`, `inputs`, `app`, `frame()`, `page`.
`reel(url, { project, flash: true })` – `flash` makes changed cells of a dialog's parts table flash orange.

## Pitfalls (all hit before)

- **Enter in a dialog field confirms the dialog.** Leave number fields with Tab. (The place bar count and the
  properties panel commit with Enter – that's fine there.)
- **Native `<select>` popups don't show in the screencast** – use `r.choose(select, label)`, which draws the list.
- **Wait for a zoom to settle (~950 ms) before clicking**, or the click lands beside the target.
- The screencast sends frames only on change; `build.cjs` keeps still pictures at their real length and only
  shortens jumps over cuts. The last picture (end card) gets 1.5 s.
- New cabinets are placed 200 mm apart; with the room shown (`Room` button, hidden in reels – click it via
  `evaluate(e => e.click())`) they go side by side. Wall units: build them, then lift them in the saved project
  (`localStorage['kerfmate:project']`, panels named "Wall …", `pos.y += 1450`) and reload – see `kitchen.mjs`.
- Doors on a cabinet that has drawers cover only the clicked compartment; without drawers the whole cabinet.
  New carcasses get 1 shelf unless "Number of shelves" is set.
- Opening the properties panel narrows the view: press `f` and zoom out. Its text is small – zoom on the field.
- Hidden side panels in reels: the parts list and properties panel are collapsed by the stage CSS.
- `pageerror … removeChild` is a known harmless app warning (filtered out).
- The app must be served by Vite on 5199 from this checkout; the reel shows whatever the code does now.
