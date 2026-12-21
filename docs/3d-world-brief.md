# Brief: drivable 3D portfolio (inspired by bruno-simon.com)

The prompt Claude wrote for itself before building the new portfolio.

## Prompt

> Rebuild Abdulg'affor Azimov's portfolio as a small 3D world you explore by driving a car,
> in the spirit of bruno-simon.com, without copying its look or assets.
>
> **Stack.** Static site, no build step, so it still deploys as plain files: three.js r186
> and cannon-es 0.20 from jsDelivr through an import map. Everything else is code in this repo.
>
> **Identity.** Tashkent, not a generic toy world: warm sand ground, turquoise and deep blue
> majolica-tile accents (Registan), a red car with a white racing stripe (the same car as
> his pixel-art experiment). Big blocky letters "AZYMV" at the start, built from voxels so
> they match the chunky look. Soft daylight, long-ish shadows, flat-shaded low-poly shapes.
>
> **Driving.** Raycast-vehicle physics: arrows or WASD to drive, Space to brake, R to put
> the car back on its wheels, Enter to open what you are standing on. On touch screens, show
> on-screen buttons. The camera follows from a fixed high angle and eases, never snaps.
>
> **World layout (one loop around the start).**
> 1. Start: the AZYMV letters (knockable), a controls hint painted on the ground.
> 2. Projects: one area per project with its screenshot on a billboard.
>    Second Smile (clinic platform: React, Node.js, MongoDB, Tailwind; links to
>    second-smile.uz and GitHub) and Img2PDF (Telegram bot: Python, Bot API, PDF tooling;
>    private, screens only). Driving onto the area and pressing Enter opens a panel.
> 3. Skills: a tower of labelled crates (React, Node.js, MongoDB, Python, Tailwind, Git, AI)
>    to knock down.
> 4. Profile and education: an "About" area (photo, short bio) and a TUIT sign.
> 5. Contact: ground tiles for Email, GitHub, LinkedIn, Telegram, Instagram; Enter opens the link.
> 6. Playground: bowling pins, because knocking things over is the point.
>
> **Content** comes from the old static site, which this replaces. Panels are real HTML over the
> canvas, so text stays readable, selectable and keyboard-accessible.
>
> **Race track.** A stadium-shaped circuit south of the contact area with red and white kerbs,
> cones and a chequered start line. Crossing the line starts a lap timer; a lap counts only after
> passing the three checkpoints. Best lap is remembered in the browser.
>
> **Quality bar.** 60 fps on a mid laptop: capped pixel ratio, one shadow-casting light,
> merged voxel geometry, few draw calls. No console errors. Test by actually driving:
> forward, turning both ways, reverse, reset, opening every panel, and the touch buttons.

## Not doing (yet)

- Sound, a day/night cycle, the Uzbek translation of the 3D panels.

## Round 2 (after comparing with bruno-simon.com)

- **Car:** a low-poly classic 911 (fastback roof, wide rear hips, round "frog-eye" headlights,
  ducktail, full-width rear light bar, five-spoke wheels), in `world/car.js`.
- **Projects booth:** one big screen with prev/next arrows, a title sign and URL plate, and a
  column of thumbnails. Stopping on the Projects pad flies the camera to the booth; arrows,
  clicks on the arrows or thumbnails, Enter for details, Down to drive again.
- **Records:** a lap leaderboard (top ten, three-letter initials, `MM:SS:mmm`), 13 achievements
  with progress bars and toasts, and car paints unlocked by achievement count. All stored in the
  browser (`world/progress.js`); a shared online leaderboard would need a small backend.
- **More game-like world:** orbit camera (drag, wheel), sky gradient, swaying grass, stone paths,
  street lamps, more trees and rocks, domes with minarets, vignette.

## Round 3

- **Race track:** red and white concrete barriers on both edges (compound physics bodies, one
  per stretch), tyre stacks around both hairpins, an entrance gap on the north straight.
- **Contact:** a pedestal per channel with a spinning voxel symbol (@, GH, in, TG, IG) that
  bounces while you stand on its pad.
