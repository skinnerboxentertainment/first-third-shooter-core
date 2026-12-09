import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { FrameStats, HitMarker, Impacts, Tracers, Viewmodel, isPortrait, nextSlot, perfText } from '../engine/index.js';

const v = (x: number, y: number, z: number): THREE.Vector3 => new THREE.Vector3(x, y, z);

describe('nextSlot', () => {
  it('wraps around the ring', () => {
    expect(nextSlot(-1, 3)).toBe(0);
    expect(nextSlot(2, 3)).toBe(0);
  });
});

describe('Tracers', () => {
  it('shows a streak from muzzle to impact, then fades it out', () => {
    const tracers = new Tracers({ count: 4, life: 0.1 });
    tracers.fire(v(0, 1, 0), v(0, 1, -10));
    expect(tracers.active).toBe(1);
    const matrix = new THREE.Matrix4();
    tracers.mesh.getMatrixAt(0, matrix);
    const scale = new THREE.Vector3();
    matrix.decompose(new THREE.Vector3(), new THREE.Quaternion(), scale);
    expect(scale.y).toBeCloseTo(10);
    tracers.update(0.05);
    expect(tracers.active).toBe(1);
    tracers.update(0.06);
    expect(tracers.active).toBe(0);
  });

  it('reuses the oldest streak when all are in flight', () => {
    const tracers = new Tracers({ count: 2, life: 1 });
    for (let i = 0; i < 5; i++) tracers.fire(v(0, 0, 0), v(0, 0, -1));
    expect(tracers.active).toBe(2);
  });
});

describe('Impacts', () => {
  it('lies flat on the surface, slightly off it, and keeps at most its count', () => {
    const impacts = new Impacts({ count: 3, size: 0.2 });
    impacts.add(v(0, 1, -5), v(0, 0, 1));
    const matrix = new THREE.Matrix4();
    impacts.mesh.getMatrixAt(0, matrix);
    const position = new THREE.Vector3();
    const rotation = new THREE.Quaternion();
    matrix.decompose(position, rotation, new THREE.Vector3());
    expect(position.z).toBeGreaterThan(-5);
    expect(new THREE.Vector3(0, 0, 1).applyQuaternion(rotation).z).toBeCloseTo(1);
    for (let i = 0; i < 5; i++) impacts.add(v(i, 0, 0), v(0, 1, 0));
    expect(impacts.count).toBe(3);
    impacts.clear();
    expect(impacts.count).toBe(0);
  });
});

describe('Viewmodel', () => {
  it('kicks back on a shot and springs back to rest', () => {
    const held = new Viewmodel();
    held.kick(1);
    for (let i = 0; i < 4; i++) held.update(1 / 60, { x: 0, y: 0 }, 0, 1);
    expect(held.kickAmount).toBeGreaterThan(0.01);
    for (let i = 0; i < 120; i++) held.update(1 / 60, { x: 0, y: 0 }, 0, 1);
    expect(Math.abs(held.kickAmount)).toBeLessThan(1e-3);
    expect(held.root.position.distanceTo(held.rest)).toBeLessThan(1e-3);
  });

  it('trails behind a turn, within a limit', () => {
    const held = new Viewmodel();
    for (let i = 0; i < 60; i++) held.update(1 / 60, { x: 1, y: 0 }, 0, 1);
    expect(held.swayAngles.y).toBeLessThan(0);
    expect(held.swayAngles.y).toBeGreaterThanOrEqual(-0.08);
  });

  it('shows the muzzle flash only briefly after a shot', () => {
    const flash = new THREE.Object3D();
    const held = new Viewmodel({ flash });
    held.kick();
    held.update(1 / 60, { x: 0, y: 0 }, 0, 1);
    expect(flash.visible).toBe(true);
    for (let i = 0; i < 6; i++) held.update(1 / 60, { x: 0, y: 0 }, 0, 1);
    expect(flash.visible).toBe(false);
  });

  it('follows the screen shape', () => {
    const held = new Viewmodel();
    held.update(1 / 60, { x: 0, y: 0 }, 0, 2);
    expect(held.camera.aspect).toBe(2);
  });

  it('places the muzzle in front of the world camera', () => {
    const held = new Viewmodel();
    held.update(1 / 60, { x: 0, y: 0 }, 0, 1);
    const camera = new THREE.PerspectiveCamera();
    camera.position.set(10, 2, 0);
    const muzzle = held.muzzleWorld(v(0, 0, -0.3), camera);
    expect(muzzle.z).toBeLessThan(0);
    expect(muzzle.x).toBeGreaterThan(10);
  });
});

describe('HitMarker', () => {
  it('shows briefly after a hit, longer after a kill, and a kill outranks a hit', () => {
    const marker = new HitMarker();
    expect(marker.showing).toBe('none');
    marker.hit();
    expect(marker.showing).toBe('hit');
    marker.update(0.2);
    expect(marker.showing).toBe('none');
    marker.hit('kill');
    marker.hit('hit');
    expect(marker.showing).toBe('kill');
    marker.update(0.2);
    expect(marker.showing).toBe('kill');
  });
});

describe('isPortrait', () => {
  it('is true only when the screen is taller than wide', () => {
    expect(isPortrait({ width: 390, height: 844 })).toBe(true);
    expect(isPortrait({ width: 844, height: 390 })).toBe(false);
  });
});

describe('FrameStats', () => {
  it('averages frame rate over its window and keeps the slowest frame', () => {
    const stats = new FrameStats(4);
    for (const ms of [16, 16, 50, 16, 16]) stats.add(ms / 1000);
    expect(stats.worstMs).toBeCloseTo(50);
    stats.add(0.016);
    expect(stats.worstMs).toBeCloseTo(50);
    stats.add(0.016);
    expect(stats.worstMs).toBeCloseTo(16);
    expect(stats.fps).toBeCloseTo(62.5, 0);
    expect(perfText(stats, { calls: 12, triangles: 3400 }, 1.5)).toContain('12 draws');
  });
});
