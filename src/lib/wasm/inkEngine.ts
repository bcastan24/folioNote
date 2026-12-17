"use client";

export interface RawStrokePoint {
  x: number;
  y: number;
  pressure: number;
  tiltX: number;
}

export interface RibbonPair {
  lx: number;
  ly: number;
  rx: number;
  ry: number;
}

interface WasmExports {
  memory: WebAssembly.Memory;
  alloc: (len: number) => number;
  dealloc: (ptr: number, len: number) => void;
  smooth_stroke: (
    inPtr: number,
    pointCount: number,
    baseWidth: number,
    toolMode: number,
    outPtr: number,
    maxOutPairs: number
  ) => number;
  compute_bbox: (inPtr: number, pointCount: number, outPtr: number) => void;
  hit_test_point: (
    inPtr: number,
    pointCount: number,
    px: number,
    py: number,
    radius: number
  ) => number;
  point_in_polygon: (
    polyPtr: number,
    polyCount: number,
    px: number,
    py: number
  ) => number;
}

let wasmInstance: WasmExports | null = null;
let wasmLoadPromise: Promise<WasmExports | null> | null = null;

export async function loadInkEngine(): Promise<WasmExports | null> {
  if (wasmInstance) return wasmInstance;
  if (typeof window === "undefined") return null;
  if (!wasmLoadPromise) {
    wasmLoadPromise = (async () => {
      try {
        const res = await fetch("/wasm/ink_engine.wasm");
        if (!res.ok) return null;
        const bytes = await res.arrayBuffer();
        const { instance } = await WebAssembly.instantiate(bytes, {});
        wasmInstance = instance.exports as unknown as WasmExports;
        return wasmInstance;
      } catch {
        return null;
      }
    })();
  }
  return wasmLoadPromise;
}

export function getInkEngineSync(): WasmExports | null {
  return wasmInstance;
}

/**
 * Smooths a stroke and returns ribbon edge pairs [lx, ly, rx, ry] using Rust/WASM
 * when loaded, falling back to a lightweight JS ribbon if WASM is still initializing.
 */
export function smoothStrokeRibbon(
  points: RawStrokePoint[],
  baseWidth: number,
  toolMode: "round" | "calligraphy"
): Float32Array {
  if (points.length === 0) return new Float32Array(0);
  const wasm = wasmInstance;
  if (wasm) {
    const inFloats = points.length * 4;
    const maxOutPairs = Math.max(points.length * 5, 16);
    const outFloats = maxOutPairs * 4;

    const inPtr = wasm.alloc(inFloats * 4);
    const outPtr = wasm.alloc(outFloats * 4);
    try {
      const memIn = new Float32Array(wasm.memory.buffer, inPtr, inFloats);
      for (let i = 0; i < points.length; i++) {
        const b = i * 4;
        memIn[b] = points[i].x;
        memIn[b + 1] = points[i].y;
        memIn[b + 2] = points[i].pressure;
        memIn[b + 3] = points[i].tiltX;
      }
      const pairCount = wasm.smooth_stroke(
        inPtr,
        points.length,
        baseWidth,
        toolMode === "calligraphy" ? 1 : 0,
        outPtr,
        maxOutPairs
      );
      const memOut = new Float32Array(wasm.memory.buffer, outPtr, pairCount * 4);
      return new Float32Array(memOut);
    } finally {
      wasm.dealloc(inPtr, inFloats * 4);
      wasm.dealloc(outPtr, outFloats * 4);
    }
  }

  // Lightweight JS fallback before WASM finishes async fetch
  const out = new Float32Array(points.length * 4);
  for (let i = 0; i < points.length; i++) {
    const p = points[i];
    const hw = baseWidth * (0.45 + 0.65 * Math.min(1, Math.max(0.1, p.pressure))) * 0.5;
    const next = points[Math.min(points.length - 1, i + 1)];
    const prev = points[Math.max(0, i - 1)];
    const dx = next.x - prev.x || 1;
    const dy = next.y - prev.y || 0;
    const len = Math.hypot(dx, dy) || 1;
    const nx = -dy / len;
    const ny = dx / len;
    const b = i * 4;
    out[b] = p.x + nx * hw;
    out[b + 1] = p.y + ny * hw;
    out[b + 2] = p.x - nx * hw;
    out[b + 3] = p.y - ny * hw;
  }
  return out;
}

export function computeStrokeBbox(points: RawStrokePoint[]): [number, number, number, number] {
  if (points.length === 0) return [0, 0, 0, 0];
  let minX = points[0].x;
  let minY = points[0].y;
  let maxX = points[0].x;
  let maxY = points[0].y;
  for (let i = 1; i < points.length; i++) {
    const p = points[i];
    if (p.x < minX) minX = p.x;
    if (p.y < minY) minY = p.y;
    if (p.x > maxX) maxX = p.x;
    if (p.y > maxY) maxY = p.y;
  }
  return [minX, minY, maxX, maxY];
}

export function hitTestStroke(
  points: RawStrokePoint[],
  px: number,
  py: number,
  radius: number
): boolean {
  const wasm = wasmInstance;
  if (wasm && points.length > 0) {
    const inFloats = points.length * 4;
    const inPtr = wasm.alloc(inFloats * 4);
    try {
      const memIn = new Float32Array(wasm.memory.buffer, inPtr, inFloats);
      for (let i = 0; i < points.length; i++) {
        const b = i * 4;
        memIn[b] = points[i].x;
        memIn[b + 1] = points[i].y;
        memIn[b + 2] = points[i].pressure;
        memIn[b + 3] = points[i].tiltX;
      }
      return wasm.hit_test_point(inPtr, points.length, px, py, radius) === 1;
    } finally {
      wasm.dealloc(inPtr, inFloats * 4);
    }
  }
  const r2 = radius * radius;
  for (const p of points) {
    const dx = p.x - px;
    const dy = p.y - py;
    if (dx * dx + dy * dy <= r2) return true;
  }
  return false;
}

export function pointInLassoPolygon(
  poly: Array<{ x: number; y: number }>,
  px: number,
  py: number
): boolean {
  if (poly.length < 3) return false;
  const wasm = wasmInstance;
  if (wasm) {
    const ptr = wasm.alloc(poly.length * 2 * 4);
    try {
      const mem = new Float32Array(wasm.memory.buffer, ptr, poly.length * 2);
      for (let i = 0; i < poly.length; i++) {
        mem[i * 2] = poly[i].x;
        mem[i * 2 + 1] = poly[i].y;
      }
      return wasm.point_in_polygon(ptr, poly.length, px, py) === 1;
    } finally {
      wasm.dealloc(ptr, poly.length * 2 * 4);
    }
  }
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const xi = poly[i].x;
    const yi = poly[i].y;
    const xj = poly[j].x;
    const yj = poly[j].y;
    if ((yi > py) !== (yj > py) && px < ((xj - xi) * (py - yi)) / (yj - yi + 1e-9) + xi) {
      inside = !inside;
    }
  }
  return inside;
}
