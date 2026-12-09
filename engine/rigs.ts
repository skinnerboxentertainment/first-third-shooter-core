import * as THREE from 'three';
import type { Vec2 } from '../kit/index.js';

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

/** A camera controller the experience updates once per frame, after game logic. */
export interface Rig {
  update(dt: number): void;
}

/** The parts of `Controls` a rig reads. */
export interface RigInput {
  readonly look: Vec2;
  readonly zoom: number;
}

export interface OrbitRigConfig {
  /** Point the camera circles and looks at. The rig keeps this reference, so moving it moves the camera. */
  readonly target: THREE.Vector3;
  /** Radians around the vertical axis. Default 0.6. */
  readonly yaw?: number;
  /** Radians above the horizon. Default 0.5. */
  readonly pitch?: number;
  readonly distance?: number;
  readonly minDistance?: number;
  readonly maxDistance?: number;
  readonly minPitch?: number;
  readonly maxPitch?: number;
  /**
   * No pitch limits: the camera can tumble over the top and underneath the target and
   * keep going, as when turning an object over in the hand. Default false.
   */
  readonly free?: boolean;
}

/**
 * Circles a target at a distance: third-person follow when the target is a moving
 * character, an object viewer when it is fixed.
 */
export class OrbitRig implements Rig {
  yaw: number;
  pitch: number;
  distance: number;
  /** No pitch limits; see `OrbitRigConfig.free`. Can be changed while running. */
  free: boolean;
  readonly target: THREE.Vector3;
  private readonly camera: THREE.Camera;
  private readonly home: { yaw: number; pitch: number; distance: number };
  private readonly minDistance: number;
  private readonly maxDistance: number;
  private readonly minPitch: number;
  private readonly maxPitch: number;

  constructor(camera: THREE.Camera, config: OrbitRigConfig) {
    this.camera = camera;
    this.target = config.target;
    this.minDistance = config.minDistance ?? 3;
    this.maxDistance = config.maxDistance ?? 20;
    this.minPitch = config.minPitch ?? 0.1;
    this.maxPitch = config.maxPitch ?? 1.4;
    this.free = config.free ?? false;
    this.yaw = config.yaw ?? 0.6;
    this.pitch = this.free ? wrapAngle(config.pitch ?? 0.5) : clamp(config.pitch ?? 0.5, this.minPitch, this.maxPitch);
    this.distance = clamp(config.distance ?? 9, this.minDistance, this.maxDistance);
    this.home = { yaw: this.yaw, pitch: this.pitch, distance: this.distance };
  }

  /** Turns by a `Controls.look` amount. */
  turn(look: Vec2): void {
    if (!this.free) {
      this.yaw -= look.x;
      this.pitch = clamp(this.pitch + look.y, this.minPitch, this.maxPitch);
      return;
    }
    // Past the top the view is upside down, so a sideways drag turns the other way to
    // keep moving with the finger.
    this.yaw += Math.cos(this.pitch) < 0 ? look.x : -look.x;
    this.pitch = wrapAngle(this.pitch + look.y);
  }

  /** Zooms by a `Controls.zoom` factor; above 1 moves closer. */
  zoomBy(factor: number): void {
    if (factor > 0) this.distance = clamp(this.distance / factor, this.minDistance, this.maxDistance);
  }

  /** Applies this frame's look and zoom. */
  drive(input: RigInput): void {
    this.turn(input.look);
    this.zoomBy(input.zoom);
  }

  /** Turns a `Controls.move` vector into a ground direction relative to the camera: y is away from it. */
  moveVector(move: Vec2): THREE.Vector3 {
    const sin = Math.sin(this.yaw);
    const cos = Math.cos(this.yaw);
    return new THREE.Vector3(cos * move.x - sin * move.y, 0, -sin * move.x - cos * move.y);
  }

  /** Returns to the yaw, pitch and distance the rig was created with. */
  reset(): void {
    this.yaw = this.home.yaw;
    this.pitch = this.home.pitch;
    this.distance = this.home.distance;
  }

