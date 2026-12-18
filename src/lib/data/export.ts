"use client";

import { jsPDF } from "jspdf";
import JSZip from "jszip";
import {
  getBlob,
  listAudioRecordings,
  listMediaObjects,
  listPages,
  listStrokes,
  listTapeMasks,
  listTextBoxes,
} from "./db";
import { renderPdfPageToCanvas } from "./pdfImport";
import type { MediaObject, Note, Page, Stroke, TextBox } from "./types";
import { smoothStrokeRibbon } from "@/lib/wasm/inkEngine";

export type ExportFormat = "pdf" | "png" | "rtf" | "archive";

async function renderPageToOffscreenCanvas(
  page: Page,
  strokes: Stroke[],
  textBoxes: TextBox[],
  mediaObjects: MediaObject[],
  includePaper: boolean
): Promise<HTMLCanvasElement> {
  const canvas = document.createElement("canvas");
  canvas.width = page.width;
  canvas.height = page.height;
  const ctx = canvas.getContext("2d")!;

  ctx.fillStyle = includePaper ? page.paperColorHex : "#ffffff";
  ctx.fillRect(0, 0, page.width, page.height);

  if (page.pdfAssetKey && page.pdfPageNumber) {
    const pdfBlob = await getBlob(page.pdfAssetKey);
    if (pdfBlob) {
      const pdfCanvas = document.createElement("canvas");
      await renderPdfPageToCanvas(
        pdfBlob,
        page.pdfPageNumber,
        pdfCanvas,
        page.width,
        page.pdfAssetKey,
        1.5
      );
      ctx.drawImage(pdfCanvas, 0, 0, page.width, page.height);
    }
  } else if (includePaper && page.pattern !== "blank") {
    ctx.strokeStyle = "#d9dde5";
    ctx.fillStyle = "#c9ced8";
    ctx.lineWidth = 1;
    const step = 28;
    if (page.pattern === "ruled") {
      for (let y = step * 2; y < page.height; y += step) {
        ctx.beginPath();
        ctx.moveTo(0, y);
        ctx.lineTo(page.width, y);
        ctx.stroke();
      }
    } else if (page.pattern === "grid") {
      for (let y = step; y < page.height; y += step) {
        ctx.beginPath();
        ctx.moveTo(0, y);
        ctx.lineTo(page.width, y);
        ctx.stroke();
      }
      for (let x = step; x < page.width; x += step) {
        ctx.beginPath();
        ctx.moveTo(x, 0);
        ctx.lineTo(x, page.height);
        ctx.stroke();
      }
    } else if (page.pattern === "dot") {
      for (let y = step; y < page.height; y += step) {
        for (let x = step; x < page.width; x += step) {
          ctx.beginPath();
          ctx.arc(x, y, 1.3, 0, Math.PI * 2);
          ctx.fill();
        }
      }
    }
  }

  // Media Objects
  for (const m of mediaObjects) {
    if ((m.type === "image" || m.type === "scan") && m.dataUrl) {
      try {
        const img = new Image();
        await new Promise<void>((resolve, reject) => {
          img.onload = () => resolve();
          img.onerror = () => reject();
          img.src = m.dataUrl!;
        });
        ctx.drawImage(img, m.x, m.y, m.width, m.height);
      } catch {
        // skip broken media
      }
    } else if (m.type === "sticky_note") {
      ctx.save();
      ctx.fillStyle = "#fef3c7";
      ctx.strokeStyle = "#f59e0b";
      ctx.fillRect(m.x, m.y, m.width, m.height);
      ctx.strokeRect(m.x, m.y, m.width, m.height);
      ctx.fillStyle = "#131722";
      ctx.font = "12px Inter, sans-serif";
      ctx.fillText(m.metadata.text || "", m.x + 8, m.y + 20, m.width - 16);
      ctx.restore();
    } else if (m.type === "sticker") {
      ctx.save();
      ctx.font = "32px sans-serif";
      ctx.fillText(m.metadata.emoji || "⭐", m.x, m.y + 32);
      ctx.restore();
    } else if (m.type === "math_svg") {
      ctx.save();
      ctx.fillStyle = "#edf2ff";
      ctx.fillRect(m.x, m.y, m.width, m.height);
      ctx.fillStyle = "#3b5bdb";
      ctx.font = "14px monospace";
      ctx.fillText(m.metadata.formula || "", m.x + 8, m.y + 24, m.width - 16);
      ctx.restore();
    } else if (m.type === "web_clip") {
      ctx.save();
      ctx.fillStyle = "#f3f5f9";
      ctx.strokeStyle = "#dfe4ee";
      ctx.fillRect(m.x, m.y, m.width, m.height);
      ctx.strokeRect(m.x, m.y, m.width, m.height);
      ctx.fillStyle = "#3b5bdb";
      ctx.font = "bold 12px Inter, sans-serif";
      ctx.fillText(m.metadata.title || m.metadata.url || "Web Clip", m.x + 8, m.y + 22, m.width - 16);
      ctx.restore();
    }
  }

  for (const s of strokes) {
    if (s.points.length === 0) continue;
    ctx.save();
    ctx.globalAlpha = s.toolType === "highlighter" ? 0.35 : 1;
    if (s.style === "dashed" || s.style === "dotted") {
      ctx.strokeStyle = s.colorHex;
      ctx.lineWidth = s.width;
      ctx.lineCap = "round";
      ctx.setLineDash(s.style === "dashed" ? [s.width * 3, s.width * 2] : [1, s.width * 2.2]);
      ctx.beginPath();
      ctx.moveTo(s.points[0].x, s.points[0].y);
      for (let i = 1; i < s.points.length; i++) {
        ctx.lineTo(s.points[i].x, s.points[i].y);
      }
      ctx.stroke();
    } else {
      ctx.fillStyle = s.colorHex;
      const ribbon = smoothStrokeRibbon(
        s.points,
        s.width,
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
      } else {
        ctx.beginPath();
        ctx.arc(s.points[0].x, s.points[0].y, s.width / 2, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    ctx.restore();
  }

  for (const tb of textBoxes) {
    ctx.save();
    ctx.fillStyle = tb.colorHex;
    ctx.font = `${tb.italic ? "italic " : ""}${tb.bold ? "bold " : ""}${tb.fontSize}px Inter, sans-serif`;
    const lines = tb.plainText.split("\n");
    lines.forEach((line, idx) => {
      ctx.fillText(line, tb.x, tb.y + tb.fontSize + idx * (tb.fontSize * 1.35), tb.width);
    });
    ctx.restore();
  }

  return canvas;
}

export async function exportNote(
  note: Note,
  format: ExportFormat,
  options: { includePaper: boolean; includeAudio: boolean }
): Promise<{ blob: Blob; filename: string }> {
  const safeName = (note.title || "Untitled").replace(/[^a-zA-Z0-9_-]+/g, "_");
  const pages = await listPages(note.id);

  if (format === "pdf") {
    const first = pages[0];
    const pdf = new jsPDF({
      orientation: (first?.width ?? 816) > (first?.height ?? 1056) ? "landscape" : "portrait",
      unit: "px",
      format: [first?.width ?? 816, first?.height ?? 1056],
    });
    for (let i = 0; i < pages.length; i++) {
      const p = pages[i];
      if (i > 0) {
        pdf.addPage([p.width, p.height], p.width > p.height ? "landscape" : "portrait");
      }
      const [strokes, textBoxes, mediaObjects] = await Promise.all([
        listStrokes(p.id),
        listTextBoxes(p.id),
        listMediaObjects(p.id),
      ]);
      const canvas = await renderPageToOffscreenCanvas(
        p,
        strokes,
        textBoxes,
        mediaObjects,
        options.includePaper
      );
      const imgData = canvas.toDataURL("image/png");
      pdf.addImage(imgData, "PNG", 0, 0, p.width, p.height);
    }
    return { blob: pdf.output("blob"), filename: `${safeName}.pdf` };
  }

  if (format === "png") {
    if (pages.length === 1) {
      const p = pages[0];
      const [strokes, textBoxes, mediaObjects] = await Promise.all([
        listStrokes(p.id),
        listTextBoxes(p.id),
        listMediaObjects(p.id),
      ]);
      const canvas = await renderPageToOffscreenCanvas(
        p,
        strokes,
        textBoxes,
        mediaObjects,
        options.includePaper
      );
      const blob = await new Promise<Blob>((resolve) =>
        canvas.toBlob((b) => resolve(b || new Blob()), "image/png")
      );
      return { blob, filename: `${safeName}.png` };
    }
    const zip = new JSZip();
    for (let i = 0; i < pages.length; i++) {
      const p = pages[i];
      const [strokes, textBoxes, mediaObjects] = await Promise.all([
        listStrokes(p.id),
        listTextBoxes(p.id),
        listMediaObjects(p.id),
      ]);
      const canvas = await renderPageToOffscreenCanvas(
        p,
        strokes,
        textBoxes,
        mediaObjects,
        options.includePaper
      );
      const dataUrl = canvas.toDataURL("image/png").split(",")[1];
      zip.file(`page-${i + 1}.png`, dataUrl, { base64: true });
    }
    const blob = await zip.generateAsync({ type: "blob" });
    return { blob, filename: `${safeName}-pages.zip` };
  }

  if (format === "rtf") {
    const parts: string[] = [`{\\rtf1\\ansi\\deff0 {\\b ${note.title}}\\par\\par`];
    for (let i = 0; i < pages.length; i++) {
      const tbs = await listTextBoxes(pages[i].id);
      if (tbs.length > 0) {
        parts.push(`{\\i Page ${i + 1}}\\par`);
        for (const tb of tbs) {
          parts.push(`${tb.plainText.replace(/\n/g, "\\par ")}\\par\\par`);
        }
      }
    }
    parts.push("}");
    return {
      blob: new Blob([parts.join("")], { type: "application/rtf" }),
      filename: `${safeName}.rtf`,
    };
  }

  // .folionote native archive (JSON + audio/media blobs)
  const zip = new JSZip();
  const pagesData = await Promise.all(
    pages.map(async (p) => ({
      page: p,
      strokes: await listStrokes(p.id),
      textBoxes: await listTextBoxes(p.id),
      mediaObjects: await listMediaObjects(p.id),
      tapeMasks: await listTapeMasks(p.id),
    }))
  );
  const recordings = options.includeAudio ? await listAudioRecordings(note.id) : [];
  for (const r of recordings) {
    const b = await getBlob(r.audioBlobKey);
    if (b) zip.file(`audio/${r.audioBlobKey}`, b);
  }
  zip.file("note.json", JSON.stringify({ note, pages: pagesData, recordings }, null, 2));
  const blob = await zip.generateAsync({ type: "blob" });
  return { blob, filename: `${safeName}.folionote` };
}
