# SPLIT TRACK // Arcade 2D Racing

A fast-paced HTML5 Canvas arcade racer built around a continuous **split-and-merge** dual-track highway mechanic. Choose left or right branches before decision gates lock, dodge dynamic obstacles, flip environmental track switches, build score multipliers, and conquer all six racing sectors.

---

## Key Features

- **Dynamic Split-and-Merge Track Engine (`js/track.js`):** Smooth $C^1$-continuous road curves that periodically split into left and right branches and merge cleanly back together across multi-sequence circuits.
- **Tactical Route Selection (`js/player.js`):** Pre-decision route choosing with keyboard, on-screen route pills, or touch controls; routes lock seamlessly at each fork until the tracks merge.
- **Obstacles, Environmental Hazards & Pickups (`js/obstacles.js`, `js/collision.js`):** Cones, road barriers, roadblocks, moving patrol vehicles, switch-controlled laser gates, pulsing trap zones, full blockades, shimmering decoy bait coins, energy boost orbs, and repair pickups.
- **Complete Real-Time HUD (`js/hud.js`):** Score, sector/level indicator, countdown timer, distance progress, coins collected, score multiplier, route lock indicator, energy bar, health/shields, low-resource warnings, and an interactive **EMP Pulse** override button on supported levels.
- **Procedural Arcade Audio & VFX (`js/audio.js`, `js/game.js`):** Gesture-unlocked Web Audio engine hum reacting to speed/boost, distinct SFX cues (switch, blocked, coin, boost, impact, level complete, championship victory, game over), particle bursts, shockwave rings, speed streaks, and impact screen shake.
- **Persistent Career Progression (`js/storage.js`):** `localStorage` persistence with backup redundancy and integrity validation saving unlocked levels, completed sectors, best scores/ranks, total coins, and audio/control settings.

---

## Controls

| Action | Desktop Keyboard | Mouse / Mobile Touch |
| :--- | :--- | :--- |
| **Steer Left / Right** | `←` / `→` or `A` / `D` | On-screen **◀ / ▶** buttons or tap/drag left/right half of canvas |
| **Select Route (Before Split)** | `Q` / `E` or `1` / `2` | Top-bar **◀ LEFT** / **RIGHT ▶** buttons |
| **Speed Boost** | Hold `Space` or `W` / `↑` | Hold on-screen **BOOST** button |
| **EMP Override (Levels 2, 4–6)** | `F` | Top-bar **EMP [F]** button (costs `15` Energy) |
| **Pause / Resume** | `P` or `Esc` | Top-bar **PAUSE** button |
| **Mute / Unmute Audio** | `M` | Top-bar **AUDIO** button or **Settings** |

---

## Six Racing Sectors -> Eight Racing Sectors

1. **Sector 01 // Track Intro:** Beginner-friendly guided tutorial introducing steering, split decisions, merges, and basic obstacles (`1500m`).
2. **Sector 02 // Reactor Overpass:** Beginner-friendly environmental stage with `5` lives (heart HUD), `120` Energy, wide track switches to disarm laser gates, periodic life recovery pickups, and EMP Pulse (`-15` Energy) (`2200m`).
3. **Sector 03 // Hyper Velocity:** Approachable high-speed challenge with gentler racing pace (`320` base speed), reduced obstacles, wider route decision windows, slower moving hazards, extra life recovery pickups, and up to `4.0x` route score multipliers (`2800m`).
4. **Sector 04 // Dangerous Routes:** Beginner-friendly 4-sequence routing with `4` lives, `120` Energy, fewer traps and blockades, high-contrast hazard labels, wider switches, periodic recovery pickups, and forgiving split windows (`2600m`).
5. **Sector 05 // Survival Endurance:** Approachable endurance sector starting with `7` lives, `140` Energy pool, reduced boost fuel drain, sparser hazards, and generous recovery pickups (`3000m`).
6. **Sector 06 // Final Championship:** Beginner-friendly championship sector with `6` lives and `140` Energy across 5 split-and-merge sequences combining every mechanic, ending at a checkered Championship Finish Line (`3600m`).
7. **Sector 07 // Forest Split Racing:** Scenic forest circuit starting with `7` lives, pine-lined dual tracks, slowly moving wooden barriers, forest stumps, generous reaction windows, and extra-life pickups (`2400m`).
8. **Sector 08 // Grand Racing Finale:** Colorful championship finale starting with `8` lives and `150` Energy, easy combined obstacles, wide switches, coins/fuel/heart pickups, and the full-screen Grand Victory Celebration upon crossing the finish line (`2800m`).

> Clear each sector in sequence to unlock the next one. All settings and progress can be configured or reset (with confirmation) in **Settings**.

---

## Project Structure

```text
index.html          Main HTML5 game shell, HUD, and UI overlays
style.css           Responsive desktop/mobile arcade cabinet styling
README.md           Project documentation and deployment guide
js/
  audio.js          Web Audio synthesizer (engine hum & sound effects)
  levels.js         Independent configurations for Levels 1–6
  storage.js        localStorage persistence, backup recovery & anti-tamper guards
  track.js          Deterministic split-and-merge road generator & renderer
  player.js         Car physics, route locking & boundary clamping
  obstacles.js      Hazards, environmental switches & reward spawner
  collision.js      Shape overlap detection (rect/circle) & curb checks
  hud.js            Data-driven real-time HUD controller
  game.js           Finite StateManager, main loop, scoring & VFX
  main.js           DOM bindings, inputs, navigation screens & boot sequence
```

---

## Running Locally

Zero build tools or backend dependencies are required:

### Option 1 — Open Directly (Static File)
Double-click `index.html` (or open it in any modern Chrome, Edge, Firefox, or Safari browser).

### Option 2 — Local Static Server (Recommended)
Run any static file server from the project root:

```bash
# Python 3
python -m http.server 8080

# Or Node / npx
npx serve .
```

Then open `http://localhost:8080` in your browser.

---

## Deploying as a Static HTML5 Website

Because the game uses standard HTML5, CSS3, and modular IIFE Vanilla JavaScript (`index.html`, `style.css`, `js/*.js`), you can deploy the repository root directly to any static hosting provider:

- **GitHub Pages:** Push the files to your repository and enable Pages from the root directory (`/`).
- **Netlify / Vercel / Cloudflare Pages:** Drag-and-drop or point the site publish directory to `/` with no build command required.
