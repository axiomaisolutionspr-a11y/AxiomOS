#!/usr/bin/env bash
# Side-by-side comparison with audio: left = before, right = after, labels; then the same at half speed,
# cropped to the mouth, so lip timing can be judged frame by frame.
#   bash tools/avatar-neural/compare_video.sh antes.mp4 despues.mp4 salida.mp4 [crop "w:h:x:y" of the mouth area]
set -euo pipefail
A=$1; B=$2; OUT=$3; CROP=${4:-}
FONT=$(dirname "$0")/../video-engine/fonts/Poppins-SemiBold.ttf
lab(){ echo "drawtext=fontfile='$FONT':text='$1':fontsize=46:fontcolor=white:box=1:boxcolor=black@0.55:boxborderw=14:x=(w-tw)/2:y=40"; }
H=960
ffmpeg -v error -y -i "$A" -i "$B" -filter_complex \
 "[0:v]fps=25,scale=-2:$H,$(lab 'ANTES')[a];[1:v]fps=25,scale=-2:$H,$(lab 'DESPUES')[b];[a][b]hstack=inputs=2[v]" \
 -map "[v]" -map 1:a -c:v libx264 -crf 20 -preset veryfast -pix_fmt yuv420p -c:a aac -b:a 160k -shortest /tmp/_cmp_full.mp4
if [ -n "$CROP" ]; then
 ffmpeg -v error -y -i "$A" -i "$B" -filter_complex \
  "[0:v]fps=25,crop=$CROP,scale=-2:$H,$(lab 'ANTES (LENTO)'),setpts=2*PTS[a];[1:v]fps=25,crop=$CROP,scale=-2:$H,$(lab 'DESPUES (LENTO)'),setpts=2*PTS[b];[a][b]hstack=inputs=2[v];[1:a]atempo=0.5[au]" \
  -map "[v]" -map "[au]" -c:v libx264 -crf 20 -preset veryfast -pix_fmt yuv420p -c:a aac -b:a 160k -shortest /tmp/_cmp_slow.mp4
 W=$(ffprobe -v error -select_streams v -show_entries stream=width -of csv=p=0 /tmp/_cmp_full.mp4); W2=$(ffprobe -v error -select_streams v -show_entries stream=width -of csv=p=0 /tmp/_cmp_slow.mp4)
 ffmpeg -v error -y -i /tmp/_cmp_full.mp4 -i /tmp/_cmp_slow.mp4 -filter_complex "[0:v]pad=max($W\,$W2):$H:(ow-iw)/2:0[x];[1:v]pad=max($W\,$W2):$H:(ow-iw)/2:0[y];[x][0:a][y][1:a]concat=n=2:v=1:a=1[v][au]" -map "[v]" -map "[au]" -c:v libx264 -crf 20 -preset veryfast -pix_fmt yuv420p -c:a aac "$OUT"
else
 mv /tmp/_cmp_full.mp4 "$OUT"
fi
echo "$OUT"
