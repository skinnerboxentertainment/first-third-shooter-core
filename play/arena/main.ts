import * as THREE from 'three';
import {
  FirstPersonRig,
  Impacts,
  ShoulderRig,
  Tracers,
  ViewSwitch,
  Viewmodel,
  createExperience,
  crosshair as makeCrosshair,
  ease,
  hitscan,
  spreadDirection,
  type Hitbox,
} from '../../engine/index.js';

const VERSION = 'v0.4';
const ROUND_SECONDS = 60;
const HALF = 18; // arena half-width in metres
const WALK = 6;
const SPRINT = 8.5;
const RANGE = 80;
const FIRE_RATE = 9; // shots per second
const SPREAD_BASE = 0.004; // radians
const SPREAD_PER_SHOT = 0.004;
const SPREAD_MAX = 0.03;
const SPREAD_RECOVER = 0.08; // radians per second
const TARGETS = 8;
const GUN_SOUND = [0.9, 0.05, 320, 0, 0.01, 0.09, 4, 1.8, -8, 0, 0, 0, 0, 1.2];

const app = createExperience({ storageKey: 'arena', background: 0x9ec6e4, fov: 68 });
app.landscapeOnly();
app.scene.fog = new THREE.Fog(0x9ec6e4, 30, 70);
app.scene.add(new THREE.HemisphereLight(0xeaf4ff, 0x5b6170, 2.3));
const sun = new THREE.DirectionalLight(0xfff1dc, 1.4);
sun.position.set(-8, 14, 6);
app.scene.add(sun);

// Level: floor, outer walls, and cover. All of it is collision.
const level = new THREE.Group();
const materials = {
  floor: new THREE.MeshLambertMaterial({ color: 0x6f7a6b }),
  wall: new THREE.MeshLambertMaterial({ color: 0xc9b99a }),
  crate: new THREE.MeshLambertMaterial({ color: 0xb87a3d }),
  block: new THREE.MeshLambertMaterial({ color: 0x8d97a6 }),
};
function box(w: number, h: number, d: number, x: number, z: number, material: THREE.Material, y = h / 2): void {
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), material);
  mesh.position.set(x, y, z);
  level.add(mesh);
}
box(HALF * 2 + 2, 1, HALF * 2 + 2, 0, 0, materials.floor, -0.5);
for (const side of [-1, 1]) {
  box(HALF * 2 + 2, 4, 1, 0, side * (HALF + 0.5), materials.wall);
  box(1, 4, HALF * 2, side * (HALF + 0.5), 0, materials.wall);
}
const cover: [number, number, number, number, number, keyof typeof materials][] = [
  [1.2, 1.2, 1.2, -4, 6, 'crate'],
  [1.2, 1.2, 1.2, -2.8, 6.3, 'crate'],
  [1.2, 2.4, 1.2, 5, 4, 'crate'],
  [4, 1.1, 0.6, 0, 0, 'block'],
  [0.6, 1.1, 4, -9, -3, 'block'],
  [0.6, 1.1, 4, 9, -3, 'block'],
  [1.6, 3.5, 1.6, -6, -8, 'block'],
  [1.6, 3.5, 1.6, 6, -8, 'block'],
  [1.2, 1.2, 1.2, 11, 8, 'crate'],
  [1.2, 1.2, 1.2, -12, 9, 'crate'],
  [5, 1.1, 0.6, 0, -12, 'block'],
];
for (const [w, h, d, x, z, material] of cover) box(w, h, d, x, z, materials[material]);
// A ramp up to a platform, for a view over the range.
box(3, 1.6, 3, 13, -13, materials.block);
const ramp = new THREE.Mesh(new THREE.BoxGeometry(3, 0.3, 5), materials.block);
ramp.position.set(13, 0.75, -8.6);
ramp.rotation.x = -0.33;
level.add(ramp);
app.scene.add(level);
const world = app.collision(level);

const START = new THREE.Vector3(0, 0, 14);
const body = world.mover({ position: START, radius: 0.35, height: 1.7, jumpSpeed: 8 });
// One aim, two views: first person, or over the shoulder (VIEW switches).
const rig = app.addRig(
  new ViewSwitch(
    app.camera,
    new FirstPersonRig(app.camera, { target: body.position, eyeHeight: 1.55 }),
    new ShoulderRig(app.camera, { target: body.position, pivotHeight: 1.5, side: 0.8, back: 2.8, up: 0.35, world }),
  ),
);

