// Waypoint graph + precomputed next-hop table (deterministic). Same-floor LOS edges + stair/escalator edges. Elevators are not in the graph (bots skip them).
import { hasLOS } from "./map";
import type { LevelData, NavNode } from "./level/types";
import type { Box } from "./types";

export interface Nav { n: number; nodes: NavNode[]; adj: { to: number; w: number }[][]; next: Int16Array; byFloor: Record<number, number[]> }
const cache = new WeakMap<LevelData, Nav>();

export function inflatedBoxes(level: LevelData, m: number): Record<number, Box[]> {
  const out: Record<number, Box[]> = {};
  for (const s of level.solids) (out[s.floor] ??= []).push({ x: s.x, z: s.z, w: s.w + 2 * m, d: s.d + 2 * m, h: s.h });
  for (const g of level.gates) if (g.kind !== "catcherPen") (out[g.floor] ??= []).push({ x: g.rect.x, z: g.rect.z, w: g.rect.w + 2 * m, d: g.rect.d + 2 * m, h: g.h });
  return out;
}

export function getNav(level: LevelData): Nav {
  const hit = cache.get(level); if (hit) return hit;
  const nodes = level.nav, n = nodes.length, boxes = inflatedBoxes(level, 0.42);
  const adj: { to: number; w: number }[][] = nodes.map(() => []);
  const byFloor: Record<number, number[]> = {};
  for (const nd of nodes) (byFloor[nd.floor] ??= []).push(nd.id);
  for (const f of Object.keys(byFloor)) {
    const ids = byFloor[+f], bx = boxes[+f] ?? [];
    for (let i = 0; i < ids.length; i++) for (let j = i + 1; j < ids.length; j++) {
      const a = nodes[ids[i]], b = nodes[ids[j]], d = Math.hypot(a.x - b.x, a.z - b.z);
      if (d > 4.6 || !hasLOS(bx, a.x, a.z, b.x, b.z)) continue;
      adj[a.id].push({ to: b.id, w: d }); adj[b.id].push({ to: a.id, w: d });
    }
  }
  const at = (l: { floor: number; x: number; z: number }) => nodes.find((q) => q.floor === l.floor && q.x === l.x && q.z === l.z)!.id;
  for (const c of level.connectors) {
    if (c.kind === "stairs") { const a = at(c.a), b = at(c.b); adj[a].push({ to: b, w: c.length }); adj[b].push({ to: a, w: c.length }); }
    else if (c.kind === "escalator") adj[at(c.from)].push({ to: at(c.to), w: c.length * 1.3 });
  }
  // reverse graph; Dijkstra from each destination gives, for every source, its next hop
  const radj: { to: number; w: number }[][] = nodes.map(() => []);
  for (let u = 0; u < n; u++) for (const e of adj[u]) radj[e.to].push({ to: u, w: e.w });
  const next = new Int16Array(n * n).fill(-1);
  const dist = new Float64Array(n);
  for (let dst = 0; dst < n; dst++) {
    dist.fill(Infinity); dist[dst] = 0;
    const heap: [number, number][] = [[0, dst]];
    const push = (it: [number, number]) => { heap.push(it); let i = heap.length - 1; while (i > 0) { const p = (i - 1) >> 1; if (heap[p][0] <= heap[i][0]) break; [heap[p], heap[i]] = [heap[i], heap[p]]; i = p; } };
    const pop = () => {
      const top = heap[0], last = heap.pop()!;
      if (heap.length) { heap[0] = last; let i = 0; for (;;) { let m = i; const l = 2 * i + 1, r = l + 1; if (l < heap.length && heap[l][0] < heap[m][0]) m = l; if (r < heap.length && heap[r][0] < heap[m][0]) m = r; if (m === i) break; [heap[m], heap[i]] = [heap[i], heap[m]]; i = m; } }
      return top;
    };
    while (heap.length) {
      const [d, u] = pop(); if (d > dist[u]) continue;
      for (const e of radj[u]) { const nd = d + e.w; if (nd < dist[e.to]) { dist[e.to] = nd; next[e.to * n + dst] = u; push([nd, e.to]); } }
    }
  }
  const nav: Nav = { n, nodes, adj, next, byFloor };
  cache.set(level, nav); return nav;
}

export const nextHop = (nav: Nav, from: number, to: number) => (from === to ? to : nav.next[from * nav.n + to]);

/** Nearest node on `floor`, preferring ones with clear LOS (boxes = inflated per-floor boxes). */
export function nearestNode(nav: Nav, floor: number, x: number, z: number, los?: (ax: number, az: number, bx: number, bz: number) => boolean): number {
  let best = -1, bd = Infinity, bestAny = -1, bdAny = Infinity;
  for (const id of nav.byFloor[floor] ?? []) {
    const q = nav.nodes[id], d = Math.hypot(q.x - x, q.z - z);
    if (d < bdAny) { bdAny = d; bestAny = id; }
    if (d < bd && (!los || los(x, z, q.x, q.z))) { bd = d; best = id; }
  }
  return best >= 0 ? best : bestAny;
}
