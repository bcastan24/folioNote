"use client";

import { openDB, type DBSchema, type IDBPDatabase } from "idb";
import type {
  AppSettings,
  AudioRecording,
  Folder,
  MediaObject,
  Note,
  OCRIndex,
  Page,
  PdfOutlineItem,
  PdfOutlineRecord,
  Stroke,
  TapeMask,
  Template,
  TextBox,
  SearchMatch,
} from "./types";

interface FolioDB extends DBSchema {
  folders: { key: string; value: Folder };
  templates: { key: string; value: Template };
  notes: { key: string; value: Note };
  pages: { key: string; value: Page; indexes: { "by-note": string } };
  pdf_outlines: { key: string; value: PdfOutlineRecord; indexes: { "by-note": string } };
  strokes: { key: string; value: Stroke; indexes: { "by-page": string } };
  text_boxes: { key: string; value: TextBox; indexes: { "by-page": string } };
  media_objects: { key: string; value: MediaObject; indexes: { "by-page": string } };
  tape_masks: { key: string; value: TapeMask; indexes: { "by-page": string } };
  audio_recordings: { key: string; value: AudioRecording; indexes: { "by-note": string } };
  ocr_index: { key: string; value: OCRIndex; indexes: { "by-note": string } };
  blobs: { key: string; value: Blob };
  settings: { key: string; value: AppSettings };
}

const DB_NAME = "folionote_local_v1";
const DB_VERSION = 2;
const THIRTY_DAYS_MS = 30 * 24 * 60 * 60 * 1000;

let dbPromise: Promise<IDBPDatabase<FolioDB>> | null = null;

export function getDb(): Promise<IDBPDatabase<FolioDB>> {
  if (!dbPromise) {
    dbPromise = openDB<FolioDB>(DB_NAME, DB_VERSION, {
      upgrade(db) {
        if (!db.objectStoreNames.contains("folders")) {
          db.createObjectStore("folders", { keyPath: "id" });
        }
        if (!db.objectStoreNames.contains("templates")) {
          db.createObjectStore("templates", { keyPath: "id" });
        }
        if (!db.objectStoreNames.contains("notes")) {
          db.createObjectStore("notes", { keyPath: "id" });
        }
        if (!db.objectStoreNames.contains("pages")) {
          const pages = db.createObjectStore("pages", { keyPath: "id" });
          pages.createIndex("by-note", "noteId");
        }
        if (!db.objectStoreNames.contains("pdf_outlines")) {
          const outlines = db.createObjectStore("pdf_outlines", { keyPath: "id" });
          outlines.createIndex("by-note", "noteId");
        }
        if (!db.objectStoreNames.contains("strokes")) {
          const strokes = db.createObjectStore("strokes", { keyPath: "id" });
          strokes.createIndex("by-page", "pageId");
        }
        if (!db.objectStoreNames.contains("text_boxes")) {
          const textBoxes = db.createObjectStore("text_boxes", { keyPath: "id" });
          textBoxes.createIndex("by-page", "pageId");
        }
        if (!db.objectStoreNames.contains("media_objects")) {
          const media = db.createObjectStore("media_objects", { keyPath: "id" });
          media.createIndex("by-page", "pageId");
        }
        if (!db.objectStoreNames.contains("tape_masks")) {
          const tapes = db.createObjectStore("tape_masks", { keyPath: "id" });
          tapes.createIndex("by-page", "pageId");
        }
        if (!db.objectStoreNames.contains("audio_recordings")) {
          const audio = db.createObjectStore("audio_recordings", { keyPath: "id" });
          audio.createIndex("by-note", "noteId");
        }
        if (!db.objectStoreNames.contains("ocr_index")) {
          const ocr = db.createObjectStore("ocr_index", { keyPath: "id" });
          ocr.createIndex("by-note", "noteId");
        }
        if (!db.objectStoreNames.contains("blobs")) {
          db.createObjectStore("blobs");
        }
        if (!db.objectStoreNames.contains("settings")) {
          db.createObjectStore("settings", { keyPath: "id" });
        }
      },
    });
  }
  return dbPromise;
}

export function uuid(): string {
  if (typeof crypto !== "undefined" && crypto.randomUUID) {
    return crypto.randomUUID();
  }
  return "xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx".replace(/[xy]/g, (c) => {
    const r = (Math.random() * 16) | 0;
    const v = c === "x" ? r : (r & 0x3) | 0x8;
    return v.toString(16);
  });
}