// Stand-in gun built from boxes until the Kenney Blaster Kit model arrives.
const held = new Viewmodel();
held.root.scale.setScalar(0.5);
held.rest.set(0.17, -0.17, -0.4);
app.renderOnTop(held);
const gunDark = new THREE.MeshLambertMaterial({ color: 0x2b2f36 });
const gunAccent = new THREE.MeshLambertMaterial({ color: 0xff8a3d });
for (const [w, h, d, x, y, z, material] of [
  [0.07, 0.09, 0.34, 0, 0, -0.05, gunDark],
  [0.035, 0.035, 0.22, 0, 0.02, -0.3, gunDark],
  [0.05, 0.11, 0.06, 0, -0.08, 0.04, gunDark],
  [0.075, 0.02, 0.18, 0, 0.055, -0.08, gunAccent],
  [0.02, 0.03, 0.02, 0, 0.075, -0.18, gunAccent],
] as const) {
  const part = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), material);
  part.position.set(x, y, z);
  held.root.add(part);
}
const MUZZLE = new THREE.Vector3(0, 0.02, -0.42);
const flash = new THREE.Mesh(
  new THREE.CircleGeometry(0.045, 7),
  new THREE.MeshBasicMaterial({ color: 0xffd27a, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false }),
);
flash.position.copy(MUZZLE);
held.setFlash(flash);

// Stand-in player for third person: blocky body, legs that swing, and the same gun held
// out in front, tilted with the aim.
const player = new THREE.Group();
const suit = new THREE.MeshLambertMaterial({ color: 0x3a8fb7, transparent: true });
const skin = new THREE.MeshLambertMaterial({ color: 0xe0b48a, transparent: true });
const boots = new THREE.MeshLambertMaterial({ color: 0x2b2f36, transparent: true });
const playerMaterials = [suit, skin, boots];
function part(w: number, h: number, d: number, x: number, y: number, z: number, material: THREE.Material, parent: THREE.Object3D): THREE.Mesh {
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), material);
  mesh.position.set(x, y, z);
  parent.add(mesh);
  return mesh;
}
part(0.46, 0.62, 0.26, 0, 1.12, 0, suit, player);
part(0.26, 0.28, 0.26, 0, 1.6, 0, skin, player);
const [leftLeg, rightLeg] = [-0.12, 0.12].map((x) => {
  const hip = new THREE.Group();
  hip.position.set(x, 0.8, 0);
  part(0.17, 0.66, 0.2, 0, -0.36, 0, suit, hip);
  part(0.18, 0.1, 0.26, 0, -0.75, -0.03, boots, hip);
  player.add(hip);
  return hip;
});
const arms = new THREE.Group();
arms.position.set(0, 1.32, 0);
part(0.12, 0.12, 0.42, 0.2, -0.06, -0.2, suit, arms);
part(0.12, 0.12, 0.36, -0.12, -0.08, -0.26, suit, arms);
const carried = new THREE.Group();
carried.position.set(0.12, -0.04, -0.42);
for (const piece of held.root.children) if (piece !== flash) carried.add(piece.clone());
arms.add(carried);
player.add(arms);
app.scene.add(player);
let stride = 0;

const tracers = new Tracers({ width: 0.012 });
const impacts = new Impacts();
app.scene.add(tracers.mesh, impacts.mesh);

