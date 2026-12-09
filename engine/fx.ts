import * as THREE from 'three';

const zero = /* @__PURE__ */ new THREE.Matrix4(0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 1);
const up = /* @__PURE__ */ new THREE.Vector3(0, 1, 0);
const tmpQuat = /* @__PURE__ */ new THREE.Quaternion();
const tmpScale = /* @__PURE__ */ new THREE.Vector3();
const tmpPos = /* @__PURE__ */ new THREE.Vector3();
const tmpDir = /* @__PURE__ */ new THREE.Vector3();
const tmpMatrix = /* @__PURE__ */ new THREE.Matrix4();
const tmpColor = /* @__PURE__ */ new THREE.Color();

/** Slot to use next in a ring of `size`, after `index`. */
export function nextSlot(index: number, size: number): number {
  return (index + 1) % size;
}

export interface TracerOptions {
  /** How many can be in flight at once; the oldest is reused. Default 32. */
  readonly count?: number;
  /** Seconds each stays visible while fading. Default 0.08. */
  readonly life?: number;
  /** Thickness in world units. Default 0.025. */
  readonly width?: number;
  readonly color?: THREE.ColorRepresentation;
}

/**
 * Bullet tracers: thin glowing streaks from muzzle to impact that fade in a few frames.
 * One draw call for all of them; nothing is created during play.
 */
export class Tracers {
  readonly mesh: THREE.InstancedMesh;
  readonly life: number;
  private readonly width: number;
  private readonly color: THREE.Color;
  private readonly ages: Float32Array;
  private slot = -1;

  constructor(options: TracerOptions = {}) {
    const count = options.count ?? 32;
    this.life = options.life ?? 0.08;
    this.width = options.width ?? 0.025;
    this.color = new THREE.Color(options.color ?? 0xffe9a8);
    // A unit box along +y from 0 to 1, stretched to each streak's length.
    const geometry = new THREE.BoxGeometry(1, 1, 1).translate(0, 0.5, 0);
    const material = new THREE.MeshBasicMaterial({
      color: 0xffffff,
      transparent: true,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    this.mesh = new THREE.InstancedMesh(geometry, material, count);
    this.mesh.frustumCulled = false;
    this.ages = new Float32Array(count).fill(Infinity);
    for (let i = 0; i < count; i++) {
      this.mesh.setMatrixAt(i, zero);
      this.mesh.setColorAt(i, tmpColor.setRGB(0, 0, 0));
    }
  }

  /** Number of tracers still visible. */
  get active(): number {
    let n = 0;
    for (const age of this.ages) if (age < this.life) n++;
    return n;
  }

  /** Draws a streak from `from` to `to`. */
  fire(from: THREE.Vector3, to: THREE.Vector3): void {
    this.slot = nextSlot(this.slot, this.ages.length);
    tmpDir.subVectors(to, from);
    const length = tmpDir.length();
    if (length < 1e-6) return;
    tmpQuat.setFromUnitVectors(up, tmpDir.divideScalar(length));
    tmpScale.set(this.width, length, this.width);
    this.mesh.setMatrixAt(this.slot, tmpMatrix.compose(from, tmpQuat, tmpScale));
    this.ages[this.slot] = 0;
    this.mesh.instanceMatrix.needsUpdate = true;
  }

  update(dt: number): void {
    let changed = false;
    for (let i = 0; i < this.ages.length; i++) {
      const age = this.ages[i] ?? Infinity;
      if (age === Infinity) continue;
      const next = age + dt;
      if (next >= this.life) {
        this.ages[i] = Infinity;
        this.mesh.setMatrixAt(i, zero);
        this.mesh.instanceMatrix.needsUpdate = true;
      } else this.ages[i] = next;
      const fade = next >= this.life ? 0 : 1 - next / this.life;
      this.mesh.setColorAt(i, tmpColor.copy(this.color).multiplyScalar(fade));
      changed = true;
    }
    if (changed && this.mesh.instanceColor) this.mesh.instanceColor.needsUpdate = true;
  }
}

export interface ImpactOptions {
  /** How many marks stay on surfaces; the oldest is reused. Default 48. */
  readonly count?: number;
  /** Diameter in world units. Default 0.14. */
  readonly size?: number;
  readonly color?: THREE.ColorRepresentation;
}

/**
 * Marks where shots hit the level, lying flat on the surface. The oldest mark is reused
 * once all are placed. One draw call; nothing is created during play.
 */
export class Impacts {
  readonly mesh: THREE.InstancedMesh;
  private readonly size: number;
  private slot = -1;
  private placed = 0;

  constructor(options: ImpactOptions = {}) {
    const count = options.count ?? 48;
    this.size = options.size ?? 0.14;
    const geometry = new THREE.CircleGeometry(0.5, 10);
    const material = new THREE.MeshBasicMaterial({
      color: options.color ?? 0x1a1a1a,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -2,
      depthWrite: false,
    });
    this.mesh = new THREE.InstancedMesh(geometry, material, count);
    this.mesh.frustumCulled = false;
    for (let i = 0; i < count; i++) this.mesh.setMatrixAt(i, zero);
  }

  /** Marks currently placed. */
  get count(): number {
    return this.placed;
  }

  /** Places a mark at `point`, facing along the surface `normal`. */
  add(point: THREE.Vector3, normal: THREE.Vector3): void {
    this.slot = nextSlot(this.slot, this.mesh.count);
    this.placed = Math.min(this.placed + 1, this.mesh.count);
    tmpQuat.setFromUnitVectors(new THREE.Vector3(0, 0, 1), normal);
    tmpPos.copy(point).addScaledVector(normal, 0.005);
    tmpScale.setScalar(this.size * (0.8 + Math.random() * 0.4));
    this.mesh.setMatrixAt(this.slot, tmpMatrix.compose(tmpPos, tmpQuat, tmpScale));
    this.mesh.instanceMatrix.needsUpdate = true;
  }

  /** Removes every mark. */
  clear(): void {
    for (let i = 0; i < this.mesh.count; i++) this.mesh.setMatrixAt(i, zero);
    this.mesh.instanceMatrix.needsUpdate = true;
    this.placed = 0;
    this.slot = -1;
  }
}
