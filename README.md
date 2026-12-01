# Lumen Courier

An original, self-contained arcade game about carrying the last twelve memories of a fading sky archive back to its beacon. Recover four signal shards in each of three sectors, weave past the sentries, and make it home.

## Play

- **Move:** WASD or arrow keys. On a phone, hold the direction buttons.
- **Dash:** Space, or tap **DASH**. A dash gives a short burst and brief protection; it recharges in 1.8 seconds.
- **Pause / resume:** P, Escape, or the pause button.
- **Goal:** Collect four signal shards in each of three sectors. Sentries cost one hull; you begin with three. A close dodge earns a small score bonus. Hull is repaired between sectors.
- **Settings:** Adjust music and effects volume, mute all sound, or choose Calm, Standard, or Storm flight profiles.

The game saves your best score and settings in this browser. It does not require an account, send gameplay data anywhere, or load third-party assets. All art is drawn on the canvas and all sound is synthesized locally by the browser.

## Run locally

Open `index.html` in a current browser. For a local web server, run `python -m http.server 8000` in this folder, then open `http://localhost:8000`.

## Edit the game

- `index.html` contains the screens, buttons, and HUD.
- `style.css` controls colors, layout, and the mobile touch controls.
- `game.js` contains movement, collisions, sector progression, scoring, procedural visuals, and generated audio.

To change difficulty, edit the `profiles` values in `game.js`. To add a sector, update `sectorNames` and `sectorSubtitles`, then adjust the three-sector check in `nextSector()`. No build step or package installation is needed.

## Publish for free

This is a static site and can be hosted by GitHub Pages. Create a GitHub repository, upload these four files to its root, then in the repository open **Settings → Pages**, select **Deploy from a branch**, choose `main` and `/(root)`, and save. GitHub Pages will provide a free `github.io` address when its deployment finishes. A custom domain is not needed.
