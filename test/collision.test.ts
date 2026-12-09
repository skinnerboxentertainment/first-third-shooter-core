import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { CollisionWorld } from '../engine/index.js';

const DT = 1 / 60;

function box(width: number, height: number, depth: number, x: number, y: number, z: number): THREE.Mesh {
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(width, height, depth));
  mesh.position.set(x, y, z);
  return mesh;
}

/** A 40 x 40 floor whose top is at y = 0, plus whatever else a test adds. */
function level(...extra: THREE.Object3D[]): CollisionWorld {
  return new CollisionWorld([box(40, 1, 40, 0, -0.5, 0), ...extra]);
}

function run(seconds: number, step: () => void): void {
  for (let t = 0; t < seconds; t += DT) step();
}

describe('CollisionWorld', () => {
  it('finds the nearest surface along a ray, within a distance', () => {
    const world = level();
    const down = new THREE.Vector3(0, -1, 0);
    const hit = world.raycast(new THREE.Vector3(1, 5, 1), down);
    expect(hit?.distance).toBeCloseTo(5);
    expect(hit?.point.y).toBeCloseTo(0);
    expect(world.raycast(new THREE.Vector3(1, 5, 1), down, 3)).toBeNull();
    expect(world.raycast(new THREE.Vector3(1, 5, 1), new THREE.Vector3(0, 1, 0))).toBeNull();
  });

  it('gives the normal of the surface hit, facing the ray', () => {
    const world = level(box(2, 2, 2, 5, 1, 0));
    const floor = world.raycast(new THREE.Vector3(1, 5, 1), new THREE.Vector3(0, -1, 0));
    expect(floor?.normal.y).toBeCloseTo(1);
    const wall = world.raycast(new THREE.Vector3(0, 1, 0), new THREE.Vector3(1, 0, 0));
    expect(wall?.normal.x).toBeCloseTo(-1);
    expect(wall?.normal.length()).toBeCloseTo(1);
  });

  it('includes pieces added later', () => {
    const world = level();
    world.add(box(2, 2, 2, 5, 1, 0));
    const hit = world.raycast(new THREE.Vector3(0, 1, 0), new THREE.Vector3(1, 0, 0));
    expect(hit?.distance).toBeCloseTo(4);
  });
});

