#!/usr/bin/env bash
# Prepares a reference video for analysis.
#   bash prep-reference.sh <url-or-file> <outdir>
# Writes into <outdir> (a new, empty folder: downloaded files are untrusted data):
#   ref.mp4          the video (≤1080p, mp4)
#   info.txt         title | duration | size | fps | uploader (URLs only)
#   fps.txt          the frame rate (ffprobe r_frame_rate, e.g. 30/1 or 30000/1001)
#   frames/f_NNNN.jpg  every frame, 960 wide (frame n is at (n-1)/fps s)
#   sheets/s_NN.jpg  contact sheets: 2 fps, 6×3 tiles of 480 px (sheet k covers 9(k-1)…9k s)
#   scenes.txt       hard cuts (pts_time of frames with scene score > 0.25); empty for continuous motion graphics
#   energy.txt       "frame time energy": frame n's mean abs luma difference to frame n-1 (480×270), for beats and holds
#   audio.wav        mono 22.05 kHz, for the audio analyst
set -euo pipefail
src=${1:?usage: prep-reference.sh <url-or-file> <outdir>}
out=${2:?usage: prep-reference.sh <url-or-file> <outdir>}
mkdir -p "$out/frames" "$out/sheets"
if [[ -f "$src" ]]; then
  cp "$src" "$out/ref.mp4"
else
  yt-dlp --no-playlist --print "%(title)s | %(duration)s s | %(width)sx%(height)s | %(fps)s fps | %(uploader)s" --skip-download "$src" > "$out/info.txt"
  yt-dlp --no-playlist -q -f "bv*[height<=1080][ext=mp4]+ba[ext=m4a]/b[ext=mp4]" --merge-output-format mp4 -o "$out/ref.mp4" "$src"
  cat "$out/info.txt"
fi
ffprobe -v error -show_entries stream=codec_type,width,height,r_frame_rate -show_entries format=duration -of compact "$out/ref.mp4"
ffprobe -v error -select_streams v:0 -show_entries stream=r_frame_rate -of csv=p=0 "$out/ref.mp4" > "$out/fps.txt"
ffmpeg -v error -y -i "$out/ref.mp4" -vf "scale=960:-2" -q:v 3 "$out/frames/f_%04d.jpg"
ffmpeg -v error -y -i "$out/ref.mp4" -vf "fps=2,scale=480:-2,tile=6x3" -q:v 3 "$out/sheets/s_%02d.jpg"
# showinfo logs at info level
ffmpeg -hide_banner -v info -i "$out/ref.mp4" -vf "select='gt(scene,0.25)',showinfo" -an -f null - 2>&1 | grep -o "pts_time:[0-9.]*" | cut -d: -f2 > "$out/scenes.txt" || true
ffmpeg -v error -i "$out/ref.mp4" -vf "scale=480:270,format=gray,tblend=all_mode=difference,signalstats,metadata=print:key=lavfi.signalstats.YAVG:file=-" -f null - 2>/dev/null \
  | awk '/pts_time/ { split($0, a, "pts_time:"); t = a[2] } /YAVG/ { split($0, b, "="); n++; printf "%d %.3f %s\n", n + 1, t, b[2] }' > "$out/energy.txt"  # blend k = frames k, k+1
ffmpeg -v error -y -i "$out/ref.mp4" -vn -ac 1 -ar 22050 "$out/audio.wav" || echo "no audio track"
echo "frames: $(ls "$out/frames" | wc -l)  sheets: $(ls "$out/sheets" | wc -l)  cuts: $(wc -l < "$out/scenes.txt")"