export async function hashPasscode(passcode: string, salt: string): Promise<string> {
  const enc = new TextEncoder();
  const keyMaterial = await crypto.subtle.importKey(
    "raw",
    enc.encode(passcode),
    { name: "PBKDF2" },
    false,
    ["deriveBits"]
  );
  const bits = await crypto.subtle.deriveBits(
    {
      name: "PBKDF2",
      salt: enc.encode(salt),
      iterations: 10000,
      hash: "SHA-256",
    },
    keyMaterial,
    256
  );
  return Array.from(new Uint8Array(bits))
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}

export async function verifyFolderPasscode(folder: Folder, passcode: string): Promise<boolean> {
  if (!folder.isLocked || !folder.lockHash || !folder.lockSalt) return true;
  const computed = await hashPasscode(passcode, folder.lockSalt);
  return computed === folder.lockHash;
}

export async function ensureSeedData(): Promise<void> {
  const db = await getDb();
  const existingSettings = await db.get("settings", "default");
  if (!existingSettings) {
    await db.put("settings", {
      id: "default",
      defaultPattern: "ruled",
      defaultPaperColorHex: "#ffffff",
      defaultMarginMode: "standard",
      focusGestureEnabled: true,
      fingerDrawingEnabled: true,
      pinchZoomEnabled: true,
      oneFingerScrollWithStylus: true,
      autoDeselectEraser: false,
      rulerUnits: "metric",
      ocrLanguage: "en",
      backupProvider: "none",
      updatedAt: new Date().toISOString(),
    });
  }

  const existingFolders = await db.getAll("folders");
  if (existingFolders.length > 0) return;

  const now = new Date().toISOString();
  const folderCoursesId = uuid();
  const folderPhysicsId = uuid();
  const folderPrivateId = uuid();

  const salt = "seed-salt-01";
  const hash = await hashPasscode("1234", salt);

  await db.put("folders", {
    id: folderCoursesId,
    parentId: null,
    name: "Courses",
    colorHex: "#2b59e6",
    isLocked: false,
    lockSalt: null,
    lockHash: null,
    sortOrder: 0,
    createdAt: now,
    updatedAt: now,
  });
  await db.put("folders", {
    id: folderPhysicsId,
    parentId: folderCoursesId,
    name: "Physics 101",
    colorHex: "#1b7a48",
    isLocked: false,
    lockSalt: null,
    lockHash: null,
    sortOrder: 1,
    createdAt: now,
    updatedAt: now,
  });
  await db.put("folders", {
    id: folderPrivateId,
    parentId: null,
    name: "Personal Journal",
    colorHex: "#9a5b00",
    isLocked: true,
    lockSalt: salt,
    lockHash: hash,
    sortOrder: 2,
    createdAt: now,
    updatedAt: now,
  });

  const note1Id = uuid();
  const note2Id = uuid();
  const page1Id = uuid();
  const page2Id = uuid();

  await db.put("notes", {
    id: note1Id,
    folderId: folderPhysicsId,
    title: "Wave Optics & Interference",
    coverId: "minimal-slate",
    defaultTemplateId: null,
    isFavorite: true,
    deletedAt: null,
    createdAt: now,
    updatedAt: now,
  });
  await db.put("notes", {
    id: note2Id,
    folderId: folderCoursesId,
    title: "Weekly Study Plan",
    coverId: "warm-sand",
    defaultTemplateId: null,
    isFavorite: false,
    deletedAt: null,
    createdAt: now,
    updatedAt: now,
  });

  await db.put("pages", {
    id: page1Id,
    noteId: note1Id,
    pageIndex: 0,
    templateId: null,
    pattern: "ruled",
    paperColorHex: "#ffffff",
    pdfAssetKey: null,
    pdfPageNumber: null,
    width: 816,
    height: 1056,
    marginMode: "standard",
    rotation: 0,
    isBookmarked: true,
    createdAt: now,
    updatedAt: now,
  });
  await db.put("pages", {
    id: page2Id,
    noteId: note2Id,
    pageIndex: 0,
    templateId: null,
    pattern: "grid",
    paperColorHex: "#fdfbf7",
    pdfAssetKey: null,
    pdfPageNumber: null,
    width: 816,
    height: 1056,
    marginMode: "standard",
    rotation: 0,
    isBookmarked: false,
    createdAt: now,
    updatedAt: now,
  });

  await db.put("text_boxes", {
    id: uuid(),
    pageId: page1Id,
    x: 64,
    y: 64,
    width: 520,
    height: 80,
    plainText: "Double-slit interference: d sin(theta) = m lambda",
    fontSize: 18,
    colorHex: "#14171c",
    bold: true,
    italic: false,
    audioRecordingId: null,
    audioTimestampMs: null,
    createdAt: now,
    updatedAt: now,
  });

  await db.put("tape_masks", {
    id: uuid(),
    pageId: page1Id,
    x: 248,
    y: 108,
    width: 180,
    height: 32,
    colorHex: "#eab308",
    isRevealed: false,
    createdAt: now,
    updatedAt: now,
  });
}

