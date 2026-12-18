"use client";

import type { PDFDocumentProxy } from "pdfjs-dist";
import { addPage, saveBlob, savePdfOutline, upsertOcrIndex, uuid } from "./db";
import type { MarginMode, Page, PdfOutlineItem } from "./types";

let workerConfigured = false;
const pdfDocCache = new Map<string, Promise<PDFDocumentProxy>>();
const activeRenderTasks = new WeakMap<HTMLCanvasElement, { cancel: () => void }>();

async function getPdfJs() {
  const pdfjs = await import("pdfjs-dist");
  if (!workerConfigured && typeof window !== "undefined") {
    pdfjs.GlobalWorkerOptions.workerSrc = `https://unpkg.com/pdfjs-dist@${pdfjs.version}/build/pdf.worker.min.mjs`;
    workerConfigured = true;
  }
  return pdfjs;
}

export async function getCachedPdfDocument(
  assetKey: string,
  pdfBlob: Blob
): Promise<PDFDocumentProxy> {
  const existing = pdfDocCache.get(assetKey);
  if (existing) return existing;

  const promise = (async () => {
    const pdfjs = await getPdfJs();
    const buf = await pdfBlob.arrayBuffer();
    return pdfjs.getDocument({ data: buf }).promise;
  })();

  pdfDocCache.set(assetKey, promise);
  promise.catch(() => {
    pdfDocCache.delete(assetKey);
  });
  return promise;
}

async function flattenOutline(
  doc: PDFDocumentProxy,
  nodes: Awaited<ReturnType<PDFDocumentProxy["getOutline"]>>,
  depth = 0,
  out: PdfOutlineItem[] = []
): Promise<PdfOutlineItem[]> {
  if (!nodes) return out;
  for (const node of nodes) {
    let pageNumber = 1;
    try {
      if (typeof node.dest === "string") {
        const dest = await doc.getDestination(node.dest);
        if (dest && dest[0]) {
          pageNumber = (await doc.getPageIndex(dest[0])) + 1;
        }
      } else if (Array.isArray(node.dest) && node.dest[0]) {
        pageNumber = (await doc.getPageIndex(node.dest[0])) + 1;
      }
    } catch {
      pageNumber = 1;
    }
    if (node.title) {
      out.push({ title: node.title, pageNumber, depth });
    }
    if (node.items && node.items.length > 0) {
      await flattenOutline(doc, node.items, depth + 1, out);
    }
  }
  return out;
}

export async function importPdfToNote(
  noteId: string,
  file: File,
  marginMode: MarginMode = "standard"
): Promise<Page[]> {
  const pdfjs = await getPdfJs();
  const buf = await file.arrayBuffer();
  const assetKey = `pdf-${uuid()}`;
  const blob = new Blob([buf], { type: "application/pdf" });
  await saveBlob(assetKey, blob);

  const loadingTask = pdfjs.getDocument({ data: buf });
  const doc = await loadingTask.promise;
  pdfDocCache.set(assetKey, Promise.resolve(doc));

  try {
    const rawOutline = await doc.getOutline();
    if (rawOutline && rawOutline.length > 0) {
      const items = await flattenOutline(doc, rawOutline);
      await savePdfOutline(noteId, assetKey, items);
    }
  } catch {
    // Outline extraction is optional
  }

  const created: Page[] = [];

  for (let pageNum = 1; pageNum <= doc.numPages; pageNum++) {
    const pdfPage = await doc.getPage(pageNum);
    const vp = pdfPage.getViewport({ scale: 1.5 });
    const textContent = await pdfPage.getTextContent();
    const extracted = textContent.items
      .map((item) => ("str" in item ? item.str : ""))
      .join(" ")
      .trim();

    const page = await addPage(noteId, {
      pattern: "blank",
      paperColorHex: "#ffffff",
      pdfAssetKey: assetKey,
      pdfPageNumber: pageNum,
      width: Math.round(vp.width),
      height: Math.round(vp.height),
      marginMode,
    });
    if (extracted) {
      await upsertOcrIndex(noteId, page.id, extracted);
    }
    created.push(page);
  }

  return created;
}

export async function renderPdfPageToCanvas(
  pdfBlob: Blob,
  pageNumber: number,
  canvas: HTMLCanvasElement,
  targetWidth: number,
  assetKey?: string,
  renderScale = 1
): Promise<void> {
  const prevTask = activeRenderTasks.get(canvas);
  if (prevTask) {
    try {
      prevTask.cancel();
    } catch {
      // ignore cancelled render
    }
    activeRenderTasks.delete(canvas);
  }

  const doc = assetKey
    ? await getCachedPdfDocument(assetKey, pdfBlob)
    : await (async () => {
        const pdfjs = await getPdfJs();
        const buf = await pdfBlob.arrayBuffer();
        return pdfjs.getDocument({ data: buf }).promise;
      })();

  const page = await doc.getPage(pageNumber);
  const unscaled = page.getViewport({ scale: 1 });
  const clampedScale = Math.max(0.75, Math.min(3, renderScale));
  const scale = (targetWidth / unscaled.width) * clampedScale;
  const vp = page.getViewport({ scale });
  canvas.width = Math.round(vp.width);
  canvas.height = Math.round(vp.height);
  const ctx = canvas.getContext("2d");
  if (!ctx) return;

  const task = page.render({ canvasContext: ctx, viewport: vp });
  activeRenderTasks.set(canvas, task);
  try {
    await task.promise;
  } catch (err) {
    if ((err as { name?: string })?.name !== "RenderingCancelledException") {
      throw err;
    }
  } finally {
    if (activeRenderTasks.get(canvas) === task) {
      activeRenderTasks.delete(canvas);
    }
  }
}
