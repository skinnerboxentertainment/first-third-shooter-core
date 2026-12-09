import * as THREE from 'three';
import type { CollisionWorld } from './collision.js';

/** A sphere hit zone. `center` is kept by reference, so moving it moves the zone. */
export interface SphereZone {
  readonly kind: 'sphere';
  readonly center: THREE.Vector3;
  radius: number;
}

/** A capsule hit zone between two points, kept by reference. */
export interface CapsuleZone {
  readonly kind: 'capsule';
  readonly start: THREE.Vector3;
  readonly end: THREE.Vector3;
  radius: number;
}

export interface HitPart {
  /** Such as `head` or `body`. */
  readonly name: string;
  readonly zone: SphereZone | CapsuleZone;
  /** Damage or score multiplier for hits here, such as 2 for a headshot. Default 1. */
  readonly multiplier?: number;
}

/**
 * Something that can be shot: a few simple zones rather than its mesh, which is cheaper
 * and fairer on a phone. `owner` is whatever the game wants back on a hit.
 */
export interface Hitbox<T = unknown> {
  readonly owner: T;
  readonly parts: readonly HitPart[];
  /** Hitboxes that are not active are skipped. Default true. */
  active?: boolean;
}

export interface ShotHit<T = unknown> {
  readonly distance: number;
  readonly point: THREE.Vector3;
  /** Surface normal facing the shooter. */
  readonly normal: THREE.Vector3;
  /** The hitbox struck, or null for the level. */
  readonly target: Hitbox<T> | null;
  readonly part: HitPart | null;
}

/** Distance along a unit ray to a sphere, or null if it misses or lies behind. */
export function raySphere(origin: THREE.Vector3, dir: THREE.Vector3, center: THREE.Vector3, radius: number): number | null {
  const ox = origin.x - center.x;
  const oy = origin.y - center.y;
  const oz = origin.z - center.z;
  const b = ox * dir.x + oy * dir.y + oz * dir.z;
  const c = ox * ox + oy * oy + oz * oz - radius * radius;
  if (c <= 0) return 0; // starts inside
  const h = b * b - c;
  if (h < 0) return null;
  const t = -b - Math.sqrt(h);
  return t >= 0 ? t : null;
}

const ba = /* @__PURE__ */ new THREE.Vector3();
const oa = /* @__PURE__ */ new THREE.Vector3();
const closest = /* @__PURE__ */ new THREE.Line3();
const onSegment = /* @__PURE__ */ new THREE.Vector3();

/** Distance along a unit ray to a capsule from `a` to `b`, or null if it misses or lies behind. */
export function rayCapsule(
  origin: THREE.Vector3,
  dir: THREE.Vector3,
  a: THREE.Vector3,
  b: THREE.Vector3,
  radius: number,
): number | null {
  closest.set(a, b);
  closest.closestPointToPoint(origin, true, onSegment);
  if (onSegment.distanceToSquared(origin) <= radius * radius) return 0; // starts inside
  ba.subVectors(b, a);
  oa.subVectors(origin, a);
  const baba = ba.dot(ba);
  if (baba < 1e-12) return raySphere(origin, dir, a, radius);
  const bard = ba.dot(dir);
  const baoa = ba.dot(oa);
  const rdoa = dir.dot(oa);
  const oaoa = oa.dot(oa);
  const qa = baba - bard * bard;
  const qb = baba * rdoa - baoa * bard;
  const qc = baba * oaoa - baoa * baoa - radius * radius * baba;
  const h = qb * qb - qa * qc;
  if (h >= 0 && qa > 1e-12) {
    const t = (-qb - Math.sqrt(h)) / qa;
    const y = baoa + t * bard;
    if (y > 0 && y < baba) return t >= 0 ? t : null;
  }
  // Otherwise the ray can only meet one of the rounded ends.
  const ta = raySphere(origin, dir, a, radius);
  const tb = raySphere(origin, dir, b, radius);
  if (ta === null) return tb;
  if (tb === null) return ta;
  return Math.min(ta, tb);
}

const hitPoint = /* @__PURE__ */ new THREE.Vector3();

function zoneNormal(zone: SphereZone | CapsuleZone, point: THREE.Vector3, dir: THREE.Vector3): THREE.Vector3 {
  const normal = new THREE.Vector3();
  if (zone.kind === 'sphere') normal.subVectors(point, zone.center);
  else {
    closest.set(zone.start, zone.end);
    closest.closestPointToPoint(point, true, onSegment);
    normal.subVectors(point, onSegment);
  }
  if (normal.lengthSq() < 1e-12) normal.copy(dir).negate();
  return normal.normalize();
}

/**
 * Fires an instant shot along `direction` from `origin`, up to `range`. Returns the
 * nearest thing struck, a hitbox part or the level, or null if nothing is in range.
 * The shooter is never hit as long as it is not in `targets`.
 */
export function hitscan<T>(
  origin: THREE.Vector3,
  direction: THREE.Vector3,
  range: number,
  world: CollisionWorld | null,
  targets: readonly Hitbox<T>[],
): ShotHit<T> | null {
  const dir = direction.clone().normalize();
  let best: ShotHit<T> | null = null;
  const wall = world?.raycast(origin, dir, range) ?? null;
  if (wall) best = { distance: wall.distance, point: wall.point, normal: wall.normal, target: null, part: null };
  for (const target of targets) {
    if (target.active === false) continue;
    for (const part of target.parts) {
      const zone = part.zone;
      const t =
        zone.kind === 'sphere'
          ? raySphere(origin, dir, zone.center, zone.radius)
          : rayCapsule(origin, dir, zone.start, zone.end, zone.radius);
      if (t === null || t > range || (best && t >= best.distance)) continue;
      hitPoint.copy(origin).addScaledVector(dir, t);
      best = { distance: t, point: hitPoint.clone(), normal: zoneNormal(zone, hitPoint, dir), target, part };
    }
  }
  return best;
}

/** A direction within `spread` radians of `direction`, spread evenly over the cone's disc. */
export function spreadDirection(direction: THREE.Vector3, spread: number, random: () => number = Math.random): THREE.Vector3 {
  const dir = direction.clone().normalize();
  if (spread <= 0) return dir;
  const up = Math.abs(dir.y) > 0.99 ? new THREE.Vector3(1, 0, 0) : new THREE.Vector3(0, 1, 0);
  const right = new THREE.Vector3().crossVectors(dir, up).normalize();
  const upward = new THREE.Vector3().crossVectors(right, dir);
  const angle = random() * Math.PI * 2;
  const radius = Math.tan(spread) * Math.sqrt(random());
  return dir
    .addScaledVector(right, Math.cos(angle) * radius)
    .addScaledVector(upward, Math.sin(angle) * radius)
    .normalize();
}
