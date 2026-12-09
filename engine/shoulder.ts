import * as THREE from 'three';
import type { Vec2 } from '../kit/index.js';
import { portraitSafeFov, type FirstPersonRig, type Rig, type RigInput } from './rigs.js';

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

/** What the shoulder camera needs from the level to keep out of walls: `CollisionWorld` fits. */
export interface CameraBlocker {
  raycast(origin: THREE.Vector3, direction: THREE.Vector3, far: number): { readonly distance: number } | null;
}

export interface ShoulderRigConfig {
  /** The character's feet. The rig keeps this reference, so moving it moves the camera. */
  readonly target: THREE.Vector3;
  /** Height of the point the camera looks over, above the feet. Default 1.5. */
  readonly pivotHeight?: number;
  /** How far right of the pivot the camera sits, in world units. Default 0.6. */
  readonly side?: number;
  /** How far behind the pivot the camera sits. Default 3. */
  readonly back?: number;
  /** Extra height of the camera above the pivot. Default 0.2. */
  readonly up?: number;
  /** Radians; 0 looks along -z. Default 0. */
  readonly yaw?: number;
  /** Radians above the horizon. Default 0. */
  readonly pitch?: number;
  /** Largest look up or down, in radians. Default 1.2. */
  readonly maxPitch?: number;
  /** Vertical field of view on wide screens, in degrees; widened on narrow ones. Default 68. */
  readonly fov?: number;
  /** Level to keep the camera out of. Without one the camera passes through walls. */
  readonly world?: CameraBlocker | null;
  /** Gap kept between the camera and a wall behind it. Default 0.2. */
  readonly margin?: number;
  /** How quickly the camera eases back out once a wall is gone, per second. Default 5. */
  readonly recover?: number;
}

/** How quickly a shoulder swap slides the camera across, per second. */
const SWAP_RATE = 10;

/**
 * Over-the-shoulder third-person camera. It looks the same way the character aims, from
 * behind and to one side, so the middle of the screen is where shots go. When a wall
 * comes between the character and the camera, the camera jumps in front of it at once and
 * eases back out when the wall is gone.
 */
export class ShoulderRig implements Rig {
  yaw: number;
  pitch: number;
  readonly maxPitch: number;
  readonly target: THREE.Vector3;
  /** Which shoulder: 1 is right, -1 is left. Change with `swapShoulder`. */
  shoulder: 1 | -1 = 1;
  private readonly camera: THREE.Camera;
  private readonly pivotHeight: number;
  private readonly sideOffset: number;
  private readonly back: number;
  private readonly up: number;
  private readonly baseFov: number;
  private readonly world: CameraBlocker | null;
  private readonly margin: number;
  private readonly recover: number;
  private sideBlend = 1;
  /** Fraction of the full offset the camera is out at: below 1 when a wall pulled it in. */
  private reach = 1;
  private readonly pivot = new THREE.Vector3();
  private readonly offset = new THREE.Vector3();
  private readonly direction = new THREE.Vector3();

  constructor(camera: THREE.Camera, config: ShoulderRigConfig) {
    this.camera = camera;
    this.target = config.target;
    this.pivotHeight = config.pivotHeight ?? 1.5;
    this.sideOffset = config.side ?? 0.6;
    this.back = config.back ?? 3;
    this.up = config.up ?? 0.2;
    this.maxPitch = config.maxPitch ?? 1.2;
    this.yaw = config.yaw ?? 0;
    this.pitch = clamp(config.pitch ?? 0, -this.maxPitch, this.maxPitch);
    this.baseFov = config.fov ?? 68;
    this.world = config.world ?? null;
    this.margin = config.margin ?? 0.2;
    this.recover = config.recover ?? 5;
  }

  /** Turns by a `Controls.look` amount: dragging right turns right, dragging up looks up. */
  turn(look: Vec2): void {
    this.yaw -= look.x;
    this.pitch = clamp(this.pitch - look.y, -this.maxPitch, this.maxPitch);
  }

  drive(input: RigInput): void {
    this.turn(input.look);
  }

  /** Turns a `Controls.move` vector into a ground direction: y is where the camera faces. */
  moveVector(move: Vec2): THREE.Vector3 {
    const sin = Math.sin(this.yaw);
    const cos = Math.cos(this.yaw);
    return new THREE.Vector3(cos * move.x - sin * move.y, 0, -sin * move.x - cos * move.y);
  }

  /** Unit vector the camera, and the aim, look along. */
  forward(target = new THREE.Vector3()): THREE.Vector3 {
    const flat = Math.cos(this.pitch);
    return target.set(-Math.sin(this.yaw) * flat, Math.sin(this.pitch), -Math.cos(this.yaw) * flat);
  }

  /** Moves the camera to the other shoulder; it slides across over a few frames. */
  swapShoulder(): void {
    this.shoulder = this.shoulder === 1 ? -1 : 1;
  }

  /** Distance from the pivot to the camera now, shorter when a wall pulled it in. */
  get distance(): number {
    return this.offset.length() * this.reach;
  }

  /** The point the camera looks over: `pivotHeight` above the feet. */
  pivotPoint(target = new THREE.Vector3()): THREE.Vector3 {
    return target.set(this.target.x, this.target.y + this.pivotHeight, this.target.z);
  }

