"use client";

import { addPage, saveBlob, upsertOcrIndex, uuid } from "./db";
import type { MarginMode, Page } from "./types";

let workerConfigured = false;

async function getPdfJs() {
  const pdfjs = await import("pdfjs-dist");
  if (!workerConfigured && typeof window !== "undefined") {
    pdfjs.GlobalWorkerOptions.workerSrc = `https://unpkg.com/pdfjs-dist@${pdfjs.version}/build/pdf.worker.min.mjs`;
    workerConfigured = true;
  }
  return pdfjs;
}

export async function importPdfToNote(
  noteId: string,
  file: File,
  marginMode: MarginMode = "standard"
): Promise<Page[]> {
  const pdfjs = await getPdfJs();
  const buf = await file.arrayBuffer();
  const assetKey = `pdf-${uuid()}`;
  await saveBlob(assetKey, new Blob([buf], { type: "application/pdf" }));

  const loadingTask = pdfjs.getDocument({ data: buf });
  const doc = await loadingTask.promise;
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
  targetWidth: number
): Promise<void> {
  const pdfjs = await getPdfJs();
  const buf = await pdfBlob.arrayBuffer();
  const doc = await pdfjs.getDocument({ data: buf }).promise;
  const page = await doc.getPage(pageNumber);
  const unscaled = page.getViewport({ scale: 1 });
  const scale = targetWidth / unscaled.width;
  const vp = page.getViewport({ scale });
  canvas.width = Math.round(vp.width);
  canvas.height = Math.round(vp.height);
  const ctx = canvas.getContext("2d");
  if (!ctx) return;
  await page.render({ canvasContext: ctx, viewport: vp }).promise;
}