  update(): void {
    if (!this.free) this.pitch = clamp(this.pitch, this.minPitch, this.maxPitch);
    const flat = Math.cos(this.pitch) * this.distance;
    this.camera.position.set(
      this.target.x + Math.sin(this.yaw) * flat,
      this.target.y + Math.sin(this.pitch) * this.distance,
      this.target.z + Math.cos(this.yaw) * flat,
    );
    // The camera's up is the way the view moves as pitch rises, which turns smoothly
    // over the top instead of flipping where "up" and the view line up. Within the
    // usual limits it leans the same way as world up, so the view looks the same.
    const sinPitch = Math.sin(this.pitch);
    this.camera.up.set(-sinPitch * Math.sin(this.yaw), Math.cos(this.pitch), -sinPitch * Math.cos(this.yaw));
    this.camera.lookAt(this.target);
  }
}

/** An angle wrapped into -π to π, so a long tumble does not grow without bound. */
function wrapAngle(angle: number): number {
  return Math.atan2(Math.sin(angle), Math.cos(angle));
}

export interface TopDownRigConfig {
  /** Point the camera follows. The rig keeps this reference. */
  readonly target: THREE.Vector3;
  /** Camera height above the target. Default 14. */
  readonly height?: number;
  readonly minHeight?: number;
  readonly maxHeight?: number;
  /** How far the camera sits back, as a fraction of its height. 0 looks straight down. Default 0.5. */
  readonly tilt?: number;
  /** How quickly the camera catches up with the target, per second. Default 8. */
  readonly follow?: number;
}

/** Looks down on a target and follows it smoothly; the world's axes stay fixed on screen. */
export class TopDownRig implements Rig {
  height: number;
  readonly target: THREE.Vector3;
  private readonly camera: THREE.Camera;
  private readonly focus: THREE.Vector3;
  private readonly minHeight: number;
  private readonly maxHeight: number;
  private readonly tilt: number;
  private readonly follow: number;

  constructor(camera: THREE.Camera, config: TopDownRigConfig) {
    this.camera = camera;
    this.target = config.target;
    this.focus = config.target.clone();
    this.minHeight = config.minHeight ?? 6;
    this.maxHeight = config.maxHeight ?? 30;
    this.height = clamp(config.height ?? 14, this.minHeight, this.maxHeight);
    this.tilt = config.tilt ?? 0.5;
    this.follow = config.follow ?? 8;
  }

  /** Zooms by a `Controls.zoom` factor; above 1 moves closer. */
  zoomBy(factor: number): void {
    if (factor > 0) this.height = clamp(this.height / factor, this.minHeight, this.maxHeight);
  }

  /** Applies this frame's zoom. Looking around does not apply to a fixed overhead view. */
  drive(input: RigInput): void {
    this.zoomBy(input.zoom);
  }

  /** Turns a `Controls.move` vector into a ground direction: y is up the screen. */
  moveVector(move: Vec2): THREE.Vector3 {
    return new THREE.Vector3(move.x, 0, -move.y);
  }

  update(dt: number): void {
    this.focus.lerp(this.target, 1 - Math.exp(-this.follow * dt));
    this.camera.position.set(
      this.focus.x,
      this.focus.y + this.height,
      this.focus.z + this.height * this.tilt,
    );
    this.camera.lookAt(this.focus);
  }
}

/**
 * Vertical field of view, in degrees, that keeps at least `minHorizontal` degrees across
 * the screen: `base` on wide screens, widened on narrow (portrait) ones, capped at `max`.
 */
export function portraitSafeFov(aspect: number, base = 68, minHorizontal = 75, max = 100): number {
  if (!(aspect > 0)) return base;
  const halfH = THREE.MathUtils.degToRad(minHorizontal) / 2;
  const needed = THREE.MathUtils.radToDeg(2 * Math.atan(Math.tan(halfH) / aspect));
  return Math.min(max, Math.max(base, needed));
}

export interface FirstPersonRigConfig {
  /** The character's feet. The rig keeps this reference, so moving it moves the camera. */
  readonly target: THREE.Vector3;
  /** Height of the eyes above the feet. Default 1.6. */
  readonly eyeHeight?: number;
  /** Radians; 0 looks along -z. Default 0. */
  readonly yaw?: number;
  /** Radians above the horizon. Default 0. */
  readonly pitch?: number;
  /** Largest look up or down, in radians. Default 1.48 (about 85 degrees). */
  readonly maxPitch?: number;
  /** Vertical field of view on wide screens, in degrees; widened on narrow ones. Default 68. */
  readonly fov?: number;
  /** Head bob height at full walking speed, in world units; 0 turns it off. Default 0.03. */
  readonly bob?: number;
}

