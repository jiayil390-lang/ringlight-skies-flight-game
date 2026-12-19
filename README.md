# Ringlight Skies — thread the golden rings

[![make.fun · best-flight-game-20261219-1200](https://make.fun/badge/best-flight-game-20261219-1200.svg)](https://make.fun/bounty/best-flight-game-20261219-1200?utm_source=github&utm_medium=readme&utm_campaign=best-flight-game-20261219-1200)
[![rank](https://make.fun/badge/best-flight-game-20261219-1200/jiayil390-lang/ringlight-skies-flight-game/rank.svg)](https://make.fun/bounty/best-flight-game-20261219-1200/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=best-flight-game-20261219-1200)
[![reward](https://make.fun/badge/best-flight-game-20261219-1200/jiayil390-lang/ringlight-skies-flight-game/reward.svg)](https://make.fun/bounty/best-flight-game-20261219-1200?utm_source=github&utm_medium=readme&utm_campaign=best-flight-game-20261219-1200)

An original dusk flight game for the
[make.fun](https://make.fun/c/best-flight-game-20261219-1200)
"Make the best flight game" bounty. Chase view over a patchwork valley at
sunset — aurora ribbons, floating lighthouse islands, a winding river and a
lit home runway sliding past below. **Thread your little plane through 12
golden rings before the daylight runs out.**

## How it plays

- **◎ Golden rings** — fly through the center to score; dead-center is a
  PERFECT. Every ring in a row grows your **combo** and the points with it.
- **★ Star shards** — scoop them up for +50 each.
- **☁ Storm orbs** — crackling thunderheads that cost one of your three
  hearts. Lose them all, or run out the 90-second daylight, and the flight
  is over.
- **Instruments lit** — altitude, speed and heading gauges plus an
  artificial horizon that banks with the plane; score, combo, ring progress,
  hearts and timer stay on the HUD.
- **Grade** — victory and defeat screens tally score, rings, stars and best
  combo, with an S/A/B/C/D grade and a one-click restart.
- **Sound** — synthesized WebAudio chimes that climb the scale with your
  combo, storm thuds and a victory fanfare (mutable, `M`). No audio files.
- **Controls** — mouse steers, or `W`/`A`/`S`/`D` / arrow keys; `Space`
  boosts (faster rings, bigger speed), `P` pauses, `Enter` starts/restarts.
  The first ring is already in sight when you take off.

No frameworks, no images, no network requests: it plays offline from
`file://` in a desktop browser. `?seed=<n>` gives a reproducible sky.

## Source layout

- `game/index.html` — title, victory/defeat and pause screens, control hints
- `game/style.css` — dusk glass panels, gradient title, big takeoff button
- `game/sound.js` — WebAudio sound effects, no audio files
- `game/game.js` — chase-view flight, ring/star/storm logic, combo scoring,
  layered scenery (aurora, islands, patchwork valley, river, runway), HUD
  instruments, keyboard + mouse input
- `main.ts` — hand-in program: copies `game/` + `screenshots/` to the
  output and writes `dossier.json` via `vendor/makefun-game.ts`
  (the official make.fun kit library, copied unchanged)

## Run it

Open `game/index.html` in desktop Chrome, or serve the folder:

```sh
python3 -m http.server --directory game 8080
# then visit http://localhost:8080
```

Build the hand-in dossier locally:

```sh
mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts
```

## License

MIT — see `LICENSE`.