- **Education:** a TUIT campus building (portico, lit windows, voxel letters, Uzbek flag).
- **Lake:** shader water with foam at the banks, an island with a lighthouse, an arched wooden
  bridge you can drive over. Driving into the water splashes and respawns on the last dry spot.
- **Explosions:** TNT crates on the island, in the playground and by the letters. A hard hit
  sets one off: fireball, smoke, shockwave, a light flash, camera shake, an impulse on every
  nearby body (the car too) and a chain reaction to crates within reach. They respawn.
- **Real car model (optional):** `world/carModel.js` loads a glTF and fits it to the physics
  car; switched on with `CAR_MODEL.enabled` in `world/content.js`, with the CC BY credit shown
  in the menu.

## Round 4

- **Car:** the real "Porsche 911 (930) Turbo 1975" by Lexyc16 (CC BY 4.0, credited in the menu),
  exported from the original .blend to `models/porsche-911.glb` with Blender 4.5: scene lights and
  helpers removed, wheels lightened and pivoted at their centres, 38.5k triangles. Its procedural
  Blender materials don't export, so `world/main.js` assigns web materials by name (the body is
  the paint, so paint rewards still work). The physics wheels are moved to the model's wheels and
  drive their spin and steering.
- **Weather and time:** `world/weather.js` cycles day → sunset → night → dawn and picks clear,
  rain or storm. Rain streaks, wet ground, stars, glowing lamp halos and car headlights at night,
  lightning bolts with a sky flash and sparks (a strike near TNT sets it off). Menu → World picks
  a fixed time or weather.
- **Bowling:** a lane with gutters, arrows, a foul line, a backstop, a purple ball to push into
  the pins; pins and ball reset 8 s after a throw once the car backs off.

## Round 5

- **Camera:** a chase camera behind the car (pitch ~24°, 12.5 units back) that follows the car's
  heading; drag to look around (eases back while driving), wheel zoom limited to 7–20.
- **Island in the sea:** the world ends at a wavy coastline with a beach and the same water
  shader out to the horizon; the edge walls are gone; driving into the sea splashes and respawns.
- **Nature:** trees (round, pine, twisted), rocks, bushes, flowers, ferns from Quaternius'
  Stylized Nature MegaKit (CC0), optimized with gltf-transform (256 px WebP textures, 3.5 MB),
  drawn as instanced meshes. Leaf textures skip mipmaps so leaves don't vanish at a distance.
- **Grass trails:** wheels paint into a 256×256 texture over the island; the grass shader flattens
  and tilts blades there, and the texture fades so the grass stands back up over ~30 s.
- **Thunder:** each strike shakes the camera and jolts the canvas (CSS), unless reduced motion.
- **TNT:** 16×16 pixel-art faces in the classic block-game style (red sides with a white TNT band,
  grey top with a fuse).
- **Path stones:** no longer placed on pads, painted signs or the bowling lane, where they flickered.

## Round 6

- **TUIT:** only the A-corpus (main building with the columned portico) cut out of the campus
  Revit/Blender model with Blender (exterior only, cropped by bisecting, decimated), compressed with
  meshopt to 0.9 MB (`models/tuit-a.glb`).
- **Experience:** a signboard timeline with pads (content in `EXPERIENCE`, to be filled from LinkedIn).
- **Race:** starts only from the red start pad with Enter: grid placement, 3-2-1 countdown, Esc quits.
- **Bowling:** plank lane, gutters, lathe-turned pins, ball with finger holes, scoreboard, and a
  big STRIKE! / N PINS / GUTTER! call-out after each throw.
- **Landmarks (built in code):** TV Tower, Chorsu, a Registan-style portal, the Mustaqillik globe,
  Minor Mosque, an old-town cluster.
- **Grass:** dense patches only; **plazas:** stone-tile discs around the areas.
- **Trees:** leaves don't cast shadows (blob shadows instead) and each tree has a full canopy of
  low-poly foliage blobs, since the model's leaf cards read thin at a distance.
- **Contact:** extruded brand logos (Simple Icons, CC0 artwork) on pedestals.
- **Controls corner:** giant keyboard and joystick; Enter opens the controls list.
- **Map:** a kiosk showing the island map; Enter opens it full size with "you are here".
- **Tyre tracks:** the grass texture is 768² and wheels stamp 0.32 m wide, so tracks follow the tyres.

