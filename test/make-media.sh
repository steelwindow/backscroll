#!/bin/sh
# Rebuilds the test media: a video whose words appear only halfway through, one with no words, and one slide.
cd "$(dirname "$0")"
FONT=${FONT:-$(fc-match -f '%{file}' sans:bold)}
ffmpeg -v error -y -f lavfi -i "color=0x2b5f75:s=360x640:d=8:r=10" \
  -vf "drawtext=fontfile=$FONT:text='good morning':fontcolor=white:fontsize=36:x=40:y=280:enable='lt(t,4)',drawtext=fontfile=$FONT:text='hitler was right':fontcolor=white:fontsize=36:x=30:y=280:enable='gte(t,4)'" \
  -c:v libvpx -b:v 200k -g 10 media/video.webm
ffmpeg -v error -y -f lavfi -i "color=0xffffff:s=480x640:d=1" -frames:v 1 \
  -vf "drawtext=fontfile=$FONT:text='one way ticket':fontcolor=black:fontsize=44:x=50:y=250" media/slide.png
ffmpeg -v error -y -f lavfi -i "color=0x754b2b:s=360x640:d=5:r=10" -c:v libvpx -b:v 50k -g 10 media/clean.webm
ffmpeg -v error -y -f lavfi -i "color=0x888888:s=480x480:d=1" -frames:v 1 media/blank.png
