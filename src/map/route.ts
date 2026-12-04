// Street routing for overlays: shortest path over the road polylines between waypoints.
// A presentation aid (the board loop following streets), not game logic.
import type { City, Pt } from './types';

interface Graph { xs: number[]; ys: number[]; adj: number[][]; w: number[][]; grid: Map<number, number[]> }
const G = 64;

export function buildRoadGraph(city: City): Graph {
  const ids = new Map<number, number>();
  const g: Graph = { xs: [], ys: [], adj: [], w: [], grid: new Map() };
  const node = (p: Pt): number => {
    const key = (Math.round(p[0]) + 32768) * 65536 + Math.round(p[1]) + 32768;
    let i = ids.get(key);
    if (i === undefined) {
      i = g.xs.length; ids.set(key, i); g.xs.push(p[0]); g.ys.push(p[1]); g.adj.push([]); g.w.push([]);
      const ck = (Math.floor(p[0] / G) + 512) * 1024 + Math.floor(p[1] / G) + 512;
      let l = g.grid.get(ck); if (!l) g.grid.set(ck, l = []); l.push(i);
    }
    return i;
  };
  for (const r of city.roads ?? []) {
    const line = r[1];
    // footpaths cost a little more so the loop prefers named streets
    const k = r[0] === 4 && !r[2] ? 1.5 : r[0] === 0 ? 1.3 : 1;
    for (let i = 1; i < line.length; i++) {
      const a = node(line[i - 1]), b = node(line[i]);
      if (a === b) continue;
      const d = Math.hypot(line[i][0] - line[i - 1][0], line[i][1] - line[i - 1][1]) * k;
      g.adj[a].push(b); g.w[a].push(d); g.adj[b].push(a); g.w[b].push(d);
    }
  }
  return g;
}

function nearest(g: Graph, p: Pt, maxR = 260): number {
  let best = -1, bd = Infinity;
  const ci = Math.floor(p[0] / G), cj = Math.floor(p[1] / G);
  for (let ring = 0; ring <= Math.ceil(maxR / G); ring++) {
    for (let i = ci - ring; i <= ci + ring; i++) for (let j = cj - ring; j <= cj + ring; j++) {
      if (Math.max(Math.abs(i - ci), Math.abs(j - cj)) !== ring) continue;
      for (const n of g.grid.get((i + 512) * 1024 + j + 512) ?? []) {
        if (!g.adj[n].length) continue;
        const d = Math.hypot(g.xs[n] - p[0], g.ys[n] - p[1]);
        if (d < bd) { bd = d; best = n; }
      }
    }
    if (best >= 0 && bd < ring * G) break;
  }
  return bd <= maxR ? best : -1;
}

/** Shortest street path from a to b, or the straight segment if none is found nearby. */
export function routeBetween(g: Graph, a: Pt, b: Pt): Pt[] {
  const s = nearest(g, a), t = nearest(g, b);
  const direct = Math.hypot(b[0] - a[0], b[1] - a[1]);
  if (s < 0 || t < 0) return [a, b];
  if (s === t) return [a, [g.xs[s], g.ys[s]], b];
  const n = g.xs.length, dist = new Float64Array(n).fill(Infinity), prev = new Int32Array(n).fill(-1);
  // binary heap of [f, node] with an A* straight-line heuristic
  const heap: number[] = [], hf: number[] = [];
  const push = (f: number, v: number) => { let i = heap.length; heap.push(v); hf.push(f); while (i > 0) { const p = (i - 1) >> 1; if (hf[p] <= f) break; heap[i] = heap[p]; hf[i] = hf[p]; i = p; } heap[i] = v; hf[i] = f; };
  const pop = (): number => {
    const top = heap[0], lv = heap.pop()!, lf = hf.pop()!;
    if (heap.length) { let i = 0; for (;;) { let c = i * 2 + 1; if (c >= heap.length) break; if (c + 1 < heap.length && hf[c + 1] < hf[c]) c++; if (hf[c] >= lf) break; heap[i] = heap[c]; hf[i] = hf[c]; i = c; } heap[i] = lv; hf[i] = lf; }
    return top;
  };
  dist[s] = 0; push(0, s);
  const limit = direct * 3 + 600;
  let found = false;
  while (heap.length) {
    const u = pop();
    if (u === t) { found = true; break; }
    const du = dist[u];
    if (du > limit) break;
    const adj = g.adj[u], w = g.w[u];
    for (let i = 0; i < adj.length; i++) {
      const v = adj[i], nd = du + w[i];
      if (nd < dist[v]) { dist[v] = nd; prev[v] = u; push(nd + Math.hypot(g.xs[v] - g.xs[t], g.ys[v] - g.ys[t]), v); }
    }
  }
  if (!found) return [a, b];
  const path: Pt[] = [b];
  for (let v = t; v >= 0; v = prev[v]) path.push([g.xs[v], g.ys[v]]);
  path.push(a);
  return path.reverse();
}

/** A closed loop through all waypoints, in order. */
export function routeLoop(city: City, pts: Pt[], closed = true): Pt[] {
  const g = buildRoadGraph(city);
  const out: Pt[] = [];
  const n = closed ? pts.length : pts.length - 1;
  for (let i = 0; i < n; i++) { const seg = routeBetween(g, pts[i], pts[(i + 1) % pts.length]); out.push(...(i ? seg.slice(1) : seg)); }
  return out;
}