export async function purgeExpiredTrash(): Promise<number> {
  const db = await getDb();
  const notes = await db.getAll("notes");
  const cutoff = Date.now() - THIRTY_DAYS_MS;
  let purged = 0;
  for (const n of notes) {
    if (n.deletedAt && new Date(n.deletedAt).getTime() < cutoff) {
      await permanentlyDeleteNote(n.id);
      purged++;
    }
  }
  return purged;
}

export async function listFolders(): Promise<Folder[]> {
  const db = await getDb();
  const all = await db.getAll("folders");
  return all.sort((a, b) => a.sortOrder - b.sortOrder || a.name.localeCompare(b.name));
}

export async function upsertFolder(
  input: Partial<Folder> & { name: string },
  passcode?: string
): Promise<Folder> {
  const db = await getDb();
  const all = await db.getAll("folders");
  const duplicate = all.find(
    (f) =>
      f.id !== input.id &&
      (f.parentId ?? null) === (input.parentId ?? null) &&
      f.name.trim().toLowerCase() === input.name.trim().toLowerCase()
  );
  if (duplicate) {
    throw new Error("A folder with this name already exists here.");
  }

  const now = new Date().toISOString();
  const existing = input.id ? await db.get("folders", input.id) : undefined;
  let lockSalt = existing?.lockSalt ?? null;
  let lockHash = existing?.lockHash ?? null;

  if (input.isLocked && passcode) {
    lockSalt = uuid();
    lockHash = await hashPasscode(passcode, lockSalt);
  } else if (input.isLocked === false) {
    lockSalt = null;
    lockHash = null;
  }

  const folder: Folder = {
    id: input.id ?? uuid(),
    parentId: input.parentId ?? existing?.parentId ?? null,
    name: input.name.trim(),
    colorHex: input.colorHex ?? existing?.colorHex ?? "#2b59e6",
    isLocked: input.isLocked ?? existing?.isLocked ?? false,
    lockSalt,
    lockHash,
    sortOrder: input.sortOrder ?? existing?.sortOrder ?? all.length,
    createdAt: existing?.createdAt ?? now,
    updatedAt: now,
  };
  await db.put("folders", folder);
  return folder;
}

export async function deleteFolder(folderId: string): Promise<void> {
  const db = await getDb();
  const folders = await db.getAll("folders");
  const toDelete = new Set<string>([folderId]);
  let changed = true;
  while (changed) {
    changed = false;
    for (const f of folders) {
      if (f.parentId && toDelete.has(f.parentId) && !toDelete.has(f.id)) {
        toDelete.add(f.id);
        changed = true;
      }
    }
  }
  const notes = await db.getAll("notes");
  for (const n of notes) {
    if (n.folderId && toDelete.has(n.folderId)) {
      await db.put("notes", { ...n, folderId: null, updatedAt: new Date().toISOString() });
    }
  }
  for (const id of toDelete) {
    await db.delete("folders", id);
  }
}

export async function listNotes(includeDeleted = false): Promise<Note[]> {
  const db = await getDb();
  const all = await db.getAll("notes");
  return all
    .filter((n) => (includeDeleted ? true : n.deletedAt === null))
    .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
}

export async function getNote(noteId: string): Promise<Note | undefined> {
  const db = await getDb();
  return db.get("notes", noteId);
}

