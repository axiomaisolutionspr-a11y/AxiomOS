#!/usr/bin/env bash
# Regenerates AxiomAI's own sound effects (no third-party audio).
set -e; cd "$(dirname "$0")"
ffmpeg -v error -y -f lavfi -i "anoisesrc=d=0.6:c=pink:r=48000:a=0.6" -af "highpass=f=300,lowpass=f=6000,afade=t=in:d=0.35:curve=exp,afade=t=out:st=0.35:d=0.25:curve=qsin,aecho=0.6:0.4:40:0.25,volume=0.9" -ac 2 whoosh.wav
ffmpeg -v error -y -f lavfi -i "sine=f=880:d=0.09:r=48000" -f lavfi -i "sine=f=1320:d=0.09:r=48000" -filter_complex "[0][1]amix=inputs=2,afade=t=out:st=0.01:d=0.08:curve=exp,volume=0.5" -ac 2 pop.wav
ffmpeg -v error -y -f lavfi -i "anoisesrc=d=1.2:c=white:r=48000:a=0.25" -af "highpass=f=1200,afade=t=in:d=1.1:curve=exp,afade=t=out:st=1.1:d=0.1,volume=0.6" -ac 2 riser.wav
