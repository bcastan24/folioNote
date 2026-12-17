"use client";

import type { Stroke } from "@/lib/data/types";
import { smoothStrokeRibbon } from "@/lib/wasm/inkEngine";

/**
 * Renders strokes onto a padded white offscreen canvas and runs client-side
 * Tesseract OCR to extract handwritten text.
 */
export async function recognizeStrokesText(strokes: Stroke[]): Promise<string> {
  if (strokes.length === 0) return "";

  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;

  for (const s of strokes) {
    minX = Math.min(minX, s.bbox[0]);
    minY = Math.min(minY, s.bbox[1]);
    maxX = Math.max(maxX, s.bbox[2]);
    maxY = Math.max(maxY, s.bbox[3]);
  }

  if (!Number.isFinite(minX) || maxX <= minX || maxY <= minY) return "";

  const pad = 24;
  const scale = 2; // Upscale 2x for better Tesseract accuracy
  const w = Math.max(64, Math.ceil((maxX - minX + pad * 2) * scale));
  const h = Math.max(64, Math.ceil((maxY - minY + pad * 2) * scale));

  const canvas = document.createElement("canvas");
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext("2d");
  if (!ctx) return "";

  ctx.fillStyle = "#ffffff";
  ctx.fillRect(0, 0, w, h);
  ctx.scale(scale, scale);
  ctx.translate(-minX + pad, -minY + pad);

  for (const s of strokes) {
    if (s.points.length === 0 || s.toolType === "highlighter") continue;
    ctx.fillStyle = "#111111";
    const ribbon = smoothStrokeRibbon(
      s.points,
      Math.max(2.5, s.width),
      s.toolType === "calligraphy" ? "calligraphy" : "round"
    );
    const pairCount = ribbon.length / 4;
    if (pairCount >= 2) {
      ctx.beginPath();
      ctx.moveTo(ribbon[0], ribbon[1]);
      for (let i = 1; i < pairCount; i++) {
        ctx.lineTo(ribbon[i * 4], ribbon[i * 4 + 1]);
      }
      for (let i = pairCount - 1; i >= 0; i--) {
        ctx.lineTo(ribbon[i * 4 + 2], ribbon[i * 4 + 3]);
      }
      ctx.closePath();
      ctx.fill();
    }
  }

  const { createWorker } = await import("tesseract.js");
  const worker = await createWorker("eng");
  try {
    const {
      data: { text },
    } = await worker.recognize(canvas);
    return text.trim();
  } finally {
    await worker.terminate();
  }
}