// Targets: a board on a post that turns to face the player. The centre is worth triple.
interface Target {
  readonly group: THREE.Group;
  readonly base: THREE.Vector3;
  readonly bull: THREE.Vector3;
  readonly board: THREE.Vector3;
  hitbox: Hitbox<Target>;
  sway: number;
  phase: number;
  respawn: number;
}
const rings = [
  [0.5, 0xf4f1ea],
  [0.34, 0xe0483e],
  [0.15, 0xffd23f],
] as const;
const postMaterial = new THREE.MeshLambertMaterial({ color: 0x4a4f57 });
const ringMaterials = rings.map(([, color]) => new THREE.MeshLambertMaterial({ color }));
const targets: Target[] = [];
for (let i = 0; i < TARGETS; i++) {
  const group = new THREE.Group();
  const post = new THREE.Mesh(new THREE.BoxGeometry(0.08, 1.3, 0.08), postMaterial);
  post.position.y = 0.65;
  group.add(post);
  rings.forEach(([radius], ring) => {
    const disc = new THREE.Mesh(new THREE.CylinderGeometry(radius, radius, 0.06, 28).rotateX(Math.PI / 2), ringMaterials[ring]);
    disc.position.set(0, 1.55, 0.04 + ring * 0.012);
    group.add(disc);
  });
  app.scene.add(group);
  const target: Target = {
    group,
    base: new THREE.Vector3(),
    bull: new THREE.Vector3(),
    board: new THREE.Vector3(),
    hitbox: { owner: null as unknown as Target, parts: [] },
    sway: 0,
    phase: 0,
    respawn: 0,
  };
  target.hitbox = {
    owner: target,
    parts: [
      { name: 'bull', zone: { kind: 'sphere', center: target.bull, radius: 0.17 }, multiplier: 3 },
      { name: 'board', zone: { kind: 'sphere', center: target.board, radius: 0.52 } },
    ],
  };
  targets.push(target);
}
const hitboxes = targets.map((target) => target.hitbox);

const random = (range: number): number => (Math.random() * 2 - 1) * range;
function place(target: Target): void {
  // Somewhere in the arena, clear of the player.
  for (let tries = 0; tries < 20; tries++) {
    target.base.set(random(HALF - 2), 0, random(HALF - 2) - 3);
    if (target.base.distanceTo(body.position) > 8) break;
  }
  target.sway = Math.random() < 0.4 ? 1 + Math.random() * 1.5 : 0;
  target.phase = Math.random() * Math.PI * 2;
  target.respawn = 0;
  target.hitbox.active = true;
  target.group.visible = true;
  target.group.scale.setScalar(0.01);
  app.tweens.to(target.group.scale, { x: 1, y: 1, z: 1 }, { duration: 0.3, ease: ease.backOut });
}

function moveTargets(dt: number): void {
  for (const target of targets) {
    if (target.hitbox.active === false) {
      target.respawn -= dt;
      if (target.respawn <= 0) place(target);
      continue;
    }
    target.phase += dt;
    const g = target.group;
    g.position.copy(target.base);
    if (target.sway > 0) g.position.x += Math.sin(target.phase * 1.4) * target.sway;
    g.rotation.y = Math.atan2(body.position.x - g.position.x, body.position.z - g.position.z);
    g.updateMatrixWorld();
    target.bull.set(0, 1.55, 0.1).applyMatrix4(g.matrixWorld);
    target.board.set(0, 1.55, 0.05).applyMatrix4(g.matrixWorld);
  }
}

const controls = app.controls({
  move: 'stick',
  look: 'drag',
  buttons: [
    { id: 'fire', label: 'FIRE', key: 'KeyF', pad: 'rt', look: true },
    { id: 'jump', label: 'JUMP', key: 'Space', pad: 'a' },
    { id: 'view', label: 'VIEW', key: 'KeyV', pad: 'y' },
  ],
});
const flow = app.flow({
  title: 'Arena',
  hint: 'Shoot the targets; the yellow centre is triple. VIEW swaps first and third person.',
  version: VERSION,
});
const crosshair = makeCrosshair(app.hud);
const timer = app.hud.stat('Time');
let timeLeft = ROUND_SECONDS;
let cooldown = 0;
let spread = SPREAD_BASE;

flow.onStart(() => {
  timeLeft = ROUND_SECONDS;
  body.teleport(START);
  rig.yaw = 0;
  rig.pitch = 0;
  impacts.clear();
  for (const target of targets) place(target);
  app.sound('success');
});
flow.onEnd(() => {
  app.sound(flow.isNewBest ? 'success' : 'powerup');
});

