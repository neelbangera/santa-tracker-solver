#!/bin/zsh
# Rebuilds game/ on a fresh checkout: Google's source at the commit this was made on, plus our changes.
set -e
cd "$(dirname "$0")"
if [[ ! -d game ]]; then
  git clone --filter=blob:none https://github.com/google/santa-tracker-web.git game
  git -C game checkout -q 3e17e148c06c83b65cfee36ba8b8258c802f6472
  git -C game apply ../overlay/game.patch
  (cd game && npm install)
fi
for f in solutions.js solutions.json; do
  ln -sf ../../../../overlay/$f game/static/scenes/presentbounce/$f
done
npm install
npx playwright install chromium
