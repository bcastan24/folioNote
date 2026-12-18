"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  FileText,
  Folder as FolderIcon,
  FolderPlus,
  Grid,
  List,
  Lock,
  Menu,
  MoreHorizontal,
  Plus,
  RotateCcw,
  Settings,
  Star,
  Trash2,
  Upload,
  X,
} from "lucide-react";
import { ThemeToggle } from "@/components/ThemeToggle";
import { Button } from "@/components/ui/Button";
import { SearchInput } from "@/components/ui/SearchInput";
import { ModalSheet } from "@/components/ui/ModalSheet";
import { Toast, type ToastVariant } from "@/components/ui/Toast";
import {
  createNote,
  deleteFolder,
  ensureSeedData,
  listFolders,
  listNotes,
  permanentlyDeleteNote,
  purgeExpiredTrash,
  restoreNote,
  searchNotes,
  softDeleteNote,
  updateNote,
  upsertFolder,
  verifyFolderPasscode,
} from "@/lib/data/db";
import { importPdfToNote } from "@/lib/data/pdfImport";
import type { Folder, Note, SearchMatch } from "@/lib/data/types";

type SmartView = "all" | "favorites" | "unfiled" | "trash";

const FOLDER_COLORS = [
  "#2b59e6",
  "#1b7a48",
  "#9a5b00",
  "#c62828",
  "#6d28d9",
  "#0e7490",
  "#4b5563",
];

function daysRemaining(deletedAt: string): number {
  const elapsed = Date.now() - new Date(deletedAt).getTime();
  return Math.max(0, Math.ceil((30 * 24 * 60 * 60 * 1000 - elapsed) / (24 * 60 * 60 * 1000)));
}