describe('Mover', () => {
  it('falls under gravity and comes to rest standing on the floor', () => {
    const mover = level().mover({ position: new THREE.Vector3(0, 3, 0) });
    let landings = 0;
    run(2, () => {
      mover.update(DT);
      if (mover.landed) landings += 1;
    });
    expect(mover.grounded).toBe(true);
    expect(mover.position.y).toBeCloseTo(0, 2);
    expect(mover.velocity.y).toBe(0);
    expect(landings).toBe(1);
    expect(mover.lastLandingSpeed).toBeGreaterThan(5);
  });

  it('walks at the requested speed on the ground', () => {
    const mover = level().mover();
    mover.walk(new THREE.Vector3(4, 0, 0));
    run(1, () => {
      mover.update(DT);
    });
    expect(mover.velocity.x).toBeCloseTo(4, 1);
    expect(mover.position.x).toBeGreaterThan(3);
    expect(mover.position.y).toBeCloseTo(0, 2);
  });

  it('is stopped by a wall and slides along it', () => {
    // Wall face at x = 2.
    const mover = level(box(1, 4, 40, 2.5, 2, 0)).mover();
    mover.walk(new THREE.Vector3(5, 0, 2));
    run(2, () => {
      mover.update(DT);
    });
    expect(mover.position.x).toBeLessThanOrEqual(2 - mover.radius + 0.01);
    expect(mover.position.x).toBeGreaterThan(2 - mover.radius - 0.05);
    expect(mover.position.z).toBeGreaterThan(2);
  });

  it('jumps only from the ground and lands again', () => {
    const mover = level().mover();
    run(0.2, () => {
      mover.update(DT);
    });
    expect(mover.jump()).toBe(true);
    expect(mover.jump()).toBe(false);
    let peak = 0;
    run(2, () => {
      mover.update(DT);
      peak = Math.max(peak, mover.position.y);
    });
    // v^2 / 2g = 81 / 50.
    expect(peak).toBeGreaterThan(1.4);
    expect(peak).toBeLessThan(1.8);
    expect(mover.grounded).toBe(true);
  });

  it('climbs onto a ramp and stays on it walking down', () => {
    // A 20-degree ramp rising toward +x.
    const ramp = box(10, 0.5, 4, 5, 1.6, 0);
    ramp.rotation.z = THREE.MathUtils.degToRad(20);
    const mover = level(ramp).mover({ position: new THREE.Vector3(-2, 0, 0) });
    mover.walk(new THREE.Vector3(3, 0, 0));
    run(3, () => {
      mover.update(DT);
    });
    expect(mover.position.y).toBeGreaterThan(1);
    expect(mover.grounded).toBe(true);

    mover.walk(new THREE.Vector3(-3, 0, 0));
    let airborne = 0;
    run(1.5, () => {
      mover.update(DT);
      if (!mover.grounded) airborne += 1;
    });
    expect(airborne).toBe(0);
  });

  it('still jumps just after walking off a ledge (coyote time), but only once', () => {
    // A 1.6 m high platform ending at x = 0; the mover walks off its edge.
    const mover = level(box(10, 1.6, 10, -5, 0.8, 0)).mover({ position: new THREE.Vector3(-1, 1.6, 0) });
    run(0.3, () => {
      mover.update(DT);
    });
    expect(mover.grounded).toBe(true);
    mover.walk(new THREE.Vector3(4, 0, 0));
    let steps = 0;
    while (mover.grounded && steps++ < 120) mover.update(DT);
    expect(mover.grounded).toBe(false);
    mover.update(DT);
    mover.update(DT);
    expect(mover.jump()).toBe(true);
    expect(mover.velocity.y).toBeGreaterThan(0);
    mover.update(DT);
    expect(mover.jumped).toBe(true);
    // No second jump in the air.
    expect(mover.jump()).toBe(false);
  });

  it('does not jump once coyote time has passed', () => {
    const mover = level(box(10, 1.6, 10, -5, 0.8, 0)).mover({ position: new THREE.Vector3(-1, 1.6, 0), jumpBuffer: 0 });
    run(0.3, () => {
      mover.update(DT);
    });
    mover.walk(new THREE.Vector3(4, 0, 0));
    let steps = 0;
    while (mover.grounded && steps++ < 120) mover.update(DT);
    run(0.2, () => {
      mover.update(DT);
    });
    expect(mover.jump()).toBe(false);
  });

  it('remembers a jump pressed just before landing and jumps on touchdown', () => {
    const mover = level().mover({ position: new THREE.Vector3(0, 1, 0) });
    let landedAt = -1;
    let jumpedAt = -1;
    for (let frame = 0; frame < 120 && jumpedAt < 0; frame++) {
      // Press jump while still falling, about 0.07 s above the floor.
      if (!mover.grounded && mover.position.y < 0.35 && mover.position.y > 0.1 && landedAt < 0) {
        expect(mover.jump()).toBe(false);
        landedAt = 0;
      }
      mover.update(DT);
      if (mover.jumped) jumpedAt = frame;
    }
    expect(landedAt).toBe(0);
    expect(jumpedAt).toBeGreaterThan(0);
    expect(mover.velocity.y).toBeGreaterThan(0);
  });

  it('forgets a jump pressed too long before landing', () => {
    const mover = level().mover({ position: new THREE.Vector3(0, 3, 0) });
    mover.update(DT);
    mover.jump();
    let jumped = false;
    run(1.5, () => {
      mover.update(DT);
      jumped ||= mover.jumped;
    });
    expect(jumped).toBe(false);
    expect(mover.grounded).toBe(true);
  });

  it('stands on a surface that is the highest point of the level', () => {
    // Each platform top (y = 2) is the top of the level. Three's Octree pads its root box
    // only on the low side, so rounding left the top cells ending just below y = 2, the
    // top faces were dropped from the tree, and the mover fell through them.
    const platforms: [THREE.Mesh, THREE.Vector3][] = [
      [box(4, 2, 4, -2, 1, 0), new THREE.Vector3(-1, 2.5, 0)],
      [box(10, 2, 10, -5, 1, 0), new THREE.Vector3(-1, 2.5, 0)],
      [box(4, 2, 4, -2.5, 1, 0), new THREE.Vector3(-1.5, 2.5, 0)],
    ];
    for (const [platform, start] of platforms) {
      const world = level(platform);
      expect(world.raycast(start, new THREE.Vector3(0, -1, 0))?.distance).toBeCloseTo(0.5);
      const mover = world.mover({ position: start });
      run(1, () => {
        mover.update(DT);
      });
      expect(mover.position.y).toBeCloseTo(2, 2);
      expect(mover.grounded).toBe(true);
    }
  });

  it('teleports with velocity cleared', () => {
    const mover = level().mover();
    mover.velocity.set(3, 3, 3);
    mover.teleport(new THREE.Vector3(5, 2, 5));
    expect(mover.position.toArray()).toEqual([5, 2, 5]);
    expect(mover.velocity.length()).toBe(0);
    expect(mover.grounded).toBe(false);
  });

  it('keeps its height at least twice its radius', () => {
    const mover = level().mover({ radius: 0.5, height: 0.2 });
    expect(mover.height).toBe(1);
  });
});