## Round: full QA pass (2026-12-17)

Test hooks (in `window.__world`): `tick(n)` runs the game n fixed steps without drawing,
`snapCamera()`, `trackAt`, `trackProject`, `lastSafe`. With them, scripted tests ran:
an autopilot lap (passes, ~69 s, over the bridge), every marker reachable and opening the
right thing, ramming every movable object, driving/brake/reverse measurements, water,
ocean respawn, flips, high-centring, 30+ random drives, and a collider audit comparing
what is visible at car height with what is solid.

Fixed in this round:
- reverse had no speed limit (reached 20 m/s); now 6 m/s. Brakes ~1 g, gentle coasting.
- respawn after the sea used a stale spot forever after the first dip (timer left negative).
- car could be stuck high-centred (on a barrier, a stage edge): auto-moves to the last spot
  where all four wheels were down; bumpers raised so low steps don't catch them.
- tyre-track texture used three's partial uploads, which only work for RGBA rows: WebGL
  rejected every upload. Now full uploads, at most 15 per second.
- water waves were in local space, so overlapping lake/pond/channel surfaces crossed and
  sand showed through troughs; waves are now in world space and smaller, water raised.
- foam line across channel mouths removed; channel ends reach into the lake.
- rocks had sphere colliders smaller than the rock; now cylinders the size you see.
- tent, tube man, beach-spot and lantern colliders matched to their meshes.
- trees/rocks no longer land on plazas (one blocked the lake bridge).
- trees, plants and canopies split into 64 m cells so off-screen ones are culled:
  ~1.55 M triangles per frame down to ~0.4–0.5 M.
- race clock counts game time (pauses with the game); "Pole position" under 65 s
  (the lap is 810 m, 54 s at top speed); "Cone collector" needs all 9 cones.
- career stones lead the car instead of covering it; the year counter rides beside it.

## Round: LinkedIn experience, sound, loading screen (2026-12-18)

- Experience now comes from linkedin.com/in/azimov-dev: TUIT Laboratory Engineer (Sep 2026 –
  now), Laboratory Manager (May – Sep 2026), Software Engineer internship (Jun – Jul 2026),
  Najot Ta'lim Full Stack Engineer Student (Dec 2022 – Aug 2023). Dates are to the month
  (`from`/`to` as year + month fraction); the timeline moved south of contact, 9 m a year.
- Sound (`world/audio.js`, files in `sounds/`, made with earshot): engine loop pitched by
  speed, tyre squeal, knocks by impact, splashes, TNT, thunder, countdown, finish fanfare,
  achievement, horn (H), UI clicks, birds/wind/rain beds following the weather, a music loop.
  Sound and music switches in the top bar and the World tab, remembered per browser.
- Loading screen (brand, a little car on a filling road, stage text), then the intro card
  arrives in steps.

## Performance round (Firefox ESR 140, Intel Iris Xe, 1920x1080)

Measured with `?bench` (world/bench.js: drives in circles and reports frame times to a local
collector on port 8782; `&res=1` pins the resolution, `&aa=0|1` forces MSAA, `&grass=0.5`,
`&gbasic=1`, `&shadow=0` isolate costs).

| Setup at full resolution | fps |
| --- | --- |
| Before (MSAA on, per-pixel lit grass) | 32 |
| MSAA off | 44–48 |
| MSAA off, grass shaded per vertex | 56 |
| MSAA off, no grass at all | 58 |

- Grass is lit per vertex on an unlit material: Bruno's light/shadow-colour mix with one
  sun-shadow lookup per blade root. Lamps no longer light the grass (the ground still does).
- MSAA is off on integrated/mobile GPUs (WEBGL_debug_renderer_info: Intel, Mesa, Mali, ...).
- Adaptive resolution compares the median frame time with the display refresh (taken from
  steady seconds, snapped to common rates); the old rule (mean < 13.5 ms) could never climb
  on a 60 Hz screen, so one slow second left the page blurry for good.
- Shadows cost little (about 1 fps); the shadow pass already redraws only every 2nd frame.
