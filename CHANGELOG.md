# Changelog

Each pull request raises `version` in `package.json` and adds a line here.

## 0.4.0
- Arena: third person. VIEW (or V, or Y on a controller) swaps between first person and an over-the-shoulder view; the aim carries across. Stand-in blocky player with walking legs and the gun held out in front.
- Engine: `ShoulderRig`, an over-the-shoulder camera that pulls in at once in front of walls, eases back out, and can swap shoulders.
- Engine: `ViewSwitch` shares yaw and pitch between a `FirstPersonRig` and a `ShoulderRig`, blends between them over 0.25 s, and gives `aimOrigin()` so third-person shots cannot hit anything behind the player.
- Mover: coyote time (a jump still works 0.1 s after walking off a ledge) and jump buffer (a jump pressed up to 0.12 s before landing happens on touchdown); `mover.jumped` reports either.

## 0.3.2
- Fix: a surface at the very top or far edge of a level (such as a platform top that is the highest point) is solid again; movers fell through it and rays passed it. The collision octree's root box is now padded on every side.

## 0.3.1
- Removed the hidden demos Coin rush, Crystal clicker, Gem clicker (Resonance) and Retro pad; Touch demo and Arena remain. Faster CI and about 10 KB more room under the per-page size limit.

## 0.3.0
- New game: **Arena** (`play/arena`), first person on a 60-second target range, landscape only, with a stand-in gun.
- Engine: `FirstPersonRig` (pitch clamp, portrait-safe field of view, head bob, landing dip) via `app.addRig`.
- Engine: `Viewmodel` (held gun drawn after the world with its own camera; sway, bob, kick, muzzle flash) via `app.renderOnTop`.
- Engine: `hitscan` with sphere and capsule hit zones and multipliers; `spreadDirection`; `CollisionWorld.raycast` now returns the surface normal.
- Engine: `Tracers` and `Impacts` pools (one draw call each); `crosshair(hud)` with spread gap and hit marker.
- Engine: `app.landscapeOnly()` with a "turn your phone" card that pauses play; `?debug` shows fps, frame time, draw calls and pixel ratio.
- Controls: a button with `look: true` keeps aiming while held and dragged (the fire button).
- Render check turns the phone for landscape-only games and tests the portrait card.

## 0.2.1
- Design document (`docs/design.md`) and a first Kenney asset index (`docs/kenney-index.md`). No game changes.

## 0.2.0
- Gallery shows version, designation ("Demo"), build time and commit.

## 0.1.x
- Gallery lists only Touch demo; other demos hidden with `"hidden": true` in `meta.json`.
