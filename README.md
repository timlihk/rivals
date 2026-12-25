# RIVALS

A first-person shooter that runs in the browser. It is written in plain JavaScript on top of
[three.js](https://threejs.org/) and builds into one self-contained HTML file.

- **Modes**: duel against a bot, 1v1 online, Team Deathmatch, Hold (capture points), Capture the Flag and
  Co-op Survival, up to 4 v 4 with humans and bots.
- **Arenas**: harbour pier, iron bridge, container port, old town, and several maps set in Hong Kong.
- **Play**: simulated bullets with drop and penetration, lean / vault / slide movement, destructible props
  and buildings, weather, drones and other gadgets, touch controls for tablets, English and Simplified Chinese.

## Build and run

You need [Node.js](https://nodejs.org/) 22 or newer.

    npm install        # esbuild and three.js
    npm run build      # writes rivals.html
    npm run serve      # http://localhost:8080

For solo play you can also open `rivals.html` directly in Chrome. To play together on one network, run the
server and open the address it prints for the other device, then use **Play Together** or the four-letter code.

    npm run dev                                   # unminified build
    node build.mjs --out=preview/check.html       # build somewhere else
    npm test                                      # unit tests

The single file uses the built-in look and synthesised sound. The full version adds asset packs (scanned surfaces,
real weapon and vehicle models, recorded sound), which load from `packs/` next to the page:

    node build.mjs --packs --out=preview/packs.html
    cp preview/packs.html rivals.html
    rm -rf packs && cp -R preview/packs packs
    npm run serve

`server.js` has no dependencies. It serves the page and relays matches; its limits are environment variables
at the top of the file. `edge/src/` is the same relay written for Workers and Durable Objects; bring your own
configuration if you want to host it.

## Controls

| Action | Keyboard and mouse |
|---|---|
| Move / sprint | `WASD` / `Shift` |
| Jump, vault | `Space` |
| Crouch, slide | `C` (while sprinting: slide) |
| Lean | `Q` / `E` |
| Fire / aim | left / right mouse button |
| Zoom, hold breath | wheel or `+` `-` / `Shift` while scoped |
| Reload, grenade | `R`, `G` |
| Weapons | `1` `2` `3`, wheel, `X` for the last one |
| Scoreboard, pause | `Tab`, `Esc` |

Keys can be rebound. The full list, with the touch controls, is under **Controls** in the game.

## Layout

- `src/` game code, `src/main.js` is the entry point; `src/config*.js` hold the tunable numbers
- `assets/` models, textures, sounds and map data; `build.mjs` bundles them
- `tools/` asset preparation, checks and the screenshot harness; `test/` the test suite

Some comments mention design notes and tools that are not part of this repository.

## Credits

Every third-party asset, with author, source, licence and changes, is listed in [CREDITS.md](CREDITS.md) and in
the in-game **Credits** panel. Keep those notices if you redistribute the game: some assets are CC BY 4.0 or MIT.
Map data © [OpenStreetMap](https://www.openstreetmap.org/copyright) contributors, ODbL 1.0.

This is an independent fan-made project. Weapon and place names belong to their owners, who are not affiliated
with it.

## License

The code is MIT licensed (see `LICENSE`). Third-party models, textures, sounds and map data keep their own licences, listed in `CREDITS.md`; the MIT licence does not cover them.