const shotFrom = new THREE.Vector3();
const shotEnd = new THREE.Vector3();
const muzzle = new THREE.Vector3();
function shoot(): void {
  rig.aimOrigin(shotFrom);
  const dir = spreadDirection(rig.forward(), spread);
  const hit = hitscan(shotFrom, dir, RANGE, world, hitboxes);
  if (hit) shotEnd.copy(hit.point);
  else shotEnd.copy(shotFrom).addScaledVector(dir, RANGE);
  if (rig.amount < 0.5) held.muzzleWorld(MUZZLE, app.camera, muzzle);
  else carried.localToWorld(muzzle.copy(MUZZLE));
  tracers.fire(muzzle, shotEnd);
  held.kick(1);
  app.shake.add(0.05);
  app.sound(GUN_SOUND, { pitch: 0.95 + Math.random() * 0.1 });
  spread = Math.min(SPREAD_MAX, spread + SPREAD_PER_SHOT);
  if (!hit) return;

  const target = hit.target?.owner;
  if (!target) {
    impacts.add(hit.point, hit.normal);
    app.burst(hit.point, { color: 0xd8d2c4, count: 6 });
    return;
  }
  const points = hit.part?.multiplier ?? 1;
  const bullseye = points > 1;
  flow.addScore(points);
  crosshair.hit(bullseye ? 'kill' : 'hit');
  app.sound(bullseye ? 'coin' : 'blip');
  app.vibrate(bullseye ? 25 : 12);
  app.burst(hit.point, { color: bullseye ? 0xffd23f : 0xf4f1ea, count: bullseye ? 28 : 14 });
  app.popup(`+${points}`, hit.point, { color: bullseye ? '#ffd23f' : '#ffffff' });
  target.hitbox.active = false;
  target.respawn = 0.9;
  app.tweens.to(target.group.scale, { x: 0.01, y: 0.01, z: 0.01 }, {
    duration: 0.15,
    onComplete: () => {
      if (target.hitbox.active === false) target.group.visible = false;
    },
  });
}

function showPlayer(dt: number, speed: number): void {
  player.position.copy(body.position);
  player.rotation.y = rig.yaw;
  arms.rotation.x = rig.pitch;
  stride += (body.grounded ? speed : 0) * dt * 2.2;
  const swing = body.grounded ? Math.sin(stride) * Math.min(1, speed / WALK) * 0.6 : 0.35;
  if (leftLeg) leftLeg.rotation.x = swing;
  if (rightLeg) rightLeg.rotation.x = body.grounded ? -swing : -0.2;
  // The held gun shows in first person, the body in third. The body fades out when a wall
  // pushes the camera right up behind it.
  const third = rig.amount >= 0.5;
  held.visible = !third;
  const opacity = THREE.MathUtils.clamp((rig.third.distance - 0.5) / 0.7, 0, 1);
  player.visible = third && opacity > 0.05;
  for (const material of playerMaterials) {
    material.opacity = opacity;
    material.depthWrite = opacity > 0.99;
  }
  player.updateMatrixWorld();
}

app.onUpdate((dt) => {
  rig.drive(controls);
  const sprinting = Math.hypot(controls.move.x, controls.move.y) > 0.95;
  body.walk(rig.moveVector(controls.move).multiplyScalar(sprinting ? SPRINT : WALK));
  if (controls.button('jump').justPressed) body.jump();
  if (controls.button('view').justPressed) {
    rig.toggle();
    app.sound('click');
  }
  body.update(dt);
  if (body.jumped) app.sound('jump');
  if (body.landed) {
    rig.land(body.lastLandingSpeed);
    if (body.lastLandingSpeed > 6) app.sound('land');
  }
  const speed = Math.hypot(body.velocity.x, body.velocity.z);
  rig.walk(speed, body.grounded, dt);
  showPlayer(dt, speed);

  moveTargets(dt);
  cooldown -= dt;
  if (controls.button('fire').pressed && cooldown <= 0) {
    cooldown = 1 / FIRE_RATE;
    shoot();
  }
  spread = Math.max(SPREAD_BASE, spread - SPREAD_RECOVER * dt);

  held.update(dt, controls.look, body.grounded ? speed : 0, app.camera.aspect);
  tracers.update(dt);
  crosshair.update(dt);
  // The crosshair gap shows the real spread cone on screen.
  const halfFov = THREE.MathUtils.degToRad(app.camera.fov) / 2;
  crosshair.setGap(4 + (Math.tan(spread) / Math.tan(halfFov)) * (app.view.height / 2));

  timeLeft -= dt;
  timer.set(Math.max(0, Math.ceil(timeLeft)));
  if (timeLeft <= 0) flow.end();
});

app.start();

// Lets a dev-server smoke test read game state from the console.
if (import.meta.env.DEV) Object.assign(window, { demo: { app, flow, body, rig, targets } });