export async function createNote(params: {
  title?: string;
  folderId?: string | null;
  pattern?: "blank" | "ruled" | "grid" | "dot";
  paperColorHex?: string;
}): Promise<Note> {
  const db = await getDb();
  const now = new Date().toISOString();
  const note: Note = {
    id: uuid(),
    folderId: params.folderId ?? null,
    title: params.title?.trim() || "Untitled Note",
    coverId: "minimal-slate",
    defaultTemplateId: null,
    isFavorite: false,
    deletedAt: null,
    createdAt: now,
    updatedAt: now,
  };
  await db.put("notes", note);
  await db.put("pages", {
    id: uuid(),
    noteId: note.id,
    pageIndex: 0,
    templateId: null,
    pattern: params.pattern ?? "ruled",
    paperColorHex: params.paperColorHex ?? "#ffffff",
    pdfAssetKey: null,
    pdfPageNumber: null,
    width: 816,
    height: 1056,
    marginMode: "standard",
    rotation: 0,
    isBookmarked: false,
    createdAt: now,
    updatedAt: now,
  });
  return note;
}

export async function updateNote(noteId: string, patch: Partial<Note>): Promise<Note | undefined> {
  const db = await getDb();
  const existing = await db.get("notes", noteId);
  if (!existing) return undefined;
  const updated: Note = {
    ...existing,
    ...patch,
    id: existing.id,
    updatedAt: new Date().toISOString(),
  };
  await db.put("notes", updated);
  return updated;
}

export async function softDeleteNote(noteId: string): Promise<void> {
  await updateNote(noteId, { deletedAt: new Date().toISOString() });
}

export async function restoreNote(noteId: string): Promise<void> {
  await updateNote(noteId, { deletedAt: null });
}

export async function permanentlyDeleteNote(noteId: string): Promise<void> {
  const db = await getDb();
  const pages = await db.getAllFromIndex("pages", "by-note", noteId);
  for (const p of pages) {
    const strokes = await db.getAllFromIndex("strokes", "by-page", p.id);
    for (const s of strokes) await db.delete("strokes", s.id);
    const tbs = await db.getAllFromIndex("text_boxes", "by-page", p.id);
    for (const tb of tbs) await db.delete("text_boxes", tb.id);
    const medias = await db.getAllFromIndex("media_objects", "by-page", p.id);
    for (const m of medias) {
      if (m.assetKey) await db.delete("blobs", m.assetKey);
      await db.delete("media_objects", m.id);
    }
    const tapes = await db.getAllFromIndex("tape_masks", "by-page", p.id);
    for (const t of tapes) await db.delete("tape_masks", t.id);
    await db.delete("pages", p.id);
  }
  const recordings = await db.getAllFromIndex("audio_recordings", "by-note", noteId);
  for (const r of recordings) {
    await db.delete("blobs", r.audioBlobKey);
    await db.delete("audio_recordings", r.id);
  }
  const ocrs = await db.getAllFromIndex("ocr_index", "by-note", noteId);
  for (const o of ocrs) await db.delete("ocr_index", o.id);
  const outlines = await db.getAllFromIndex("pdf_outlines", "by-note", noteId);
  for (const ol of outlines) await db.delete("pdf_outlines", ol.id);
  await db.delete("notes", noteId);
}

export async function listPages(noteId: string): Promise<Page[]> {
  const db = await getDb();
  const pages = await db.getAllFromIndex("pages", "by-note", noteId);
  return pages.sort((a, b) => a.pageIndex - b.pageIndex);
}

export async function addPage(
  noteId: string,
  opts?: Partial<Pick<Page, "pattern" | "paperColorHex" | "pdfAssetKey" | "pdfPageNumber" | "marginMode" | "width" | "height">>
): Promise<Page> {
  const db = await getDb();
  const pages = await listPages(noteId);
  const now = new Date().toISOString();
  const page: Page = {
    id: uuid(),
    noteId,
    pageIndex: pages.length,
    templateId: null,
    pattern: opts?.pattern ?? pages[pages.length - 1]?.pattern ?? "ruled",
    paperColorHex: opts?.paperColorHex ?? pages[pages.length - 1]?.paperColorHex ?? "#ffffff",
    pdfAssetKey: opts?.pdfAssetKey ?? null,
    pdfPageNumber: opts?.pdfPageNumber ?? null,
    width: opts?.width ?? 816,
    height: opts?.height ?? 1056,
    marginMode: opts?.marginMode ?? "standard",
    rotation: 0,
    isBookmarked: false,
    createdAt: now,
    updatedAt: now,
  };
  await db.put("pages", page);
  await updateNote(noteId, {});
  return page;
}

