#!/usr/bin/env bash
# Record a reel scene and turn it into videos:  .claude/skills/reel/make.sh <scene> [music-offset-s] [--dry]
#   ~/Videos/kerfmate-reel-<scene>.mp4        silent (for in-app music on Instagram / TikTok)
#   ~/Videos/kerfmate-reel-<scene>-music.mp4  with the background track, -14 LUFS (YouTube Shorts)
#   ~/Videos/kerfmate-reel-<scene>-cover.png  cover frame
#   .claude/skills/reel/out/<scene>/sheet.png contact sheet to check the result
# --dry only runs the scene and saves snapshots to out/<scene>/shots (no recording, no videos).
# Env: MUSIC (track, default Whistle by Alex Productions in ~/Downloads), VIDEOS (output dir, default ~/Videos).
set -euo pipefail
SKILL="$(cd "$(dirname "$0")" && pwd)"
ROOT="$(cd "$SKILL/../../.." && pwd)"
SCENE="${1:?usage: make.sh <scene> [music-offset-s] [--dry]}"
OFFSET="7.15"
DRY=""
for a in "${@:2}"; do [[ "$a" == "--dry" ]] && DRY="--dry" || OFFSET="$a"; done
MUSIC="${MUSIC:-$HOME/Downloads/Vlog & Happy Lofi (Music For Videos) - Whistle by Alex Productions.mp3}"
VIDEOS="${VIDEOS:-$HOME/Videos}"
OUT="$SKILL/out/$SCENE"
NAME="kerfmate-reel-$SCENE"

[[ -d "$SKILL/node_modules/playwright" ]] || (cd "$SKILL" && pnpm install --silent)

# the app on port 5199 (started here if it isn't running, and stopped again at the end)
STARTED=""
if ! curl -s -o /dev/null http://localhost:5199/; then
  (cd "$ROOT" && exec pnpm dev --port 5199 --strictPort >/dev/null 2>&1) &
  STARTED=$!
  for _ in $(seq 1 60); do curl -s -o /dev/null http://localhost:5199/ && break; sleep 0.5; done
fi
cleanup() { [[ -n "$STARTED" ]] && pkill -f "vite --port 5199" || true; }
trap cleanup EXIT

(cd "$SKILL" && node "scenes/$SCENE.mjs" $DRY)
if [[ -n "$DRY" ]]; then echo "snapshots: $OUT/shots"; exit 0; fi

node "$SKILL/build.cjs" "$OUT"
mkdir -p "$VIDEOS"
ffmpeg -loglevel error -y -f concat -safe 0 -i "$OUT/list.txt" \
  -vf "fps=30,scale=1080:1920:flags=lanczos,format=yuv420p" \
  -c:v libx264 -preset slow -crf 17 -profile:v high -movflags +faststart -an "$VIDEOS/$NAME.mp4"
D=$(ffprobe -v error -show_entries format=duration -of csv=p=0 "$VIDEOS/$NAME.mp4")
FO=$(awk -v d="$D" 'BEGIN { printf "%.3f", d - 1.5 }')

# music: from OFFSET, faded out over the last 1.5 s, two-pass loudness normalisation to -14 LUFS
PRE="atrim=start=$OFFSET:duration=$D,asetpts=PTS-STARTPTS,afade=t=in:d=0.04,afade=t=out:st=$FO:d=1.5"
J=$(ffmpeg -hide_banner -nostats -i "$MUSIC" -af "$PRE,loudnorm=I=-14:TP=-1.5:LRA=11:print_format=json" -f null - 2>&1 | sed -n '/^{/,/^}/p')
g() { echo "$J" | python3 -c "import json,sys; print(json.load(sys.stdin)['$1'])"; }
ffmpeg -loglevel error -y -i "$VIDEOS/$NAME.mp4" -i "$MUSIC" -filter_complex \
  "[1:a]$PRE,loudnorm=I=-14:TP=-1.5:LRA=11:measured_I=$(g input_i):measured_TP=$(g input_tp):measured_LRA=$(g input_lra):measured_thresh=$(g input_thresh):offset=$(g target_offset):linear=true,aresample=44100[a]" \
  -map 0:v -map "[a]" -c:v copy -c:a aac -b:a 192k -shortest -movflags +faststart "$VIDEOS/$NAME-music.mp4"
ffmpeg -loglevel error -y -ss 0.9 -i "$VIDEOS/$NAME.mp4" -frames:v 1 "$VIDEOS/$NAME-cover.png"

# contact sheet: 12 frames across the video
ARGS=() ; FILTER=""
for i in $(seq 0 11); do
  t=$(awk -v d="$D" -v i="$i" 'BEGIN { printf "%.2f", 0.4 + (d - 0.8) * i / 11 }')
  ffmpeg -loglevel error -y -ss "$t" -i "$VIDEOS/$NAME-music.mp4" -frames:v 1 -vf scale=180:-1 "$OUT/sheet_$i.png"
  ARGS+=(-i "$OUT/sheet_$i.png")
done
ffmpeg -loglevel error -y "${ARGS[@]}" -filter_complex "hstack=inputs=12" "$OUT/sheet.png"

LUFS=$(ffmpeg -hide_banner -nostats -i "$VIDEOS/$NAME-music.mp4" -af ebur128 -f null - 2>&1 | grep -E '^\s+I:' | tr -s ' ')
echo "$NAME: $(printf %.1f "$D") s,$LUFS"
echo "videos: $VIDEOS/$NAME.mp4, $VIDEOS/$NAME-music.mp4, cover $VIDEOS/$NAME-cover.png"
echo "check:  $OUT/sheet.png"
