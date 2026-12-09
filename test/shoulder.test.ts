import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { CollisionWorld, FirstPersonRig, ShoulderRig, ViewSwitch } from '../engine/index.js';

const DT = 1 / 60;

function box(width: number, height: number, depth: number, x: number, y: number, z: number): THREE.Mesh {
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(width, height, depth));
  mesh.position.set(x, y, z);
  return mesh;
}

function camera(): THREE.PerspectiveCamera {
  return new THREE.PerspectiveCamera(68, 16 / 9, 0.1, 100);
}

describe('ShoulderRig', () => {
  it('sits behind and right of the pivot, looking where the character aims', () => {
    const cam = camera();
    const feet = new THREE.Vector3(0, 0, 0);
    const rig = new ShoulderRig(cam, { target: feet, side: 0.6, back: 3, up: 0, pivotHeight: 1.5 });
    rig.update(DT);
    // Facing -z, so behind is +z and right is +x.
    expect(cam.position.x).toBeCloseTo(0.6);
    expect(cam.position.y).toBeCloseTo(1.5);
    expect(cam.position.z).toBeCloseTo(3);
    const looking = new THREE.Vector3(0, 0, -1).applyQuaternion(cam.quaternion);
    expect(looking.distanceTo(rig.forward())).toBeLessThan(1e-6);
  });

  it('turns with the drag like the first-person rig and clamps pitch', () => {
    const rig = new ShoulderRig(camera(), { target: new THREE.Vector3(), maxPitch: 1 });
    rig.turn({ x: 0.3, y: -5 });
    expect(rig.yaw).toBeCloseTo(-0.3);
    expect(rig.pitch).toBe(1);
  });

  it('slides to the other shoulder when swapped', () => {
    const cam = camera();
    const rig = new ShoulderRig(cam, { target: new THREE.Vector3(), side: 0.6, up: 0 });
    rig.update(DT);
    rig.swapShoulder();
    rig.update(DT);
    expect(cam.position.x).toBeGreaterThan(0);
    expect(cam.position.x).toBeLessThan(0.6);
    for (let i = 0; i < 60; i++) rig.update(DT);
    expect(cam.position.x).toBeCloseTo(-0.6, 2);
  });

  it('pulls in at once in front of a wall behind, and eases back out once it is gone', () => {
    const cam = camera();
    const feet = new THREE.Vector3(0, 0, 0);
    // A wall 1.5 m behind the character.
    const wall = box(10, 5, 0.2, 0, 2, 1.6);
    const world = new CollisionWorld([wall]);
    const rig = new ShoulderRig(cam, { target: feet, side: 0, up: 0, back: 3, world, margin: 0.2 });
    rig.update(DT);
    expect(cam.position.z).toBeLessThan(1.5);
    expect(cam.position.z).toBeGreaterThan(1);
    expect(rig.distance).toBeCloseTo(1.3, 1);

    // Walk away from the wall: the camera follows out gradually, not in one frame.
    feet.z = -5;
    rig.update(DT);
    expect(rig.distance).toBeLessThan(2);
    for (let i = 0; i < 120; i++) rig.update(DT);
    expect(rig.distance).toBeCloseTo(3, 1);
  });
});

describe('ViewSwitch', () => {
  function setup() {
    const cam = camera();
    const feet = new THREE.Vector3(1, 0, 2);
    const first = new FirstPersonRig(cam, { target: feet, eyeHeight: 1.6, bob: 0 });
    const third = new ShoulderRig(cam, { target: feet, pivotHeight: 1.5, side: 0.6, back: 3, up: 0.2, maxPitch: 1 });
    const view = new ViewSwitch(cam, first, third);
    return { cam, feet, first, third, view };
  }

  it('starts in first person at eye height', () => {
    const { cam, view } = setup();
    view.update(DT);
    expect(view.mode).toBe('first');
    expect(view.amount).toBe(0);
    expect(cam.position.toArray()).toEqual([1, 1.6, 2]);
  });

  it('blends to the shoulder over the blend time and keeps the aim', () => {
    const { cam, view } = setup();
    view.turn({ x: 0.4, y: -0.2 });
    view.update(DT);
    const aim = view.forward();
    expect(view.toggle()).toBe('third');
    view.update(0.1);
    expect(view.amount).toBeGreaterThan(0);
    expect(view.amount).toBeLessThan(1);
    view.update(0.2);
    expect(view.amount).toBe(1);
    const looking = new THREE.Vector3(0, 0, -1).applyQuaternion(cam.quaternion);
    expect(looking.distanceTo(aim)).toBeLessThan(1e-6);
    expect(cam.position.distanceTo(new THREE.Vector3(1, 1.5, 2))).toBeGreaterThan(2.5);
  });

  it('shares yaw and pitch between the views, within the shoulder pitch limit in third person', () => {
    const { first, third, view } = setup();
    view.yaw = 0.7;
    expect(third.yaw).toBe(0.7);
    view.toggle();
    view.turn({ x: 0, y: -1.4 });
    expect(first.pitch).toBe(1);
    expect(third.pitch).toBe(1);
  });

  it('starts shots level with the character in third person, so nothing behind them is hit', () => {
    const { cam, view } = setup();
    view.toggle();
    view.update(1);
    const origin = view.aimOrigin();
    // On the camera's line of sight...
    const toOrigin = origin.clone().sub(cam.position).normalize();
    expect(toOrigin.distanceTo(view.forward())).toBeLessThan(1e-6);
    // ...and as far forward as the character, not back at the camera.
    expect(origin.z).toBeCloseTo(2, 1);
  });

  it('starts shots at the eye in first person', () => {
    const { cam, view } = setup();
    view.update(DT);
    expect(view.aimOrigin().distanceTo(cam.position)).toBeLessThan(0.15);
  });
});
