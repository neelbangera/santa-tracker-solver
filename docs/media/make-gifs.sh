#!/bin/zsh
# Cuts the README's GIFs out of the recordings.
cd "$(dirname "$0")/../.."
gif(){ node_modules/ffmpeg-static/ffmpeg -nostdin -y -loglevel error -threads 4 -ss $2 -t $3 -i recordings/$1.mp4 -vf "fps=$4,scale=$5:-1:flags=lanczos,split[a][b];[a]palettegen=max_colors=128:stats_mode=diff[p];[b][p]paletteuse=dither=bayer:bayer_scale=4:diff_mode=rectangle" docs/media/$1.gif; }
gif fling-level8 0 10 15 720
gif santasearch 80 13 8 560
gif penguindash 44 8 10 420
gif matching 30 8 10 420
gif codelab 40 9 10 420
gif codeboogie 80 8 10 420