export async function updatePage(pageId: string, patch: Partial<Page>): Promise<void> {
  const db = await getDb();
  const existing = await db.get("pages", pageId);
  if (!existing) return;
  await db.put("pages", { ...existing, ...patch, updatedAt: new Date().toISOString() });
}

export async function reorderPages(noteId: string, orderedPageIds: string[]): Promise<void> {
  const db = await getDb();
  for (let i = 0; i < orderedPageIds.length; i++) {
    const p = await db.get("pages", orderedPageIds[i]);
    if (p && p.noteId === noteId) {
      await db.put("pages", { ...p, pageIndex: i, updatedAt: new Date().toISOString() });
    }
  }
}

export async function deletePage(noteId: string, pageId: string): Promise<void> {
  const db = await getDb();
  const pages = await listPages(noteId);
  if (pages.length <= 1) return;
  await db.delete("pages", pageId);
  const remaining = pages.filter((p) => p.id !== pageId);
  await reorderPages(
    noteId,
    remaining.map((p) => p.id)
  );
}

export async function listStrokes(pageId: string): Promise<Stroke[]> {
  const db = await getDb();
  return db.getAllFromIndex("strokes", "by-page", pageId);
}

export async function saveStroke(stroke: Stroke): Promise<void> {
  const db = await getDb();
  await db.put("strokes", stroke);
}

export async function deleteStroke(strokeId: string): Promise<void> {
  const db = await getDb();
  await db.delete("strokes", strokeId);
}

export async function listTextBoxes(pageId: string): Promise<TextBox[]> {
  const db = await getDb();
  return db.getAllFromIndex("text_boxes", "by-page", pageId);
}

export async function saveTextBox(tb: TextBox): Promise<void> {
  const db = await getDb();
  await db.put("text_boxes", tb);
}

export async function deleteTextBox(id: string): Promise<void> {
  const db = await getDb();
  await db.delete("text_boxes", id);
}

export async function listMediaObjects(pageId: string): Promise<MediaObject[]> {
  const db = await getDb();
  return db.getAllFromIndex("media_objects", "by-page", pageId);
}

export async function saveMediaObject(media: MediaObject): Promise<void> {
  const db = await getDb();
  await db.put("media_objects", media);
}

export async function deleteMediaObject(id: string): Promise<void> {
  const db = await getDb();
  await db.delete("media_objects", id);
}

export async function listTapeMasks(pageId: string): Promise<TapeMask[]> {
  const db = await getDb();
  return db.getAllFromIndex("tape_masks", "by-page", pageId);
}

export async function saveTapeMask(tape: TapeMask): Promise<void> {
  const db = await getDb();
  await db.put("tape_masks", tape);
}

export async function deleteTapeMask(id: string): Promise<void> {
  const db = await getDb();
  await db.delete("tape_masks", id);
}

export async function saveBlob(key: string, blob: Blob): Promise<void> {
  const db = await getDb();
  await db.put("blobs", blob, key);
}

export async function getBlob(key: string): Promise<Blob | undefined> {
  const db = await getDb();
  return db.get("blobs", key);
}

export async function listAudioRecordings(noteId: string): Promise<AudioRecording[]> {
  const db = await getDb();
  const list = await db.getAllFromIndex("audio_recordings", "by-note", noteId);
  return list.sort((a, b) => a.createdAt.localeCompare(b.createdAt));
}

export async function saveAudioRecording(rec: AudioRecording, blob: Blob): Promise<void> {
  const db = await getDb();
  await db.put("blobs", blob, rec.audioBlobKey);
  await db.put("audio_recordings", rec);
}

export async function updateAudioRecording(
  id: string,
  patch: Partial<AudioRecording>
): Promise<void> {
  const db = await getDb();
  const existing = await db.get("audio_recordings", id);
  if (!existing) return;
  await db.put("audio_recordings", {
    ...existing,
    ...patch,
    id: existing.id,
    updatedAt: new Date().toISOString(),
  });
}

export async function savePdfOutline(
  noteId: string,
  pdfAssetKey: string,
  items: PdfOutlineItem[]
): Promise<void> {
  if (items.length === 0) return;
  const db = await getDb();
  await db.put("pdf_outlines", {
    id: uuid(),
    noteId,
    pdfAssetKey,
    items,
    createdAt: new Date().toISOString(),
  });
}

