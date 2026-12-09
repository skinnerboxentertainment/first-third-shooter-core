import * as THREE from 'three';
import type { Vec2 } from '../kit/index.js';

/** Largest sway, in radians, and how quickly it follows (per second). */
const SWAY_MAX = 0.08;
const SWAY_FOLLOW = 10;
/** Spring for the recoil kick. */
const KICK_STIFFNESS = 260;
const KICK_DAMPING = 22;

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

/**
 * The gun or hands held in front of a first-person camera. It is drawn in a pass of its
 * own after the world, with the depth cleared, so it never pokes through a wall, and
 * with its own camera, so its size stays the same whatever the world's field of view.
 * Put models in `root`; the camera sits at the origin looking along -z.
 */
export class Viewmodel {
  readonly scene = new THREE.Scene();
  readonly camera = new THREE.PerspectiveCamera(52, 1, 0.01, 20);
  /** Holds the model. Its position is where the gun rests, before sway and kick. */
  readonly root = new THREE.Group();
  /** Hidden in third person, on menus, or when there is nothing to hold. */
  visible = true;
  /** Rest position of the model; `root` is moved around it by sway, bob and kick. */
  readonly rest = new THREE.Vector3(0.22, -0.2, -0.45);
  private readonly sway = new THREE.Vector2();
  private kickOffset = 0;
  private kickVelocity = 0;
  private bobPhase = 0;
  private bobWeight = 0;
  private flashLeft = 0;
  private flash: THREE.Object3D | null = null;

  constructor(options: { readonly flash?: THREE.Object3D } = {}) {
    this.scene.add(new THREE.HemisphereLight(0xffffff, 0x445566, 2.2));
    const sun = new THREE.DirectionalLight(0xffffff, 1.6);
    sun.position.set(0.5, 1, 0.6);
    this.scene.add(sun, this.root);
    if (options.flash) this.setFlash(options.flash);
  }

  /** Uses `object`, placed at the muzzle in `root`'s space, as the muzzle flash shown after each kick. */
  setFlash(object: THREE.Object3D): void {
    if (this.flash) this.root.remove(this.flash);
    this.flash = object;
    object.visible = false;
    this.root.add(object);
  }

  /** Current recoil push back, in world units; springs back to 0. */
  get kickAmount(): number {
    return this.kickOffset;
  }

  /** Current sway angles, for tests. */
  get swayAngles(): Readonly<THREE.Vector2> {
    return this.sway;
  }

  /** Kicks the model back and up, as a shot does. 1 is a rifle shot. */
  kick(strength = 1): void {
    this.kickVelocity += strength * 1.6;
    this.flashLeft = 0.05;
  }

  /**
   * Moves the model for this frame. `look` is the camera turn this frame (radians), so the
   * gun trails behind it; `speed` is walking speed on the ground, for the bob.
   */
  update(dt: number, look: Vec2, speed: number, aspect: number): void {
    if (dt <= 0) return;
    const follow = 1 - Math.exp(-SWAY_FOLLOW * dt);
    const targetX = clamp(-look.y * 0.6, -SWAY_MAX, SWAY_MAX);
    const targetY = clamp(-look.x * 0.6, -SWAY_MAX, SWAY_MAX);
    this.sway.x += (targetX - this.sway.x) * follow;
    this.sway.y += (targetY - this.sway.y) * follow;

    this.kickVelocity += (-KICK_STIFFNESS * this.kickOffset - KICK_DAMPING * this.kickVelocity) * dt;
    this.kickOffset = clamp(this.kickOffset + this.kickVelocity * dt, -0.02, 0.12);

    const weight = Math.min(1, speed / 5);
    this.bobWeight += (weight - this.bobWeight) * (1 - Math.exp(-8 * dt));
    this.bobPhase += speed * 1.6 * Math.PI * dt;
    const bobX = Math.cos(this.bobPhase * 0.5) * 0.012 * this.bobWeight;
    const bobY = Math.abs(Math.sin(this.bobPhase * 0.5)) * 0.01 * this.bobWeight;

    this.root.position.set(this.rest.x + bobX, this.rest.y - bobY, this.rest.z + this.kickOffset);
    this.root.rotation.set(this.sway.x + this.kickOffset * 1.8, this.sway.y, 0);

    this.flashLeft -= dt;
    if (this.flash) {
      this.flash.visible = this.flashLeft > 0;
      if (this.flash.visible) this.flash.rotation.z = Math.random() * Math.PI;
    }

    if (Math.abs(this.camera.aspect - aspect) > 1e-6 && aspect > 0) {
      this.camera.aspect = aspect;
      this.camera.updateProjectionMatrix();
    }
  }

  /** Where the muzzle is in the world, given the world camera, from a point in `root`. */
  muzzleWorld(local: THREE.Vector3, worldCamera: THREE.Camera, target = new THREE.Vector3()): THREE.Vector3 {
    this.root.updateMatrixWorld();
    worldCamera.updateMatrixWorld();
    // The viewmodel camera sits at the origin; treat its space as the world camera's.
    target.copy(local).applyMatrix4(this.root.matrixWorld);
    return worldCamera.localToWorld(target);
  }
}
