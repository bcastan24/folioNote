import type { RawStrokePoint } from "@/lib/wasm/inkEngine";

export type ToolType =
  | "hand"
  | "pen"
  | "calligraphy"
  | "pencil"
  | "highlighter"
  | "eraser"
  | "lasso"
  | "text"
  | "tape"
  | "laser";

export type EraserMode = "whole" | "partial";
export type PaperPattern = "blank" | "ruled" | "grid" | "dot";
export type MarginMode = "standard" | "narrow";
export type StrokeStyle = "solid" | "dashed" | "dotted";

export interface Folder {
  id: string;
  parentId: string | null;
  name: string;
  colorHex: string;
  isLocked: boolean;
  lockSalt: string | null;
  lockHash: string | null;
  sortOrder: number;
  createdAt: string;
  updatedAt: string;
}

export interface Template {
  id: string;
  name: string;
  pattern: PaperPattern;
  paperColorHex: string;
  lineSpacing: number;
  orientation: "portrait" | "landscape";
  isCustom: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface Note {
  id: string;
  folderId: string | null;
  title: string;
  coverId: string;
  defaultTemplateId: string | null;
  isFavorite: boolean;
  lastZoomScale?: number;
  deletedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface AudioRecording {
  id: string;
  noteId: string;
  title: string;
  audioBlobKey: string;
  mimeType: string;
  durationMs: number;
  createdAt: string;
  updatedAt: string;
}

export interface Page {
  id: string;
  noteId: string;
  pageIndex: number;
  templateId: string | null;
  pattern: PaperPattern;
  paperColorHex: string;
  pdfAssetKey: string | null;
  pdfPageNumber: number | null;
  width: number;
  height: number;
  marginMode: MarginMode;
  rotation: 0 | 90 | 180 | 270;
  isBookmarked: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface PdfOutlineItem {
  title: string;
  pageNumber: number;
  depth: number;
}

export interface PdfOutlineRecord {
  id: string;
  noteId: string;
  pdfAssetKey: string;
  items: PdfOutlineItem[];
  createdAt: string;
}

export interface Stroke {
  id: string;
  pageId: string;
  toolType: "pen" | "calligraphy" | "pencil" | "highlighter";
  colorHex: string;
  width: number;
  style: StrokeStyle;
  points: RawStrokePoint[];
  bbox: [number, number, number, number];
  audioRecordingId: string | null;
  audioTimestampMs: number | null;
  createdAt: string;
  updatedAt: string;
}

export interface TextBox {
  id: string;
  pageId: string;
  x: number;
  y: number;
  width: number;
  height: number;
  plainText: string;
  fontSize: number;
  colorHex: string;
  bold: boolean;
  italic: boolean;
  audioRecordingId: string | null;
  audioTimestampMs: number | null;
  createdAt: string;
  updatedAt: string;
}

export interface MediaObject {
  id: string;
  pageId: string;
  type: "image" | "scan" | "sticker" | "sticky_note" | "web_clip" | "math_svg";
  x: number;
  y: number;
  width: number;
  height: number;
  assetKey: string | null;
  dataUrl: string | null;
  metadata: Record<string, string>;
  audioRecordingId: string | null;
  audioTimestampMs: number | null;
  createdAt: string;
  updatedAt: string;
}

export interface TapeMask {
  id: string;
  pageId: string;
  x: number;
  y: number;
  width: number;
  height: number;
  colorHex: string;
  isRevealed: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface OCRIndex {
  id: string;
  noteId: string;
  pageId: string;
  extractedText: string;
  language: string;
  indexedAt: string;
}

export interface AppSettings {
  id: "default";
  defaultPattern: PaperPattern;
  defaultPaperColorHex: string;
  defaultMarginMode: MarginMode;
  focusGestureEnabled: boolean;
  fingerDrawingEnabled: boolean;
  pinchZoomEnabled: boolean;
  oneFingerScrollWithStylus: boolean;
  autoDeselectEraser: boolean;
  rulerUnits: "metric" | "imperial";
  ocrLanguage: string;
  backupProvider: "none" | "local_archive";
  updatedAt: string;
}

export interface SearchMatch {
  noteId: string;
  noteTitle: string;
  folderId: string | null;
  pageId: string | null;
  pageNumber: number | null;
  snippet: string;
  source: "title" | "text" | "pdf_ocr";
}
