# First/Third Shooter Core: design

Status: **accepted** (merged in v0.2.1; updated in v0.3.0, 9 Dec 2026). Decisions marked *proposed* were accepted when this document was merged.

Research behind this document: [Shooter research](https://claude.ai/artifact/4Y3paEzCzfS9WY6P7n5fQ8)
(five research passes plus a verification pass) and the [Kenney asset index](kenney-index.md).

## 1. Summary

A reusable base for small shooters that run in a phone's browser, where the player can
switch between first-person and third-person views at any time. It is built on this repo's
existing engine (plain three.js, TypeScript, Vite, GitHub Pages) and uses Kenney's CC0 3D
assets for characters, weapons and levels. The first game built on it is an arena shooter
against waves of enemies.

We keep our engine and add shooter pieces to it one pull request at a time. No open-source
three.js shooter is plain three.js, built for phones, offers both views and fits our
download limit, so nothing is adopted wholesale (research, section "Verdict").

## 2. Goals and non-goals

Goals:

- Plays well with two thumbs on a phone in landscape; keyboard, mouse and controller work too.
- Switching between first and third person is instant to trigger, smooth to watch, and
  never moves the aim.
- Feels good: every shot, hit and kill has sound and visual feedback.
- Starts fast on a mobile connection and holds a steady frame rate on a mid-range phone.
- Every merged pull request is live on the site within minutes and shows its version.
- The shooter pieces are reusable: a second shooter game should need only its own world,
  weapons and rules.

Non-goals (for now):

- Multiplayer or any networking. Nothing is sent or collected (asking first is a repo rule).
- Physics simulation (ragdolls, vehicles, physics props).
- Large open worlds; arenas are small.
- Desktop-first features such as pointer lock as a requirement.
- Native apps.

## 3. Decisions

| # | Decision | Status | Why |
| --- | --- | --- | --- |
| D1 | This repo is a **reusable shooter base**: shooter pieces go in `engine/` with tests; each game is a folder in `play/`. | proposed | "Core" in the name; a second game should be cheap. |
| D2 | Shooters are **landscape only**. In portrait they show a "turn your phone" card. | proposed | Every successful mobile shooter is landscape. iPhone Safari cannot lock orientation or go fullscreen, so we ask rather than force. This overrides the repo's "portrait or landscape" rule for shooter games only. |
| D3 | On touch, **auto-fire is the default**: the gun fires when the crosshair is on an enemy. A manual fire button is an option. | proposed | Fortnite's recommended newcomer mode and Call of Duty: Mobile's simple mode. Touch aiming is imprecise. |
| D4 | **Accept drift from `experiences`.** This repo's engine evolves independently. Useful general fixes may be offered back later, by hand. | proposed | Keeping two engines in sync costs more than it saves at this stage. |
| D5 | **Kenney assets are used liberally** (CC0). Generated geometry remains fine for effects and blockouts. | decided | Owner's direction. |
| D6 | **No physics engine.** Keep the Octree + capsule collision; add three-mesh-bvh only if profiling shows rays are slow; Rapier only for a game that needs rigid bodies, loaded on demand. | proposed | Rapier is 1.2 MB+, Jolt about 0.9 MB; a shooter's movement and hits don't need them. |
| D7 | **WebGL2, not WebGPU.** | proposed | three.js's WebGPU renderer is larger and, in reports through May 2026, slower with many draw calls. |
| D8 | **Enemy AI is written by hand** (state machine, steering, waypoints). No yuka, no navmesh, until a level needs one. | proposed | yuka is unmaintained since 2022; navmesh libraries are 50–270 KB for little gain in a small arena. |

## 4. Budgets

Each budget is checked where it can be measured automatically, and on the owner's phone
for each milestone.

| Budget | Limit | How it is checked |
| --- | --- | --- |
| JavaScript loaded up front, per page | 180 KB gzipped | `npm run check` (existing) |
| Assets for a game's first play | 3 MB transferred | New check in `npm run check` (milestone v0.3) |
| Frame rate | Steady 60 fps on the owner's phone, never below 45 | `?debug` overlay (v0.3) |
| Draw calls | 100 per frame or fewer | `?debug` overlay |
| Active enemies | 15 at 60 fps | `?debug` overlay, milestone v0.5 |
| Sounds at once | 8 | Sound pool cap |
| Pixel ratio | Starts at 1.5 on phones; lowers in 0.25 steps (to 1.0) when frames run slow; recovers slowly | Engine |

The model loader is about 27 KB gzipped (measured: it would take Touch demo from 162 KB to
189 KB), so it and the models always load on demand, behind the loading screen.

## 5. Architecture

### 5.1 What goes where

- **`engine/`**: anything a second shooter would reuse. Each addition comes with a unit test
  in `test/` (repo rule).
- **`play/<game>/`**: the game's world, weapon stats, enemy types, waves, tuning and text.
- **`public/assets/kenney/<pack>/`**: shared Kenney assets, served as they are. Any game may load
  from here. This is the one exception to "experiences are independent".

### 5.2 New engine pieces

| Piece | Responsibility | Milestone |
| --- | --- | --- |
| `firstPersonRig` | Yaw on the body, pitch on the camera (clamped ±85°), eye height, portrait-safe field of view, head bob, landing dip. Registered with `app.addRig`. | v0.3 ✓ |
| `shoulderRig` | Over-the-shoulder camera (0.6 m right, 3 m back), shoulder swap, pulls in at once when a wall intervenes and eases back out, fades the player when very close. | v0.4 ✓ (`ShoulderRig`) |
| `viewSwitch` | Shared yaw and pitch for both rigs; blends camera position over 0.25 s; swaps the gun model and body visibility; the body still casts a shadow in first person (layers, confirmed in r0.187). | v0.4 ✓ (`ViewSwitch`; the game swaps gun and body by `amount`. Body shadow waits until a level uses shadows.) |
| `viewmodel` | Draws the held gun in its own pass after clearing depth, with its own lights and 52° field of view, so it never pokes through walls. Sway and recoil kick. Registered with `app.renderOnTop`. | v0.3 ✓ |
| `fixedStep` | Simulation at a fixed 60 Hz with interpolation, replacing per-frame substeps. | v0.4.1 (with the rest of the mover upgrades) |
| Mover upgrades | Coyote time, jump buffer, step-up for stairs, snap to ground, slope limit, crouch. | Coyote time, jump buffer v0.4 ✓; snap to ground existed; step-up, slope limit, crouch v0.4.1 |
| `hitscan` | Ray against the level, then against enemy hitboxes (body capsule plus head sphere); nearest hit wins. | v0.3 ✓ |
| `hitboxes` | Simple shapes attached to a character, made 10–20% generous for touch. Shapes and multipliers exist since v0.3; attaching them to animated characters is v0.5. | v0.5 |
| `aimAssist` | Slowdown near targets, snap on aim, light magnetism, auto-fire test; measured in degrees; strength per input device. | v0.5 |
| `pools` | Reusable tracers, muzzle flashes, impact marks and sparks, created at load. | v0.3 ✓ (tracers, impacts, flash) |
| `shake` upgrade | "Trauma" model that decays, applied after the camera rig, never to the aim. | v0.7 |
| `assets` | On-demand model loading (glTF, meshopt), progress on the loading screen, caching, one shared copy per model. | With the first Kenney pack (moved from v0.3: no assets yet) |
| `debugOverlay` | `?debug` shows fps, frame time, draw calls, triangles and pixel ratio. | v0.3 ✓ |
| `orientationGate` | Portrait card for landscape-only games (`app.landscapeOnly()`). | v0.3 ✓ |

### 5.3 Frame order

input → fixed-step simulation (movement, AI, projectiles) → aim assist → camera rig →
effects → render the world → clear depth → render the held gun → HUD.

## 6. Controls

Landscape layout, defaults (research, section "Controls"):

- **Left 40% of the screen:** floating move stick. Pushing it to the rim sprints.
- **Right side:** drag anywhere to look.
- **Fire** low on the right. Holding it keeps aiming; a drag that started elsewhere never fires.
  With auto-fire on (default on touch), the button is still there for manual shots.
- **Aim** above Fire: tap toggles aim-down-sights (narrower view, slower look, snap onto a target).
- **Jump** and **Crouch** at the right edge; **Reload** small (also automatic when empty).
- **Weapon** name and ammo at top centre: tap to switch weapon.
- **1P/3P** button top right.
- Options (in the engine's existing panel): auto-fire, aim assist strength, look and aim
  sensitivity, invert, left-handed, head bob, shake, gyro aim (off by default; asks permission on tap).

Keyboard, mouse and controller mappings come from the engine's control scheme as usual.
Aim assist is off for a mouse.

## 7. Combat

- **Shots** go from the camera through the crosshair, so you hit what you aim at. The muzzle
  is only where the tracer starts.
- **Hitboxes:** body capsule and head sphere per enemy; headshots do 2× damage.
- **Weapons** are data in the game folder: damage, fire rate, magazine, reload time, spread,
  recoil pattern, range, model, sound. Spread grows while firing and the crosshair shows it.
- **Projectiles** (later weapons) sweep from their last position each step; splash damage
  falls off with distance and is blocked by walls.
- **Feedback:** hit marker with a tick, a different marker and sound for kills, impact marks,
  muzzle flash, small screen shake.

## 8. Enemies

A state machine per enemy: patrol → alert → chase → attack → cover → hurt → dead. Each sees
within a range and view cone, confirmed by a line-of-sight ray a few times a second. It moves
by steering between hand-placed waypoints (shortest paths found at load), avoids walls and
keeps apart from other enemies. Cover is a set of marked spots.

## 9. Assets

- **Source:** Kenney packs (CC0). Shortlist for the first game from the
  [index](kenney-index.md): Blaster Kit (guns), Animated Characters (player and enemies),
  Space Station Kit or Mini Arena (level), Survival Kit (cover props), Crosshair Pack,
  Input Prompts, Splat Pack.
- **Getting them:** kenney.nl blocks cloud machines. The owner provides packs (local copy, or
  uploaded to an `incoming/` folder on GitHub); a pull request then unpacks, selects,
  compresses and removes the rest. Kenney's licence file stays beside each pack.
- **Format:** glTF binary (`.glb`) compressed with gltfpack (meshopt); textures stay as Kenney's
  small PNG colour maps. No Draco or KTX2 (their decoders are 75 KB and 260 KB).
- **Budget:** 3 MB per game's first play (section 4). Models are shared through the loader
  cache, and repeated props are drawn instanced.
- **Checks:** the render check fails if any model fails to load. A credits line in each game
  names Kenney.
- **Index:** [kenney-index.md](kenney-index.md) is a first pass (77 packs from Kenney's itch.io
  account). The full catalogue comes from the owner's local copy.

## 10. Quality

- **Unit tests** for every engine piece (repo rule).
- **Render check** (existing) on every pull request: each game loads, draws, starts and takes input.
- **On the phone:** each pull request says what to try and what should happen. The `?debug`
  overlay makes the phone report its own numbers.
- **Performance targets** in section 4 are part of each milestone's definition of done.

## 11. Process

- One change per pull request, small enough to review on a phone.
- Each pull request raises `version` in `package.json`, adds a line to `CHANGELOG.md`, and
  says how to test it on the phone. The gallery shows version, designation and build time.
- Pull requests are merged only with green checks. Turning on branch protection for `main`
  would enforce that; it is a repository setting, so it needs the owner's go-ahead.
- This document is updated in the same pull request as any change that contradicts it.

## 12. Milestones

| Version | Milestone | Done when |
| --- | --- | --- |
| 0.2.1 | This design | Merged. |
| 0.3 | First person in an arena | Walk and look in a box arena in landscape; shoot targets with hit markers, sound and impact marks; held gun (stand-in until the Blaster Kit arrives); `?debug` overlay; portrait card. 60 fps on the owner's phone. |
| 0.4 ✓ | Third person | Shoulder camera with wall collision; 1P/3P button with a blend that keeps the aim; player model (stand-in); coyote time and jump buffer. |
| 0.4.1 | Mover | Step-up for stairs, slope limit, crouch; fixed timestep. |
| 0.5 | Enemies | Animated enemies with hitboxes and headshots; patrol, chase and attack; health and damage; auto-fire and aim assist. 15 enemies at 60 fps. |
| 0.6 | A game | Waves, score, game over and restart through the engine's game flow; ammo and health pickups. |
| 0.7 | Feel | Recoil, spread, shake, landing dip, head bob, a second weapon, gyro option, assist strength option. |

## 13. Risks and open questions

- **Owner's phone model** is unknown; it is the reference device for every frame-rate target.
- **Kenney character animations:** which packs include run, shoot and death animations decides
  how enemies look and move. To confirm from the local copy.
- **Auto-fire feel** may make the game too easy; tuned in v0.5.
- **iPhone limits:** no fullscreen or orientation lock; Safari's bottom bar takes space. Controls
  stay clear of the safe areas.
- **Asset size creep** with liberal Kenney use; held back by the 3 MB check (added with the first pack).
- **Shared engine size:** every page loads the shared engine chunk. The heaviest page is Arena at 166.9 KB of 180 (the hidden demos that pushed it to 178.9 KB were removed in 0.3.1). Shooter-only modules must stay free of module-level side effects (mark scratch objects `/* @__PURE__ */`) so they load only in games that use them.

## 14. References

- [three.js games_fps](https://threejs.org/examples/games_fps.html): Octree + capsule collision, camera rotation order `YXZ`.
- [three-mesh-bvh](https://github.com/gkjohnson/three-mesh-bvh), [three-player-controller](https://github.com/hh-hang/three-player-controller), [BVHEcctrl](https://github.com/pmndrs/BVHEcctrl), [dive](https://github.com/Mugen87/dive)
- [Rapier character controller](https://rapier.rs/docs/user_guides/javascript/character_controller)
- [Call of Duty: Mobile controls](https://blog.activision.com/call-of-duty/2019-10/Getting-a-Grip-on-the-Call-of-Duty-Mobile-Controls), [Fortnite mobile fire modes](https://www.epicgames.com/help/c-202300000001636/c-202300000001721/how-do-i-change-my-fire-mode-on-fortnite-mobile-a202300000011946)
- [GDC: Techniques for Building Aim Assist](https://gdcvault.com/play/1017942/Techniques-for-Building-Aim-Assist), [GDC: Juicing Your Cameras](https://gdcvault.com/play/1023146/Math-for-Game-Programmers-Juicing)
- [Fix Your Timestep](https://gafferongames.com/post/fix_your_timestep/), [Source player movement](https://developer.valvesoftware.com/wiki/Player_movement)
- [MDN: DeviceOrientationEvent.requestPermission](https://developer.mozilla.org/en-US/docs/Web/API/DeviceOrientationEvent/requestPermission_static)