export async function listPdfOutlines(noteId: string): Promise<PdfOutlineRecord[]> {
  const db = await getDb();
  return db.getAllFromIndex("pdf_outlines", "by-note", noteId);
}

export async function upsertOcrIndex(
  noteId: string,
  pageId: string,
  extractedText: string
): Promise<void> {
  const db = await getDb();
  const existing = (await db.getAllFromIndex("ocr_index", "by-note", noteId)).find(
    (x) => x.pageId === pageId
  );
  await db.put("ocr_index", {
    id: existing?.id ?? uuid(),
    noteId,
    pageId,
    extractedText,
    language: "en",
    indexedAt: new Date().toISOString(),
  });
}

export async function searchNotes(
  query: string,
  folderIdFilter?: string | null,
  unlockedFolderIds: Set<string> = new Set()
): Promise<SearchMatch[]> {
  const q = query.trim().toLowerCase();
  if (!q) return [];
  const db = await getDb();
  const [notes, folders, pages, textBoxes, ocrs] = await Promise.all([
    listNotes(false),
    listFolders(),
    db.getAll("pages"),
    db.getAll("text_boxes"),
    db.getAll("ocr_index"),
  ]);

  const lockedFolders = new Set(
    folders.filter((f) => f.isLocked && !unlockedFolderIds.has(f.id)).map((f) => f.id)
  );

  const pageById = new Map(pages.map((p) => [p.id, p]));
  const matches: SearchMatch[] = [];

  for (const note of notes) {
    if (note.folderId && lockedFolders.has(note.folderId)) continue;
    if (folderIdFilter && note.folderId !== folderIdFilter) continue;

    if (note.title.toLowerCase().includes(q)) {
      matches.push({
        noteId: note.id,
        noteTitle: note.title,
        folderId: note.folderId,
        pageId: null,
        pageNumber: null,
        snippet: note.title,
        source: "title",
      });
    }
  }

  const noteMap = new Map(notes.map((n) => [n.id, n]));

  for (const tb of textBoxes) {
    const page = pageById.get(tb.pageId);
    if (!page) continue;
    const note = noteMap.get(page.noteId);
    if (!note) continue;
    if (note.folderId && lockedFolders.has(note.folderId)) continue;
    if (folderIdFilter && note.folderId !== folderIdFilter) continue;
    if (tb.plainText.toLowerCase().includes(q)) {
      matches.push({
        noteId: note.id,
        noteTitle: note.title,
        folderId: note.folderId,
        pageId: page.id,
        pageNumber: page.pageIndex + 1,
        snippet: tb.plainText.slice(0, 100),
        source: "text",
      });
    }
  }

  for (const o of ocrs) {
    const note = noteMap.get(o.noteId);
    const page = pageById.get(o.pageId);
    if (!note || !page) continue;
    if (note.folderId && lockedFolders.has(note.folderId)) continue;
    if (folderIdFilter && note.folderId !== folderIdFilter) continue;
    if (o.extractedText.toLowerCase().includes(q)) {
      matches.push({
        noteId: note.id,
        noteTitle: note.title,
        folderId: note.folderId,
        pageId: page.id,
        pageNumber: page.pageIndex + 1,
        snippet: o.extractedText.slice(0, 100),
        source: "pdf_ocr",
      });
    }
  }

  return matches;
}

export async function getSettings(): Promise<AppSettings> {
  const db = await getDb();
  const s = await db.get("settings", "default");
  const defaults: AppSettings = {
    id: "default",
    defaultPattern: "ruled",
    defaultPaperColorHex: "#ffffff",
    defaultMarginMode: "standard",
    focusGestureEnabled: true,
    fingerDrawingEnabled: true,
    pinchZoomEnabled: true,
    oneFingerScrollWithStylus: true,
    autoDeselectEraser: false,
    rulerUnits: "metric",
    ocrLanguage: "en",
    backupProvider: "none",
    updatedAt: new Date().toISOString(),
  };
  return s ? { ...defaults, ...s } : defaults;
}

export async function saveSettings(patch: Partial<AppSettings>): Promise<AppSettings> {
  const db = await getDb();
  const current = await getSettings();
  const updated: AppSettings = {
    ...current,
    ...patch,
    id: "default",
    updatedAt: new Date().toISOString(),
  };
  await db.put("settings", updated);
  return updated;
}