  update(dt: number): void {
    this.pitch = clamp(this.pitch, -this.maxPitch, this.maxPitch);
    this.sideBlend += (this.shoulder - this.sideBlend) * (1 - Math.exp(-SWAP_RATE * dt));
    const pivot = this.pivotPoint(this.pivot);
    const fwd = this.forward(this.direction);
    const cos = Math.cos(this.yaw);
    const sin = Math.sin(this.yaw);
    const side = this.sideOffset * this.sideBlend;
    this.offset.set(cos * side - fwd.x * this.back, this.up - fwd.y * this.back, -sin * side - fwd.z * this.back);

    const full = this.offset.length();
    let allowed = 1;
    if (this.world && full > 1e-6) {
      const hit = this.world.raycast(pivot, this.direction.copy(this.offset).divideScalar(full), full + this.margin);
      if (hit) allowed = clamp((hit.distance - this.margin) / full, 0, 1);
    }
    // In at once so a wall never hides the character; out gently so the view does not jump.
    this.reach = allowed < this.reach ? allowed : this.reach + (allowed - this.reach) * (1 - Math.exp(-this.recover * dt));

    this.camera.position.copy(pivot).addScaledVector(this.offset, this.reach);
    this.camera.up.set(0, 1, 0);
    this.camera.rotation.set(this.pitch, this.yaw, 0, 'YXZ');
    if (this.camera instanceof THREE.PerspectiveCamera) {
      const fov = portraitSafeFov(this.camera.aspect, this.baseFov);
      if (Math.abs(fov - this.camera.fov) > 1e-3) {
        this.camera.fov = fov;
        this.camera.updateProjectionMatrix();
      }
    }
  }
}

export type ViewMode = 'first' | 'third';

export interface ViewSwitchConfig {
  /** View to start in. Default 'first'. */
  readonly mode?: ViewMode;
  /** Seconds the camera takes to move between views. Default 0.25. */
  readonly blend?: number;
}

/**
 * Switches between a first-person and an over-the-shoulder view that share one aim: the
 * yaw and pitch carry across, so the crosshair stays on the same spot through a switch.
 * Add this to the experience instead of either rig; `amount` says how far into third
 * person the camera is, for showing the body or the held gun.
 */
export class ViewSwitch implements Rig {
  readonly first: FirstPersonRig;
  readonly third: ShoulderRig;
  private readonly camera: THREE.Camera;
  private readonly blend: number;
  private current: ViewMode;
  private progress: number;
  private readonly from = new THREE.Vector3();
  private readonly eye = new THREE.Vector3();
  private readonly look = new THREE.Vector3();

  constructor(camera: THREE.Camera, first: FirstPersonRig, third: ShoulderRig, config: ViewSwitchConfig = {}) {
    this.camera = camera;
    this.first = first;
    this.third = third;
    this.blend = Math.max(1e-3, config.blend ?? 0.25);
    this.current = config.mode ?? 'first';
    this.progress = this.current === 'third' ? 1 : 0;
    third.yaw = first.yaw;
    third.pitch = clamp(first.pitch, -third.maxPitch, third.maxPitch);
  }

  get mode(): ViewMode {
    return this.current;
  }

  set mode(mode: ViewMode) {
    this.current = mode;
  }

  /** Switches to the other view. Returns the new one. */
  toggle(): ViewMode {
    this.current = this.current === 'first' ? 'third' : 'first';
    return this.current;
  }

  /** How far into third person the camera is: 0 in first person, 1 in third, eased between. */
  get amount(): number {
    const t = this.progress;
    return t * t * (3 - 2 * t);
  }

  get yaw(): number {
    return this.first.yaw;
  }

  set yaw(value: number) {
    this.first.yaw = value;
    this.third.yaw = value;
  }

  get pitch(): number {
    return this.first.pitch;
  }

  set pitch(value: number) {
    this.first.pitch = value;
    this.third.pitch = value;
    this.sync();
  }

  turn(look: Vec2): void {
    this.first.turn(look);
    this.sync();
  }

  drive(input: RigInput): void {
    this.turn(input.look);
  }

  moveVector(move: Vec2): THREE.Vector3 {
    return this.first.moveVector(move);
  }

  forward(target = new THREE.Vector3()): THREE.Vector3 {
    return this.first.forward(target);
  }

  /** Head bob input; it only shows in first person. See `FirstPersonRig.walk`. */
  walk(speed: number, grounded: boolean, dt: number): void {
    this.first.walk(speed, grounded, dt);
  }

  /** Landing dip; see `FirstPersonRig.land`. */
  land(speed: number): void {
    this.first.land(speed);
  }

  /**
   * Where a shot along the aim should start: on the camera's line of sight, but no nearer
   * the camera than the character, so in third person nothing between the camera and the
   * character's back can be hit.
   */
  aimOrigin(target = new THREE.Vector3()): THREE.Vector3 {
    const fwd = this.forward(this.look);
    this.third.pivotPoint(this.eye);
    const along = Math.max(0, this.eye.sub(this.camera.position).dot(fwd));
    return target.copy(this.camera.position).addScaledVector(fwd, along);
  }

  update(dt: number): void {
    const goal = this.current === 'third' ? 1 : 0;
    const step = dt / this.blend;
    this.progress = goal > this.progress ? Math.min(goal, this.progress + step) : Math.max(goal, this.progress - step);
    this.sync();
    this.third.yaw = this.first.yaw;
    this.first.update(dt);
    this.from.copy(this.camera.position);
    this.third.update(dt);
    this.camera.position.lerpVectors(this.from, this.camera.position, this.amount);
  }

  /** In third person the pitch range is the shoulder camera's, which is narrower. */
  private sync(): void {
    if (this.current === 'third') {
      this.first.pitch = clamp(this.first.pitch, -this.third.maxPitch, this.third.maxPitch);
    }
    this.third.yaw = this.first.yaw;
    this.third.pitch = clamp(this.first.pitch, -this.third.maxPitch, this.third.maxPitch);
  }
}
