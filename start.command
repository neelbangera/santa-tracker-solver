#!/bin/zsh
# Double-click to play. Close this window to stop.
cd "$(dirname "$0")" || exit 1
(sleep 3; open "http://localhost:8100/presentbounce.html") &
exec npm run play
