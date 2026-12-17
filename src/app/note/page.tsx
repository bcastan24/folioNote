"use client";

import React, { Suspense } from "react";
import { useSearchParams } from "next/navigation";
import NoteEditorClient from "@/components/editor/NoteEditorClient";

function NoteRouteInner() {
  const searchParams = useSearchParams();
  const id = searchParams.get("id") ?? "";
  return <NoteEditorClient noteId={id} />;
}

export default function NotePage() {
  return (
    <Suspense
      fallback={
        <main className="flex h-screen items-center justify-center bg-canvas-bg">
          <div className="h-10 w-48 animate-pulse rounded-md bg-surface" />
        </main>
      }
    >
      <NoteRouteInner />
    </Suspense>
  );
}
