import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { FirstPersonRig, portraitSafeFov } from '../engine/index.js';

function setup(eyeHeight = 1.6) {
  const camera = new THREE.PerspectiveCamera(55, 16 / 9, 0.1, 100);
  const feet = new THREE.Vector3(2, 0, 3);
  const rig = new FirstPersonRig(camera, { target: feet, eyeHeight, bob: 0 });
  return { camera, feet, rig };
}

describe('portraitSafeFov', () => {
  it('keeps the base field of view on wide screens', () => {
    expect(portraitSafeFov(19.5 / 9, 68)).toBe(68);
  });

  it('widens on portrait screens so the sides are not cut off', () => {
    const fov = portraitSafeFov(9 / 19.5, 68, 75);
    expect(fov).toBeGreaterThan(68);
    const horizontal = THREE.MathUtils.radToDeg(2 * Math.atan(Math.tan(THREE.MathUtils.degToRad(fov) / 2) * (9 / 19.5)));
    expect(horizontal).toBeCloseTo(fov >= 100 ? horizontal : 75, 0);
  });

  it('never exceeds the cap', () => {
    expect(portraitSafeFov(0.2, 68, 75, 100)).toBe(100);
  });
});

describe('FirstPersonRig', () => {
  it('puts the camera at eye height above the feet and follows them', () => {
    const { camera, feet, rig } = setup(1.5);
    rig.update(1 / 60);
    expect(camera.position.toArray()).toEqual([2, 1.5, 3]);
    feet.x = 5;
    rig.update(1 / 60);
    expect(camera.position.x).toBe(5);
  });

  it('turns right when dragged right and looks up when dragged up', () => {
    const { rig } = setup();
    rig.turn({ x: 0.2, y: 0 });
    expect(rig.yaw).toBeCloseTo(-0.2);
    rig.turn({ x: 0, y: -0.3 });
    expect(rig.pitch).toBeCloseTo(0.3);
  });

  it('clamps pitch so the view never flips', () => {
    const { rig } = setup();
    rig.turn({ x: 0, y: -10 });
    expect(rig.pitch).toBeCloseTo(1.48);
    rig.turn({ x: 0, y: 20 });
    expect(rig.pitch).toBeCloseTo(-1.48);
  });

  it('looks along -z at yaw 0, and the camera faces where forward says', () => {
    const { camera, rig } = setup();
    rig.turn({ x: -0.5, y: -0.2 });
    rig.update(1 / 60);
    const fromCamera = camera.getWorldDirection(new THREE.Vector3());
    const fromRig = rig.forward();
    expect(fromCamera.distanceTo(fromRig)).toBeLessThan(1e-6);
    const flat = new FirstPersonRig(new THREE.PerspectiveCamera(), { target: new THREE.Vector3() }).forward();
    expect(flat.z).toBeCloseTo(-1);
  });

  it('moves forward where the eyes face and right to their right', () => {
    const { rig } = setup();
    rig.yaw = Math.PI / 2; // facing -x
    const forward = rig.moveVector({ x: 0, y: 1 });
    expect(forward.x).toBeCloseTo(-1);
    expect(forward.z).toBeCloseTo(0);
    const right = rig.moveVector({ x: 1, y: 0 });
    expect(right.z).toBeCloseTo(-1);
  });

  it('dips on landing and springs back', () => {
    const { rig } = setup();
    rig.land(12);
    for (let i = 0; i < 6; i++) rig.update(1 / 60);
    expect(rig.eyeOffset).toBeLessThan(-0.01);
    expect(rig.eyeOffset).toBeGreaterThanOrEqual(-0.15);
    for (let i = 0; i < 120; i++) rig.update(1 / 60);
    expect(Math.abs(rig.eyeOffset)).toBeLessThan(1e-3);
  });

  it('bobs only while walking on the ground', () => {
    const camera = new THREE.PerspectiveCamera();
    const rig = new FirstPersonRig(camera, { target: new THREE.Vector3(), bob: 0.03 });
    const heights = new Set<number>();
    for (let i = 0; i < 60; i++) {
      rig.walk(5, true, 1 / 60);
      rig.update(1 / 60);
      heights.add(Math.round(rig.eyeOffset * 1000));
    }
    expect(heights.size).toBeGreaterThan(3);
    for (let i = 0; i < 120; i++) {
      rig.walk(5, false, 1 / 60);
      rig.update(1 / 60);
    }
    expect(Math.abs(rig.eyeOffset)).toBeLessThan(0.002);
  });

  it('widens the field of view on a portrait screen', () => {
    const camera = new THREE.PerspectiveCamera(55, 9 / 19.5);
    const rig = new FirstPersonRig(camera, { target: new THREE.Vector3(), fov: 68 });
    rig.update(1 / 60);
    expect(camera.fov).toBeGreaterThan(68);
    camera.aspect = 19.5 / 9;
    rig.update(1 / 60);
    expect(camera.fov).toBe(68);
  });
});