/** Steps per second of the head bob at a walking speed of 1 unit per second. */
const BOB_RATE = 1.6;
/** Largest landing dip, in world units, and how fast it springs back (per second). */
const DIP_MAX = 0.15;
const DIP_RECOVER = 9;

/**
 * Looks out of a character's eyes: yaw turns the body, pitch tilts the head, clamped so
 * the view never flips. Adds a subtle head bob while walking and a dip on landing.
 */
export class FirstPersonRig implements Rig {
  yaw: number;
  pitch: number;
  eyeHeight: number;
  /** Head bob height at full speed; 0 turns it off. */
  bob: number;
  readonly target: THREE.Vector3;
  private readonly camera: THREE.Camera;
  private readonly maxPitch: number;
  private readonly baseFov: number;
  private bobPhase = 0;
  private bobWeight = 0;
  private dip = 0;
  private dipVelocity = 0;

  constructor(camera: THREE.Camera, config: FirstPersonRigConfig) {
    this.camera = camera;
    this.target = config.target;
    this.eyeHeight = config.eyeHeight ?? 1.6;
    this.maxPitch = config.maxPitch ?? 1.48;
    this.yaw = config.yaw ?? 0;
    this.pitch = clamp(config.pitch ?? 0, -this.maxPitch, this.maxPitch);
    this.baseFov = config.fov ?? 68;
    this.bob = config.bob ?? 0.03;
  }

  /** Turns by a `Controls.look` amount: dragging right turns right, dragging up looks up. */
  turn(look: Vec2): void {
    this.yaw -= look.x;
    this.pitch = clamp(this.pitch - look.y, -this.maxPitch, this.maxPitch);
  }

  /** Applies this frame's look. */
  drive(input: RigInput): void {
    this.turn(input.look);
  }

  /** Turns a `Controls.move` vector into a ground direction: y is where the eyes face. */
  moveVector(move: Vec2): THREE.Vector3 {
    const sin = Math.sin(this.yaw);
    const cos = Math.cos(this.yaw);
    return new THREE.Vector3(cos * move.x - sin * move.y, 0, -sin * move.x - cos * move.y);
  }

  /** Unit vector the eyes look along. */
  forward(target = new THREE.Vector3()): THREE.Vector3 {
    const flat = Math.cos(this.pitch);
    return target.set(-Math.sin(this.yaw) * flat, Math.sin(this.pitch), -Math.cos(this.yaw) * flat);
  }

  /** Tells the rig how fast the character walks on the ground this frame, for the head bob. */
  walk(speed: number, grounded: boolean, dt: number): void {
    const target = grounded ? Math.min(1, speed / 5) : 0;
    this.bobWeight += (target - this.bobWeight) * (1 - Math.exp(-10 * dt));
    if (grounded) this.bobPhase += speed * BOB_RATE * Math.PI * dt;
  }

  /** Dips the view on landing, more for harder landings (downward speed). */
  land(speed: number): void {
    this.dipVelocity -= Math.min(speed, 20) * 0.12;
  }

  /** Current vertical offset of the eyes from bob and landing, for tests and effects. */
  get eyeOffset(): number {
    return Math.sin(this.bobPhase) * this.bob * this.bobWeight + this.dip;
  }

  update(dt: number): void {
    // Critically damped spring back to zero, clamped so a fall never sinks the eyes far.
    const k = DIP_RECOVER;
    this.dipVelocity += (-k * k * this.dip - 2 * k * this.dipVelocity) * dt;
    this.dip = clamp(this.dip + this.dipVelocity * dt, -DIP_MAX, 0);
    this.pitch = clamp(this.pitch, -this.maxPitch, this.maxPitch);
    const side = Math.cos(this.bobPhase * 0.5) * this.bob * 0.5 * this.bobWeight;
    this.camera.position.set(
      this.target.x + Math.cos(this.yaw) * side,
      this.target.y + this.eyeHeight + this.eyeOffset,
      this.target.z - Math.sin(this.yaw) * side,
    );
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
