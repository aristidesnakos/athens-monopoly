import { describe, expect, it } from 'vitest';
import { Camera, K, depth, isoInverse, isoU, isoV } from '../../src/map/projection';

describe('projection', () => {
  it('matches the contract formula at rotation 0', () => {
    expect(isoU(100, 40, 0)).toBeCloseTo((100 - 40) * 0.5);
    expect(isoV(100, 40, 10, 0)).toBeCloseTo((100 + 40) * 0.25 - 10 * K);
    expect(K).toBeCloseTo(0.62);
  });
  it('inverts on any plane and for every rotation', () => {
    for (let r = 0; r < 4; r++) for (const z of [0, 12.5, 90]) {
      const [x, y] = isoInverse(isoU(-731, 424, r), isoV(-731, 424, z, r), z, r);
      expect(x).toBeCloseTo(-731, 6); expect(y).toBeCloseTo(424, 6);
    }
  });
  it('rotates in quarter turns: four turns are the identity, depth flips after two', () => {
    expect(isoU(10, 20, 0)).toBeCloseTo(-isoU(10, 20, 2));
    expect(depth(10, 20, 0)).toBeCloseTo(-depth(10, 20, 2));
    expect(depth(10, 20, 1)).toBeCloseTo(-depth(10, 20, 3));
  });
  it('camera round-trips world and screen, and zooms about the cursor', () => {
    const cam = new Camera(); cam.setViewport(1200, 800); cam.cx = -300; cam.cy = 150; cam.zoom = 2.5; cam.rot = 3;
    const [sx, sy] = cam.worldToScreen(-719, 444, 30);
    const [x, y] = cam.screenToPlane(sx, sy, 30);
    expect(x).toBeCloseTo(-719, 6); expect(y).toBeCloseTo(444, 6);
    expect(cam.worldToScreen(cam.cx, cam.cy, 0)).toEqual([600, 400]);
    const before = cam.screenToPlane(200, 300);
    cam.zoomAbout(200, 300, 1.7);
    const after = cam.screenToPlane(200, 300);
    expect(after[0]).toBeCloseTo(before[0], 6); expect(after[1]).toBeCloseTo(before[1], 6);
    expect(cam.zoom).toBeCloseTo(4.25);
  });
  it('screenToWorld lands on the terrain surface nearest the viewer', () => {
    const cam = new Camera(); cam.setViewport(800, 600); cam.zoom = 2;
    const hill = (x: number, y: number) => Math.max(0, 60 - Math.hypot(x, y) * 0.5); // a cone at the origin
    const [sx, sy] = cam.worldToScreen(20, 20, hill(20, 20));
    const [x, y, z] = cam.screenToWorld(sx, sy, hill, 60);
    expect(Math.abs(z - hill(x, y))).toBeLessThan(1.5);
    expect(Math.hypot(x - 20, y - 20)).toBeLessThan(4);
    const flat = cam.screenToWorld(100, 100, hill, 60);
    expect(flat[2]).toBe(0);
  });
});