export default function LibraryPage() {
  const router = useRouter();
  const pdfInputRef = useRef<HTMLInputElement>(null);

  const [loading, setLoading] = useState(true);
  const [folders, setFolders] = useState<Folder[]>([]);
  const [notes, setNotes] = useState<Note[]>([]);
  const [trashedNotes, setTrashedNotes] = useState<Note[]>([]);
  const [unlockedFolders, setUnlockedFolders] = useState<Set<string>>(new Set());

  const [smartView, setSmartView] = useState<SmartView>("all");
  const [activeFolderId, setActiveFolderId] = useState<string | null>(null);
  const [viewMode, setViewMode] = useState<"grid" | "list">("grid");
  const [sortBy, setSortBy] = useState<"updated" | "title">("updated");
  const [searchQuery, setSearchQuery] = useState("");
  const [searchResults, setSearchResults] = useState<SearchMatch[]>([]);
  const [mobileNavOpen, setMobileNavOpen] = useState(false);

  // S02 Folder modal
  const [folderModalOpen, setFolderModalOpen] = useState(false);
  const [editingFolder, setEditingFolder] = useState<Folder | null>(null);
  const [folderName, setFolderName] = useState("");
  const [folderColor, setFolderColor] = useState(FOLDER_COLORS[0]);
  const [folderParentId, setFolderParentId] = useState<string>("");
  const [folderLocked, setFolderLocked] = useState(false);
  const [folderPasscode, setFolderPasscode] = useState("");
  const [folderError, setFolderError] = useState<string | null>(null);

  // S03 Unlock modal
  const [unlockTarget, setUnlockTarget] = useState<Folder | null>(null);
  const [unlockPasscode, setUnlockPasscode] = useState("");
  const [unlockError, setUnlockError] = useState<string | null>(null);

  // Move to folder modal & drag-and-drop
  const [moveTargetNote, setMoveTargetNote] = useState<Note | null>(null);
  const [dragOverFolderId, setDragOverFolderId] = useState<string | null>(null);

  const [toast, setToast] = useState<{ variant: ToastVariant; message: string } | null>(null);

  const refreshData = useCallback(async () => {
    await ensureSeedData();
    await purgeExpiredTrash();
    const [fList, allNotes] = await Promise.all([listFolders(), listNotes(true)]);
    setFolders(fList);
    setNotes(allNotes.filter((n) => n.deletedAt === null));
    setTrashedNotes(allNotes.filter((n) => n.deletedAt !== null));
    setLoading(false);
  }, []);

  useEffect(() => {
    refreshData();
  }, [refreshData]);

  useEffect(() => {
    let cancelled = false;
    if (!searchQuery.trim()) {
      setSearchResults([]);
      return;
    }
    const timer = setTimeout(async () => {
      const hits = await searchNotes(
        searchQuery,
        activeFolderId,
        unlockedFolders
      );
      if (!cancelled) setSearchResults(hits);
    }, 150);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [searchQuery, activeFolderId, unlockedFolders]);

  const folderMap = useMemo(() => new Map(folders.map((f) => [f.id, f])), [folders]);

  const visibleNotes = useMemo(() => {
    if (smartView === "trash" && !activeFolderId) {
      return trashedNotes;
    }
    let filtered = notes.filter((n) => {
      if (activeFolderId) return n.folderId === activeFolderId;
      if (smartView === "favorites") {
        const f = n.folderId ? folderMap.get(n.folderId) : null;
        if (f?.isLocked && !unlockedFolders.has(f.id)) return false;
        return n.isFavorite;
      }
      if (smartView === "unfiled") return n.folderId === null;
      const f = n.folderId ? folderMap.get(n.folderId) : null;
      if (f?.isLocked && !unlockedFolders.has(f.id)) return false;
      return true;
    });
    filtered = [...filtered].sort((a, b) =>
      sortBy === "title"
        ? a.title.localeCompare(b.title)
        : b.updatedAt.localeCompare(a.updatedAt)
    );
    return filtered;
  }, [notes, trashedNotes, smartView, activeFolderId, folderMap, unlockedFolders, sortBy]);

  const handleCreateNote = async () => {
    const note = await createNote({
      title: "Untitled Note",
      folderId: activeFolderId,
    });
    router.push(`/note?id=${note.id}`);
  };

  const handleImportPdf = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const note = await createNote({
        title: file.name.replace(/\.pdf$/i, ""),
        folderId: activeFolderId,
      });
      const pages = await importPdfToNote(note.id, file, "standard");
      setToast({
        variant: "success",
        message: `Imported ${pages.length} PDF page${pages.length === 1 ? "" : "s"}.`,
      });
      router.push(`/note?id=${note.id}`);
    } catch {
      setToast({
        variant: "danger",
        message: "Could not import PDF. Check that it is not password-protected.",
      });
    } finally {
      e.target.value = "";
    }
  };

  const openCreateFolder = () => {
    setEditingFolder(null);
    setFolderName("");
    setFolderColor(FOLDER_COLORS[0]);
    setFolderParentId(activeFolderId ?? "");
    setFolderLocked(false);
    setFolderPasscode("");
    setFolderError(null);
    setFolderModalOpen(true);
  };

  const openEditFolder = (f: Folder) => {
    setEditingFolder(f);
    setFolderName(f.name);
    setFolderColor(f.colorHex);
    setFolderParentId(f.parentId ?? "");
    setFolderLocked(f.isLocked);
    setFolderPasscode("");
    setFolderError(null);
    setFolderModalOpen(true);
  };

  const handleSaveFolder = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!folderName.trim()) {
      setFolderError("Folder name is required.");
      return;
    }
    if (folderLocked && !editingFolder?.lockHash && folderPasscode.length < 4) {
      setFolderError("Enter a passcode of at least 4 characters.");
      return;
    }
    try {
      await upsertFolder(
        {
          id: editingFolder?.id,
          name: folderName,
          colorHex: folderColor,
          parentId: folderParentId || null,
          isLocked: folderLocked,
        },
        folderPasscode || undefined
      );
      setFolderModalOpen(false);
      await refreshData();
      setToast({ variant: "success", message: "Folder saved." });
    } catch (err) {
      setFolderError(err instanceof Error ? err.message : "Could not save folder.");
    }
  };

  const handleSelectFolder = (folder: Folder) => {
    setMobileNavOpen(false);
    if (folder.isLocked && !unlockedFolders.has(folder.id)) {
      setUnlockTarget(folder);
      setUnlockPasscode("");
      setUnlockError(null);
      return;
    }
    setActiveFolderId(folder.id);
    setSmartView("all");
  };

  const handleUnlockSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!unlockTarget) return;
    const ok = await verifyFolderPasscode(unlockTarget, unlockPasscode);
    if (!ok) {
      setUnlockError("Incorrect passcode. Try again.");
      return;
    }
    setUnlockedFolders((prev) => new Set(prev).add(unlockTarget.id));
    setActiveFolderId(unlockTarget.id);
    setSmartView("all");
    setUnlockTarget(null);
  };

  const handleMoveNoteToFolder = async (noteId: string, targetFolderId: string | null) => {
    await updateNote(noteId, { folderId: targetFolderId });
    await refreshData();
    const destName = targetFolderId
      ? folderMap.get(targetFolderId)?.name ?? "folder"
      : "Unfiled";
    setToast({ variant: "success", message: `Moved note to ${destName}.` });
  };

  const renderFolderTree = (parentId: string | null = null, depth = 0) => {
    const children = folders.filter((f) => (f.parentId ?? null) === parentId);
    return children.map((f) => {
      const active = activeFolderId === f.id;
      const locked = f.isLocked && !unlockedFolders.has(f.id);
      const isDragOver = dragOverFolderId === f.id;
      return (
        <div key={f.id}>
          <div
            onDragOver={(e) => {
              e.preventDefault();
              setDragOverFolderId(f.id);
            }}
            onDragLeave={() => {
              if (dragOverFolderId === f.id) setDragOverFolderId(null);
            }}
            onDrop={async (e) => {
              e.preventDefault();
              setDragOverFolderId(null);
              const noteId = e.dataTransfer.getData("text/note-id");
              if (noteId) await handleMoveNoteToFolder(noteId, f.id);
            }}
            className={[
              "group flex items-center justify-between rounded-sm px-2.5 py-1.5 text-sm transition-colors",
              isDragOver
                ? "ring-2 ring-accent bg-accent-soft text-accent font-medium"
                : active
                ? "bg-accent-soft text-accent font-medium"
                : "text-text hover:bg-surface-hover",
            ].join(" ")}
            style={{ paddingLeft: `${10 + depth * 14}px` }}
          >
            <button
              type="button"
              onClick={() => handleSelectFolder(f)}
              className="flex flex-1 items-center gap-2 text-left truncate"
            >
              <FolderIcon
                className="h-4 w-4 shrink-0"
                style={{ color: f.colorHex }}
                aria-hidden="true"
              />
              <span className="truncate">{f.name}</span>
              {locked && <Lock className="h-3.5 w-3.5 text-text-muted shrink-0" />}
            </button>
            <button
              type="button"
              onClick={() => openEditFolder(f)}
              aria-label={`Edit ${f.name}`}
              className="opacity-0 group-hover:opacity-100 focus:opacity-100 text-xs text-text-muted hover:text-text px-1"
            >
              Edit
            </button>
          </div>
          {renderFolderTree(f.id, depth + 1)}
        </div>
      );
    });
  };

  const sidebarContent = (
    <div className="flex h-full flex-col bg-surface border-r border-border">
      <div className="flex items-center justify-between px-4 pt-[env(safe-area-inset-top)] min-h-[calc(52px+env(safe-area-inset-top))] border-b border-border">
        <span className="text-base font-bold tracking-tight text-text">FolioNote</span>
        <div className="flex items-center gap-1">
          <ThemeToggle />
          <Link
            href="/settings"
            aria-label="Settings"
            className="rounded-md p-1.5 text-text-muted hover:bg-surface-hover hover:text-text"
          >
            <Settings className="h-4 w-4" />
          </Link>
        </div>
      </div>

      <nav className="flex-1 overflow-y-auto p-3 space-y-5" aria-label="Library navigation">
        <div className="space-y-1">
          {[
            { id: "all" as const, label: "All Notes", icon: FileText },
            { id: "favorites" as const, label: "Favorites", icon: Star },
            { id: "unfiled" as const, label: "Unfiled", icon: FolderIcon },
            { id: "trash" as const, label: `Recently Deleted (${trashedNotes.length})`, icon: Trash2 },
          ].map(({ id, label, icon: Icon }) => {
            const active = !activeFolderId && smartView === id;
            const isUnfiledDrop = id === "unfiled" && dragOverFolderId === "__unfiled__";
            return (
              <button
                key={id}
                type="button"
                onDragOver={(e) => {
                  if (id !== "unfiled") return;
                  e.preventDefault();
                  setDragOverFolderId("__unfiled__");
                }}
                onDragLeave={() => {
                  if (dragOverFolderId === "__unfiled__") setDragOverFolderId(null);
                }}
                onDrop={async (e) => {
                  if (id !== "unfiled") return;
                  e.preventDefault();
                  setDragOverFolderId(null);
                  const noteId = e.dataTransfer.getData("text/note-id");
                  if (noteId) await handleMoveNoteToFolder(noteId, null);
                }}
                onClick={() => {
                  setActiveFolderId(null);
                  setSmartView(id);
                  setMobileNavOpen(false);
                }}
                aria-current={active ? "page" : undefined}
                className={[
                  "flex w-full items-center gap-2.5 rounded-sm px-2.5 py-1.5 text-sm transition-colors",
                  isUnfiledDrop
                    ? "ring-2 ring-accent bg-accent-soft text-accent font-medium"
                    : active
                    ? "bg-accent-soft text-accent font-medium"
                    : "text-text hover:bg-surface-hover",
                ].join(" ")}
              >
                <Icon className="h-4 w-4 shrink-0" aria-hidden="true" />
                <span className="truncate">{label}</span>
              </button>
            );
          })}
        </div>

        <div>
          <div className="mb-1.5 flex items-center justify-between px-2">
            <span className="text-xs font-semibold uppercase tracking-wider text-text-muted">
              Folders
            </span>
            <button
              type="button"
              onClick={openCreateFolder}
              aria-label="New folder"
              className="rounded-sm p-1 text-text-muted hover:bg-surface-hover hover:text-text"
            >
              <FolderPlus className="h-4 w-4" />
            </button>
          </div>
          <div className="space-y-0.5">{renderFolderTree(null, 0)}</div>
        </div>
      </nav>

      <div className="border-t border-border p-3 text-xs text-text-muted">
        Local-first · IndexedDB + Rust/WASM
      </div>
    </div>
  );

  const activeTitle = activeFolderId
    ? folderMap.get(activeFolderId)?.name ?? "Folder"
    : smartView === "trash"
    ? "Recently Deleted"
    : smartView === "favorites"
    ? "Favorites"
    : smartView === "unfiled"
    ? "Unfiled Notes"
    : "All Notes";

  return (
    <div className="flex h-screen overflow-hidden bg-bg">
      {/* Desktop Sidebar */}
      <aside className="hidden md:block w-[264px] shrink-0">{sidebarContent}</aside>

      {/* Mobile Drawer */}
      {mobileNavOpen && (
        <div className="fixed inset-0 z-40 flex md:hidden animate-fade-in">
          <div className="w-[264px] h-full shadow-pop animate-sheet-in">{sidebarContent}</div>
          <div
            className="flex-1 bg-ink-black/40"
            onClick={() => setMobileNavOpen(false)}
            aria-hidden="true"
          />
          <button
            type="button"
            onClick={() => setMobileNavOpen(false)}
            aria-label="Close sidebar"
            className="absolute right-3 top-3 rounded-full bg-surface-elevated p-2 text-text shadow-card"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      )}

      {/* Main Content */}
      <div className="flex flex-1 flex-col min-w-0">
        <header className="flex items-center justify-between gap-2 border-b border-border px-4 pt-[env(safe-area-inset-top)] min-h-[calc(52px+env(safe-area-inset-top))] shrink-0">
          <div className="flex items-center gap-2 min-w-0">
            <Button
              variant="icon"
              size="sm"
              className="md:hidden"
              onClick={() => setMobileNavOpen(true)}
              aria-label="Open folders"
            >
              <Menu className="h-5 w-5" />
            </Button>
            <h1 className="text-base font-semibold text-text truncate">{activeTitle}</h1>
          </div>

          <div className="flex items-center gap-2">
            <input
              ref={pdfInputRef}
              type="file"
              accept="application/pdf"
              className="hidden"
              onChange={handleImportPdf}
            />
            <Button
              variant="secondary"
              size="sm"
              onClick={() => pdfInputRef.current?.click()}
              aria-label="Import PDF"
            >
              <Upload className="h-4 w-4" />
              <span className="hidden sm:inline">Import PDF</span>
            </Button>
            <Button variant="primary" size="sm" onClick={handleCreateNote}>
              <Plus className="h-4 w-4" />
              <span>New Note</span>
            </Button>
          </div>
        </header>

        {/* Search & View Controls */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border bg-surface/50 px-4 py-2.5">
          <SearchInput
            value={searchQuery}
            onChange={setSearchQuery}
            placeholder="Search titles, text, and PDFs..."
            size="sm"
            className="w-full sm:w-72"
          />
          <div className="flex items-center gap-2">
            <select
              aria-label="Sort notes"
              value={sortBy}
              onChange={(e) => setSortBy(e.target.value as "updated" | "title")}
              className="h-8 rounded-md border border-border-input bg-bg px-2 text-xs text-text"
            >
              <option value="updated">Sort: Recent</option>
              <option value="title">Sort: Title</option>
            </select>
            <div className="flex rounded-md border border-border bg-bg p-0.5">
              <button
                type="button"
                aria-label="Grid view"
                aria-pressed={viewMode === "grid"}
                onClick={() => setViewMode("grid")}
                className={[
                  "rounded-sm p-1.5",
                  viewMode === "grid" ? "bg-accent-soft text-accent" : "text-text-muted",
                ].join(" ")}
              >
                <Grid className="h-3.5 w-3.5" />
              </button>
              <button
                type="button"
                aria-label="List view"
                aria-pressed={viewMode === "list"}
                onClick={() => setViewMode("list")}
                className={[
                  "rounded-sm p-1.5",
                  viewMode === "list" ? "bg-accent-soft text-accent" : "text-text-muted",
                ].join(" ")}
              >
                <List className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>
        </div>

        {/* Body */}
        <main className="flex-1 overflow-y-auto p-4">
          {searchQuery.trim() ? (
            <section aria-label="Search results" className="space-y-3">
              <p className="text-xs font-medium text-text-muted">
                {searchResults.length} match{searchResults.length === 1 ? "" : "es"} for &ldquo;{searchQuery}&rdquo;
              </p>
              {searchResults.length === 0 ? (
                <div className="rounded-md border border-border bg-surface p-8 text-center text-sm text-text-muted">
                  No matching notes or PDF text found.
                </div>
              ) : (
                <div className="space-y-2">
                  {searchResults.map((m, i) => (
                    <Link
                      key={`${m.noteId}-${m.pageId ?? i}`}
                      href={`/note?id=${m.noteId}${m.pageNumber ? `&page=${m.pageNumber}` : ""}`}
                      className="block rounded-md border border-border bg-surface-elevated p-3 shadow-card hover:border-accent transition-colors"
                    >
                      <div className="flex items-center justify-between">
                        <span className="font-medium text-sm text-text">{m.noteTitle}</span>
                        <span className="text-xs text-text-muted uppercase">{m.source}</span>
                      </div>
                      <p className="mt-1 text-xs text-text-muted truncate">{m.snippet}</p>
                    </Link>
                  ))}
                </div>
              )}
            </section>
          ) : loading ? (
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {[1, 2, 3].map((k) => (
                <div key={k} className="h-36 animate-pulse rounded-md bg-surface" />
              ))}
            </div>
          ) : visibleNotes.length === 0 ? (
            <div className="flex flex-col items-center justify-center rounded-lg border border-dashed border-border py-16 text-center">
              <FileText className="h-10 w-10 text-text-muted mb-3" />
              <p className="text-sm font-medium text-text">
                {smartView === "trash" ? "Trash is empty" : "No notes here yet"}
              </p>
              <p className="mt-1 text-xs text-text-muted">
                {smartView === "trash"
                  ? "Deleted notes stay here for 30 days before automatic purge."
                  : "Create a new note or import a PDF to start writing."}
              </p>
              {smartView !== "trash" && (
                <Button variant="primary" size="sm" className="mt-4" onClick={handleCreateNote}>
                  Create Note
                </Button>
              )}
            </div>
          ) : viewMode === "grid" ? (
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
              {visibleNotes.map((note) => {
                const isTrash = Boolean(note.deletedAt);
                const folderColorHex = note.folderId
                  ? folderMap.get(note.folderId)?.colorHex ?? "#3b5bdb"
                  : "#3b5bdb";
                return (
                  <div
                    key={note.id}
                    draggable={!isTrash}
                    onDragStart={(e) => {
                      e.dataTransfer.setData("text/note-id", note.id);
                    }}
                    className="group relative flex flex-col overflow-hidden rounded-md border border-border bg-surface-elevated p-3 shadow-card transition-all duration-base ease-ease hover:-translate-y-0.5 hover:border-accent/60 hover:shadow-pop"
                  >
                    <div
                      className="absolute inset-x-0 top-0 h-1"
                      style={{ backgroundColor: folderColorHex }}
                      aria-hidden="true"
                    />
                    <Link
                      href={isTrash ? "#" : `/note?id=${note.id}`}
                      onClick={(e) => {
                        if (isTrash) e.preventDefault();
                      }}
                      className="block flex-1 pt-1"
                    >
                      <div
                        className="mb-3 flex h-28 items-center justify-center rounded-sm transition-colors"
                        style={{ backgroundColor: `${folderColorHex}12`, color: folderColorHex }}
                      >
                        <FileText className="h-8 w-8" />
                      </div>
                      <div className="flex items-start justify-between gap-2">
                        <h2 className="text-sm font-semibold text-text truncate">{note.title}</h2>
                        {note.isFavorite && (
                          <Star className="h-3.5 w-3.5 fill-warning text-warning shrink-0" />
                        )}
                      </div>
                      <p className="mt-1 text-xs text-text-muted">
                        {isTrash && note.deletedAt
                          ? `${daysRemaining(note.deletedAt)} days left`
                          : new Date(note.updatedAt).toLocaleDateString()}
                      </p>
                    </Link>

                    <div className="mt-2 flex items-center justify-end gap-1 border-t border-border pt-2">
                      {isTrash ? (
                        <>
                          <Button
                            variant="ghost"
                            size="sm"
                            onClick={async () => {
                              await restoreNote(note.id);
                              await refreshData();
                            }}
                          >
                            <RotateCcw className="h-3.5 w-3.5" />
                            <span>Recover</span>
                          </Button>
                          <Button
                            variant="ghost"
                            size="sm"
                            onClick={async () => {
                              await permanentlyDeleteNote(note.id);
                              await refreshData();
                            }}
                          >
                            <Trash2 className="h-3.5 w-3.5 text-danger" />
                          </Button>
                        </>
                      ) : (
                        <>
                          <button
                            type="button"
                            aria-label={`Move ${note.title} to folder`}
                            title="Move to folder"
                            onClick={() => setMoveTargetNote(note)}
                            className="rounded-sm p-1 text-text-muted hover:bg-surface-hover hover:text-text"
                          >
                            <MoreHorizontal className="h-3.5 w-3.5" />
                          </button>
                          <button
                            type="button"
                            aria-label="Toggle favorite"
                            onClick={async () => {
                              await updateNote(note.id, { isFavorite: !note.isFavorite });
                              await refreshData();
                            }}
                            className="rounded-sm p-1 text-text-muted hover:bg-surface-hover"
                          >
                            <Star
                              className={`h-3.5 w-3.5 ${
                                note.isFavorite ? "fill-warning text-warning" : ""
                              }`}
                            />
                          </button>
                          <button
                            type="button"
                            aria-label={`Move ${note.title} to trash`}
                            onClick={async () => {
                              await softDeleteNote(note.id);
                              await refreshData();
                              setToast({ variant: "info", message: "Moved to Recently Deleted." });
                            }}
                            className="rounded-sm p-1 text-text-muted hover:bg-surface-hover hover:text-danger"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          ) : (
            <div className="divide-y divide-border rounded-md border border-border bg-surface-elevated">
              {visibleNotes.map((note) => {
                const isTrash = Boolean(note.deletedAt);
                return (
                  <div
                    key={note.id}
                    draggable={!isTrash}
                    onDragStart={(e) => {
                      e.dataTransfer.setData("text/note-id", note.id);
                    }}
                    className="flex items-center justify-between gap-3 px-4 py-3 hover:bg-surface-hover"
                  >
                    <Link
                      href={isTrash ? "#" : `/note?id=${note.id}`}
                      onClick={(e) => {
                        if (isTrash) e.preventDefault();
                      }}
                      className="flex flex-1 items-center gap-3 min-w-0"
                    >
                      <FileText className="h-4 w-4 text-text-muted shrink-0" />
                      <span className="text-sm font-medium text-text truncate">{note.title}</span>
                      <span className="text-xs text-text-muted shrink-0">
                        {isTrash && note.deletedAt
                          ? `${daysRemaining(note.deletedAt)}d left`
                          : new Date(note.updatedAt).toLocaleDateString()}
                      </span>
                    </Link>
                    {isTrash ? (
                      <div className="flex items-center gap-1">
                        <Button
                          variant="secondary"
                          size="sm"
                          onClick={async () => {
                            await restoreNote(note.id);
                            await refreshData();
                          }}
                        >
                          Recover
                        </Button>
                        <Button
                          variant="danger"
                          size="sm"
                          onClick={async () => {
                            await permanentlyDeleteNote(note.id);
                            await refreshData();
                          }}
                        >
                          Purge
                        </Button>
                      </div>
                    ) : (
                      <div className="flex items-center gap-1">
                        <Button
                          variant="ghost"
                          size="sm"
                          aria-label={`Move ${note.title} to folder`}
                          onClick={() => setMoveTargetNote(note)}
                        >
                          <MoreHorizontal className="h-4 w-4" />
                        </Button>
                        <Button
                          variant="ghost"
                          size="sm"
                          aria-label={`Delete ${note.title}`}
                          onClick={async () => {
                            await softDeleteNote(note.id);
                            await refreshData();
                          }}
                        >
                          <Trash2 className="h-4 w-4" />
                        </Button>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </main>
      </div>

      {/* S02 Folder Modal */}
      <ModalSheet
        open={folderModalOpen}
        onClose={() => setFolderModalOpen(false)}
        title={editingFolder ? "Edit Folder" : "New Folder"}
      >
        <form onSubmit={handleSaveFolder} className="space-y-4">
          {folderError && <Toast variant="danger" message={folderError} />}
          <div>
            <label className="block text-xs font-medium text-text mb-1">Folder Name</label>
            <input
              type="text"
              value={folderName}
              onChange={(e) => setFolderName(e.target.value)}
              placeholder="e.g. Organic Chemistry"
              className="h-10 w-full rounded-md border border-border-input bg-bg px-3 text-sm text-text"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-text mb-1.5">Color</label>
            <div className="flex flex-wrap gap-2">
              {FOLDER_COLORS.map((hex) => (
                <button
                  key={hex}
                  type="button"
                  aria-label={`Color ${hex}`}
                  onClick={() => setFolderColor(hex)}
                  className={[
                    "h-7 w-7 rounded-full border-2",
                    folderColor === hex ? "border-text scale-110" : "border-transparent",
                  ].join(" ")}
                  style={{ backgroundColor: hex }}
                />
              ))}
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-text mb-1">Parent Folder</label>
            <select
              value={folderParentId}
              onChange={(e) => setFolderParentId(e.target.value)}
              className="h-10 w-full rounded-md border border-border-input bg-bg px-3 text-sm text-text"
            >
              <option value="">None (Top level)</option>
              {folders
                .filter((f) => f.id !== editingFolder?.id)
                .map((f) => (
                  <option key={f.id} value={f.id}>
                    {f.name}
                  </option>
                ))}
            </select>
          </div>

          <div className="space-y-2 border-t border-border pt-3">
            <label className="flex items-center gap-2 text-sm text-text cursor-pointer">
              <input
                type="checkbox"
                checked={folderLocked}
                onChange={(e) => setFolderLocked(e.target.checked)}
              />
              <span>Lock folder with passcode</span>
            </label>
            {folderLocked && (
              <input
                type="password"
                value={folderPasscode}
                onChange={(e) => setFolderPasscode(e.target.value)}
                placeholder={editingFolder?.lockHash ? "Leave blank to keep current" : "4+ digit passcode"}
                className="h-10 w-full rounded-md border border-border-input bg-bg px-3 text-sm text-text"
              />
            )}
          </div>

          <div className="flex items-center justify-between pt-2">
            {editingFolder ? (
              <Button
                variant="danger"
                size="sm"
                onClick={async () => {
                  await deleteFolder(editingFolder.id);
                  if (activeFolderId === editingFolder.id) setActiveFolderId(null);
                  setFolderModalOpen(false);
                  await refreshData();
                }}
              >
                Delete Folder
              </Button>
            ) : (
              <span />
            )}
            <div className="flex gap-2">
              <Button variant="secondary" size="sm" onClick={() => setFolderModalOpen(false)}>
                Cancel
              </Button>
              <Button type="submit" variant="primary" size="sm">
                Save
              </Button>
            </div>
          </div>
        </form>
      </ModalSheet>

      {/* S03 Locked Folder Unlock */}
      <ModalSheet
        open={Boolean(unlockTarget)}
        onClose={() => setUnlockTarget(null)}
        title={`Unlock "${unlockTarget?.name ?? ""}"`}
        size="sm"
      >
        <form onSubmit={handleUnlockSubmit} className="space-y-4">
          {unlockError && <Toast variant="danger" message={unlockError} />}
          <p className="text-xs text-text-muted">
            Enter the passcode to open this locked folder. (Seed demo passcode: 1234)
          </p>
          <input
            type="password"
            autoFocus
            value={unlockPasscode}
            onChange={(e) => setUnlockPasscode(e.target.value)}
            placeholder="Passcode"
            className="h-10 w-full rounded-md border border-border-input bg-bg px-3 text-sm text-text"
          />
          <div className="flex justify-end gap-2">
            <Button variant="secondary" size="sm" onClick={() => setUnlockTarget(null)}>
              Cancel
            </Button>
            <Button type="submit" variant="primary" size="sm">
              Unlock
            </Button>
          </div>
        </form>
      </ModalSheet>

      {/* Move Note to Folder Modal */}
      <ModalSheet
        open={Boolean(moveTargetNote)}
        onClose={() => setMoveTargetNote(null)}
        title={`Move "${moveTargetNote?.title ?? ""}"`}
        size="sm"
      >
        <div className="space-y-1.5">
          <button
            type="button"
            onClick={async () => {
              if (!moveTargetNote) return;
              await handleMoveNoteToFolder(moveTargetNote.id, null);
              setMoveTargetNote(null);
            }}
            className="flex w-full items-center gap-2.5 rounded-md px-3 py-2 text-left text-sm text-text hover:bg-surface-hover"
          >
            <FolderIcon className="h-4 w-4 text-text-muted" />
            <span>Unfiled</span>
          </button>
          {folders.map((f) => (
            <button
              key={f.id}
              type="button"
              onClick={async () => {
                if (!moveTargetNote) return;
                await handleMoveNoteToFolder(moveTargetNote.id, f.id);
                setMoveTargetNote(null);
              }}
              className="flex w-full items-center gap-2.5 rounded-md px-3 py-2 text-left text-sm text-text hover:bg-surface-hover"
            >
              <FolderIcon className="h-4 w-4" style={{ color: f.colorHex }} />
              <span className="truncate">{f.name}</span>
              {f.isLocked && <Lock className="h-3.5 w-3.5 text-text-muted ml-auto" />}
            </button>
          ))}
        </div>
      </ModalSheet>

      {toast && (
        <div className="fixed bottom-4 right-4 z-50 max-w-sm">
          <Toast
            variant={toast.variant}
            message={toast.message}
            onDismiss={() => setToast(null)}
          />
        </div>
      )}
    </div>
  );
}
