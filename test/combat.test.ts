import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { CollisionWorld, hitscan, rayCapsule, raySphere, spreadDirection, type Hitbox } from '../engine/index.js';

const v = (x: number, y: number, z: number): THREE.Vector3 => new THREE.Vector3(x, y, z);
const FORWARD = v(0, 0, -1);

function wallAt(z: number): CollisionWorld {
  const wall = new THREE.Mesh(new THREE.BoxGeometry(20, 20, 1));
  wall.position.set(0, 0, z - 0.5);
  return new CollisionWorld([wall]);
}

function enemy(x: number, z: number): Hitbox<string> {
  return {
    owner: `enemy at ${x},${z}`,
    parts: [
      { name: 'body', zone: { kind: 'capsule', start: v(x, 0.4, z), end: v(x, 1.3, z), radius: 0.35 } },
      { name: 'head', zone: { kind: 'sphere', center: v(x, 1.65, z), radius: 0.2 }, multiplier: 2 },
    ],
  };
}

describe('raySphere', () => {
  it('finds the near surface, and misses spheres to the side or behind', () => {
    expect(raySphere(v(0, 0, 0), FORWARD, v(0, 0, -5), 1)).toBeCloseTo(4);
    expect(raySphere(v(0, 0, 0), FORWARD, v(3, 0, -5), 1)).toBeNull();
    expect(raySphere(v(0, 0, 0), FORWARD, v(0, 0, 5), 1)).toBeNull();
  });
});

describe('rayCapsule', () => {
  it('hits the side of an upright capsule', () => {
    expect(rayCapsule(v(0, 1, 0), FORWARD, v(0, 0, -5), v(0, 2, -5), 0.5)).toBeCloseTo(4.5);
  });

  it('hits the rounded end from above', () => {
    expect(rayCapsule(v(0, 10, -5), v(0, -1, 0), v(0, 0, -5), v(0, 2, -5), 0.5)).toBeCloseTo(7.5);
  });

  it('misses a capsule beside the ray', () => {
    expect(rayCapsule(v(0, 1, 0), FORWARD, v(2, 0, -5), v(2, 2, -5), 0.5)).toBeNull();
  });
});

describe('hitscan', () => {
  it('hits the head for a headshot, with its multiplier', () => {
    const hit = hitscan(v(0, 1.65, 0), FORWARD, 50, null, [enemy(0, -10)]);
    expect(hit?.part?.name).toBe('head');
    expect(hit?.part?.multiplier).toBe(2);
    expect(hit?.distance).toBeCloseTo(9.8);
  });

  it('stops at a wall in front of the target', () => {
    const hit = hitscan(v(0, 1, 0), FORWARD, 50, wallAt(-5), [enemy(0, -10)]);
    expect(hit?.target).toBeNull();
    expect(hit?.distance).toBeCloseTo(5);
    expect(hit?.normal.z).toBeCloseTo(1);
  });

  it('picks the nearest of several targets and skips inactive ones', () => {
    const near = enemy(0, -6);
    const far = enemy(0, -12);
    expect(hitscan(v(0, 1, 0), FORWARD, 50, null, [far, near])?.target).toBe(near);
    near.active = false;
    expect(hitscan(v(0, 1, 0), FORWARD, 50, null, [far, near])?.target).toBe(far);
  });

  it('returns null when nothing is in range', () => {
    expect(hitscan(v(0, 1, 0), FORWARD, 5, null, [enemy(0, -10)])).toBeNull();
  });

  it('follows a zone that moves', () => {
    const target = enemy(0, -10);
    const head = target.parts[1]?.zone;
    if (head?.kind !== 'sphere') throw new Error('expected a head sphere');
    head.center.x = 5;
    expect(hitscan(v(0, 1.65, 0), FORWARD, 50, null, [target])?.part?.name).not.toBe('head');
  });
});

describe('spreadDirection', () => {
  it('stays within the cone and returns the direction itself with no spread', () => {
    expect(spreadDirection(FORWARD, 0).equals(FORWARD)).toBe(true);
    let seed = 1;
    const random = (): number => (seed = (seed * 16807) % 2147483647) / 2147483647;
    for (let i = 0; i < 200; i++) {
      const dir = spreadDirection(FORWARD, 0.05, random);
      expect(dir.length()).toBeCloseTo(1);
      expect(dir.angleTo(FORWARD)).toBeLessThanOrEqual(0.05 + 1e-9);
    }
  });
});
