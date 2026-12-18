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
  decimate_stroke: (
    inPtr: number,
    pointCount: number,
    minDist: number,
    outPtr: number,
    maxOut: number
  ) => number;
  compute_bbox: (inPtr: number, pointCount: number, outPtr: number) => void;
  hit_test_point: (
    inPtr: number,
    pointCount: number,
    px: number,
    py: number,
    radius: number
  ) => number;
  split_stroke_at_eraser: (
    inPtr: number,
    pointCount: number,
    px: number,
    py: number,
    radius: number,
    outPtr: number,
    maxOutPoints: number,
    sliceMetaPtr: number,
    maxSlices: number
  ) => number;
  point_in_polygon: (
    polyPtr: number,
    polyCount: number,
    px: number,
    py: number
  ) => number;
  detect_and_snap_shape: (
    inPtr: number,
    pointCount: number,
    outPtr: number,
    maxOut: number,
    shapeKindPtr: number
  ) => number;
  snap_to_ruler: (
    px: number,
    py: number,
    rx: number,
    ry: number,
    angleDeg: number,
    maxDist: number,
    outXyPtr: number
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

function writePointsToWasm(wasm: WasmExports, points: RawStrokePoint[]): { ptr: number; bytes: number } {
  const inFloats = points.length * 4;
  const bytes = inFloats * 4;
  const ptr = wasm.alloc(bytes);
  const memIn = new Float32Array(wasm.memory.buffer, ptr, inFloats);
  for (let i = 0; i < points.length; i++) {
    const b = i * 4;
    memIn[b] = points[i].x;
    memIn[b + 1] = points[i].y;
    memIn[b + 2] = points[i].pressure;
    memIn[b + 3] = points[i].tiltX;
  }
  return { ptr, bytes };
}

function readPointsFromWasm(wasm: WasmExports, ptr: number, count: number): RawStrokePoint[] {
  const mem = new Float32Array(wasm.memory.buffer, ptr, count * 4);
  const out: RawStrokePoint[] = new Array(count);
  for (let i = 0; i < count; i++) {
    const b = i * 4;
    out[i] = {
      x: mem[b],
      y: mem[b + 1],
      pressure: mem[b + 2],
      tiltX: mem[b + 3],
    };
  }
  return out;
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
    const { ptr: inPtr, bytes: inBytes } = writePointsToWasm(wasm, points);
    const maxOutPairs = Math.max(points.length * 5, 16);
    const outBytes = maxOutPairs * 4 * 4;
    const outPtr = wasm.alloc(outBytes);
    try {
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
      wasm.dealloc(inPtr, inBytes);
      wasm.dealloc(outPtr, outBytes);
    }
  }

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

export function decimateStrokePoints(
  points: RawStrokePoint[],
  minDist = 1.5
): RawStrokePoint[] {
  if (points.length <= 2) return points;
  const wasm = wasmInstance;
  if (wasm && typeof wasm.decimate_stroke === "function") {
    const { ptr: inPtr, bytes: inBytes } = writePointsToWasm(wasm, points);
    const outBytes = points.length * 4 * 4;
    const outPtr = wasm.alloc(outBytes);
    try {
      const kept = wasm.decimate_stroke(inPtr, points.length, minDist, outPtr, points.length);
      return readPointsFromWasm(wasm, outPtr, kept);
    } finally {
      wasm.dealloc(inPtr, inBytes);
      wasm.dealloc(outPtr, outBytes);
    }
  }
  return points;
}

export function computeStrokeBbox(points: RawStrokePoint[]): [number, number, number, number] {
  if (points.length === 0) return [0, 0, 0, 0];
  const wasm = wasmInstance;
  if (wasm) {
    const { ptr: inPtr, bytes: inBytes } = writePointsToWasm(wasm, points);
    const outPtr = wasm.alloc(16);
    try {
      wasm.compute_bbox(inPtr, points.length, outPtr);
      const out = new Float32Array(wasm.memory.buffer, outPtr, 4);
      return [out[0], out[1], out[2], out[3]];
    } finally {
      wasm.dealloc(inPtr, inBytes);
      wasm.dealloc(outPtr, 16);
    }
  }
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
    const { ptr: inPtr, bytes: inBytes } = writePointsToWasm(wasm, points);
    try {
      return wasm.hit_test_point(inPtr, points.length, px, py, radius) === 1;
    } finally {
      wasm.dealloc(inPtr, inBytes);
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

export function splitStrokeAtEraser(
  points: RawStrokePoint[],
  px: number,
  py: number,
  radius: number
): RawStrokePoint[][] {
  if (points.length === 0) return [];
  const wasm = wasmInstance;
  if (wasm && typeof wasm.split_stroke_at_eraser === "function") {
    const { ptr: inPtr, bytes: inBytes } = writePointsToWasm(wasm, points);
    const maxSlices = Math.max(8, Math.ceil(points.length / 2));
    const outBytes = points.length * 4 * 4;
    const metaBytes = maxSlices * 2 * 4;
    const outPtr = wasm.alloc(outBytes);
    const metaPtr = wasm.alloc(metaBytes);
    try {
      const count = wasm.split_stroke_at_eraser(
        inPtr,
        points.length,
        px,
        py,
        radius,
        outPtr,
        points.length,
        metaPtr,
        maxSlices
      );
      const allPts = readPointsFromWasm(wasm, outPtr, points.length);
      const meta = new Uint32Array(wasm.memory.buffer, metaPtr, count * 2);
      const slices: RawStrokePoint[][] = [];
      for (let i = 0; i < count; i++) {
        const start = meta[i * 2];
        const len = meta[i * 2 + 1];
        if (len >= 2) slices.push(allPts.slice(start, start + len));
      }
      return slices;
    } finally {
      wasm.dealloc(inPtr, inBytes);
      wasm.dealloc(outPtr, outBytes);
      wasm.dealloc(metaPtr, metaBytes);
    }
  }

  const r2 = radius * radius;
  const slices: RawStrokePoint[][] = [];
  let cur: RawStrokePoint[] = [];
  for (const p of points) {
    if ((p.x - px) ** 2 + (p.y - py) ** 2 > r2) {
      cur.push(p);
    } else if (cur.length > 0) {
      if (cur.length >= 2) slices.push(cur);
      cur = [];
    }
  }
  if (cur.length >= 2) slices.push(cur);
  return slices;
}

export function detectAndSnapShape(points: RawStrokePoint[]): RawStrokePoint[] | null {
  if (points.length < 4) return null;
  const wasm = wasmInstance;
  if (wasm && typeof wasm.detect_and_snap_shape === "function") {
    const { ptr: inPtr, bytes: inBytes } = writePointsToWasm(wasm, points);
    const maxOut = 64;
    const outPtr = wasm.alloc(maxOut * 4 * 4);
    const kindPtr = wasm.alloc(4);
    try {
      const count = wasm.detect_and_snap_shape(inPtr, points.length, outPtr, maxOut, kindPtr);
      if (count >= 2) {
        return readPointsFromWasm(wasm, outPtr, count);
      }
      return null;
    } finally {
      wasm.dealloc(inPtr, inBytes);
      wasm.dealloc(outPtr, maxOut * 4 * 4);
      wasm.dealloc(kindPtr, 4);
    }
  }
  return null;
}

export function snapPointToRuler(
  px: number,
  py: number,
  rx: number,
  ry: number,
  angleDeg: number,
  maxDist = 26
): { x: number; y: number } | null {
  const wasm = wasmInstance;
  if (wasm && typeof wasm.snap_to_ruler === "function") {
    const outPtr = wasm.alloc(8);
    try {
      const hit = wasm.snap_to_ruler(px, py, rx, ry, angleDeg, maxDist, outPtr);
      if (hit === 1) {
        const xy = new Float32Array(wasm.memory.buffer, outPtr, 2);
        return { x: xy[0], y: xy[1] };
      }
      return null;
    } finally {
      wasm.dealloc(outPtr, 8);
    }
  }
  const rad = (angleDeg * Math.PI) / 180;
  const ux = Math.cos(rad);
  const uy = Math.sin(rad);
  const edgeX = rx + uy * 24;
  const edgeY = ry - ux * 24;
  const along = (px - edgeX) * ux + (py - edgeY) * uy;
  const projX = edgeX + along * ux;
  const projY = edgeY + along * uy;
  if (Math.hypot(px - projX, py - projY) <= maxDist && Math.abs(along) <= 230) {
    return { x: projX, y: projY };
  }
  return null;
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
