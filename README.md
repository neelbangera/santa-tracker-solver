<div align="center">

# 🎅 Santa Tracker Solver

**Six of Google Santa Tracker's games, solved by code and played in the real thing.**

The solvers use no AI models and no GPU cluster: just search, exact math and a lot of profiling.

<img src="docs/media/fling-level8.gif" alt="A present ricocheting off springs and belts, leaving the screen, and dropping into the goal" width="720">

*Present Bounce, level 8. The solver found this shot.*

</div>

## Scoreboard

| Game | What the solver does | Result |
| --- | --- | --- |
| 🎁 **Present Bounce** | Places springs and belts | All 10 levels: fewest blocks, max score (10,904 full run) and a far-flung trick shot each |
| 🔎 **Santa Search** | Finds six characters from a screenshot | 135 of 140 hiding spots on the first click, about 0.15s a map |
| 🐧 **Penguin Dash** | Steers a racing line across ice | All 10 levels in about 90s, matching its own prediction frame for frame |
| 🚪 **Matching** | Plays the memory game | Provably fewest turns on average: 61.45, where perfect luck is 50 |
| 🧊 **Code Lab** | Writes the block program | All 14 levels, shortest possible |
| 🕺 **Code Boogie** | Writes the dance program | All 9 dances, shortest possible |

<table>
<tr>
<td width="50%"><img src="docs/media/santasearch.gif" alt="Santa Search: characters ringed as they are found"><br><b>Santa Search</b> · <a href="recordings/santasearch.mp4">full clip with sound</a></td>
<td width="50%"><img src="docs/media/penguindash.gif" alt="Penguin Dash: the penguin sliding along its route"><br><b>Penguin Dash</b> · <a href="recordings/penguindash.mp4">full clip with sound</a></td>
</tr>
<tr>
<td><img src="docs/media/matching.gif" alt="Matching: doors opening"><br><b>Matching</b> · <a href="recordings/matching.mp4">full clip with sound</a></td>
<td><img src="docs/media/codelab.gif" alt="Code Lab: the elf walking the maze"><br><b>Code Lab</b> · <a href="recordings/codelab.mp4">full clip with sound</a></td>
</tr>
<tr>
<td><img src="docs/media/codeboogie.gif" alt="Code Boogie: two elves dancing the program"><br><b>Code Boogie</b> · <a href="recordings/codeboogie.mp4">full clip with sound</a></td>
<td valign="top"><br><b>Trick shots</b><br>How far off course the present flies before it still lands:<br><br>
<a href="recordings/fling-level1.mp4">L1</a> 441px · <a href="recordings/fling-level2.mp4">L2</a> 1,071 · <a href="recordings/fling-level3.mp4">L3</a> 1,250 · <a href="recordings/fling-level4.mp4">L4</a> 1,135 · <a href="recordings/fling-level5.mp4">L5</a> <b>1,260</b><br>
<a href="recordings/fling-level6.mp4">L6</a> 1,059 · <a href="recordings/trickshot-level7.mp4">L7</a> 803 · <a href="recordings/fling-level8.mp4">L8</a> 816 · <a href="recordings/fling-level9.mp4">L9</a> 1,191 · <a href="recordings/fling-level10.mp4">L10</a> 943</td>
</tr>
</table>

## Run it

Needs macOS, git and Node 22.

```sh
./setup.sh                        # fetches Google's game at a pinned commit and applies the changes
npm run play                      # http://localhost:8100/presentbounce.html (or double-click start.command)
npm run games -- penguindash      # or santasearch, codelab, codeboogie, matching
```

The game server compiles each game the first time it opens, so a start can take a few minutes. If a runner says a game `did not start`, run it again.

Everything runs in a hidden browser. Add `VIDEO=clip.mp4` to record a run with the game's sound.

<details>
<summary><b>Present Bounce commands</b></summary>

```sh
npm run fling -- 7 20             # search level 7 for a far-flung shot, 20 s
npm run search -- speed 7 10      # search level 7 for max score (also: trick)
npm run use -- fling 7            # load that result into the game
npm run verify -- trick 7         # check it wins in the real game
npm run check                     # fast physics vs. the game's own, position by position
npm run check-games               # brute-force the programs, audit Santa Search on every hiding spot
```

</details>

## How it works

### A physics engine 50x faster than the game's

Trick shots are found by dropping the present hundreds of thousands of times. The game's general-purpose Box2D port spends about 82µs a frame, so [`solver/fast.js`](solver/fast.js) rebuilds only what this game needs: one moving present, everything else fixed.

- Flat arrays and reused objects instead of linked lists and constant allocation
- Level shapes prepared once: placing a layout went from 3ms to 0.016ms
- A cheap reach test skips the exact time-of-impact math for anything the present can't hit this frame
- A round present needs no sine or cosine

About **1.3µs a frame**, and `npm run check` compares it with the original, demanding identical positions, not close ones.

### Searching for shots

[`fling.js`](solver/fling.js) is a staged beam search: throw thousands of first springs, keep the best 24, add one block at a time **only along the path the present really takes**, then nudge the winners. A shot counts only if it survives 8 slightly shifted replays. [`search.js`](solver/search.js) uses simulated annealing.

### Where's Waldo, from pixels

[`santasearch.js`](solver/games/santasearch.js) is given what a player is given: a screenshot and six icons. Rare colours count for more than common ones, faces count extra, and whole blocks of the picture are ruled out at once by an upper bound that can never discard the best match. A tint-proof fallback handles characters behind glass.

### A memory game, solved backwards

The game doesn't deal fairly: most levels use a few fixed layouts, and its shuffle sorts with a coin flip, which is lopsided. [`matching.js`](solver/games/matching.js) enumerates every deal with its true odds, then works out the best door to open in every situation. It never looks behind a closed door.

### Penguins and programs

[`penguindash.js`](solver/games/penguindash.js) copies the game's movement rules, floes included, and searches key presses in step, so the first idea to touch the finish is the fastest found. [`programs.js`](solver/games/programs.js) finds the shortest block program, and [`check.js`](solver/games/check.js), which shares none of its search, tries every shorter one.

## Fine print

- Penguin Dash routes and trick shots are the best **found**, not proven best.
- Santa Search was tuned on the same hiding spots it is scored on, so treat 135/140 as optimistic. One spot is never found, and some characters take many clicks.
- It also remembers look-alikes that never count (`results/santasearch_twins.json`).

## Layout

| Folder | What is in it |
| --- | --- |
| `solver/` | The physics harness, the fast engine, the searches, and `games/` |
| `tools/` | Runners that drive the real games, and the checks |
| `overlay/` | Our changes to Google's game |
| `results/` | What the searches found |
| `recordings/` | Clips and the Present Bounce recorder |
| `docs/` | Placement diagrams for solving each level by hand |

## License

The solver code is [MIT](LICENSE). Google's code, art and audio, including what appears in `overlay/game.patch` and the clips, keep their own licenses.

## Credit

The games, art and audio come from [Google Santa Tracker](https://github.com/google/santa-tracker-web): code under Apache 2.0, art and audio under CC BY. This project is not affiliated with Google.
