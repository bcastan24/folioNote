"use client";

import React, { useEffect, useRef, useState } from "react";
import { Mic, Pause, Play, RotateCcw, RotateCw, Square } from "lucide-react";
import { getBlob, saveAudioRecording, updateAudioRecording, uuid } from "@/lib/data/db";
import type { AudioRecording } from "@/lib/data/types";

export interface AudioBarProps {
  noteId: string;
  recordings: AudioRecording[];
  onRecordingsChange: (next: AudioRecording[]) => void;
  activeRecordingId: string | null;
  onActiveRecordingChange: (id: string | null) => void;
  isRecording: boolean;
  onRecordingStateChange: (recording: boolean, startPerfMs: number | null, recId: string | null) => void;
  playbackMs: number | null;
  onPlaybackMsChange: (ms: number | null) => void;
  jumpRequestMs: number | null;
  onJumpHandled: () => void;
}

function formatTime(ms: number): string {
  const totalSec = Math.max(0, Math.floor(ms / 1000));
  const m = Math.floor(totalSec / 60);
  const s = totalSec % 60;
  return `${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`;
}

export function AudioBar({
  noteId,
  recordings,
  onRecordingsChange,
  activeRecordingId,
  onActiveRecordingChange,
  isRecording,
  onRecordingStateChange,
  playbackMs,
  onPlaybackMsChange,
  jumpRequestMs,
  onJumpHandled,
}: AudioBarProps) {
  const [elapsedMs, setElapsedMs] = useState(0);
  const [level, setLevel] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [speed, setSpeed] = useState(1);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const chunksRef = useRef<BlobPart[]>([]);
  const streamRef = useRef<MediaStream | null>(null);
  const rafRef = useRef<number | null>(null);
  const recStartPerfRef = useRef<number>(0);
  const recIdRef = useRef<string | null>(null);

  const audioElRef = useRef<HTMLAudioElement | null>(null);
  const objectUrlRef = useRef<string | null>(null);

  useEffect(() => {
    return () => {
      if (rafRef.current) cancelAnimationFrame(rafRef.current);
      if (objectUrlRef.current) URL.revokeObjectURL(objectUrlRef.current);
      streamRef.current?.getTracks().forEach((t) => t.stop());
    };
  }, []);

  useEffect(() => {
    if (jumpRequestMs === null) return;
    if (audioElRef.current) {
      audioElRef.current.currentTime = jumpRequestMs / 1000;
      onPlaybackMsChange(jumpRequestMs);
      if (audioElRef.current.paused) {
        audioElRef.current.play().catch(() => {});
        setPlaying(true);
      }
    }
    onJumpHandled();
  }, [jumpRequestMs, onJumpHandled, onPlaybackMsChange]);

  const startRecording = async () => {
    setErrorMsg(null);
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      streamRef.current = stream;

      const ctx = new AudioContext();
      const source = ctx.createMediaStreamSource(stream);
      const analyser = ctx.createAnalyser();
      analyser.fftSize = 256;
      source.connect(analyser);
      const data = new Uint8Array(analyser.frequencyBinCount);

      const recId = uuid();
      recIdRef.current = recId;
      chunksRef.current = [];
      const mr = new MediaRecorder(stream);
      mediaRecorderRef.current = mr;

      mr.ondataavailable = (e) => {
        if (e.data.size > 0) chunksRef.current.push(e.data);
      };

      mr.onstart = () => {
        const startPerf = performance.now();
        recStartPerfRef.current = startPerf;
        onRecordingStateChange(true, startPerf, recId);

        const tick = () => {
          if (mr.state !== "recording") return;
          analyser.getByteFrequencyData(data);
          const avg = data.reduce((a, b) => a + b, 0) / data.length;
          setLevel(Math.min(100, Math.round((avg / 128) * 100)));
          setElapsedMs(performance.now() - startPerf);
          rafRef.current = requestAnimationFrame(tick);
        };
        rafRef.current = requestAnimationFrame(tick);
      };

      mr.onstop = async () => {
        if (rafRef.current) cancelAnimationFrame(rafRef.current);
        stream.getTracks().forEach((t) => t.stop());
        ctx.close().catch(() => {});
        const duration = Math.round(performance.now() - recStartPerfRef.current);
        const blob = new Blob(chunksRef.current, { type: mr.mimeType || "audio/webm" });
        const blobKey = `audio-${recId}`;
        const rec: AudioRecording = {
          id: recId,
          noteId,
          title: `Recording ${recordings.length + 1}`,
          audioBlobKey: blobKey,
          mimeType: blob.type,
          durationMs: duration,
          createdAt: new Date().toISOString(),
          updatedAt: new Date().toISOString(),
        };
        await saveAudioRecording(rec, blob);
        const next = [...recordings, rec];
        onRecordingsChange(next);
        onActiveRecordingChange(rec.id);
        onRecordingStateChange(false, null, null);
        setElapsedMs(0);
        setLevel(0);
      };

      mr.start(250);
    } catch {
      setErrorMsg("Microphone permission denied or unavailable.");
    }
  };

  const stopRecording = () => {
    if (mediaRecorderRef.current && mediaRecorderRef.current.state === "recording") {
      mediaRecorderRef.current.stop();
    }
  };

  const activeRec = recordings.find((r) => r.id === activeRecordingId) ?? recordings[0] ?? null;

  const ensureAudioLoaded = async () => {
    if (!activeRec) return null;
    if (!audioElRef.current) {
      audioElRef.current = new Audio();
      audioElRef.current.ontimeupdate = () => {
        if (audioElRef.current) {
          onPlaybackMsChange(Math.round(audioElRef.current.currentTime * 1000));
        }
      };
      audioElRef.current.onended = () => {
        setPlaying(false);
        onPlaybackMsChange(null);
      };
    }
    const blob = await getBlob(activeRec.audioBlobKey);
    if (!blob) return null;
    if (objectUrlRef.current) URL.revokeObjectURL(objectUrlRef.current);
    const url = URL.createObjectURL(blob);
    objectUrlRef.current = url;
    audioElRef.current.src = url;
    audioElRef.current.playbackRate = speed;
    return audioElRef.current;
  };

  const togglePlay = async () => {
    if (!activeRec) return;
    if (playing && audioElRef.current) {
      audioElRef.current.pause();
      setPlaying(false);
      return;
    }
    const el = audioElRef.current?.src ? audioElRef.current : await ensureAudioLoaded();
    if (!el) return;
    el.playbackRate = speed;
    await el.play();
    setPlaying(true);
  };

  const skipBy = (deltaSec: number) => {
    if (!audioElRef.current) return;
    audioElRef.current.currentTime = Math.max(0, audioElRef.current.currentTime + deltaSec);
  };

  const cycleSpeed = () => {
    const speeds = [0.7, 1, 1.25, 1.5, 2];
    const next = speeds[(speeds.indexOf(speed) + 1) % speeds.length];
    setSpeed(next);
    if (audioElRef.current) audioElRef.current.playbackRate = next;
  };

  return (
    <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border bg-surface px-3 py-1.5 text-xs">
      <div className="flex items-center gap-2">
        {isRecording ? (
          <>
            <button
              type="button"
              onClick={stopRecording}
              aria-label="Stop recording"
              className="inline-flex items-center gap-1.5 rounded-pill bg-danger px-2.5 py-1 font-medium text-on-danger"
            >
              <Square className="h-3 w-3 fill-current" />
              <span>Stop {formatTime(elapsedMs)}</span>
            </button>
            <div className="h-2 w-20 overflow-hidden rounded-pill bg-border" aria-label="Mic level">
              <div className="h-full bg-danger transition-all" style={{ width: `${level}%` }} />
            </div>
          </>
        ) : (
          <button
            type="button"
            onClick={startRecording}
            aria-label="Record audio"
            className="inline-flex items-center gap-1.5 rounded-pill border border-border bg-bg px-2.5 py-1 font-medium text-text hover:bg-surface-hover"
          >
            <Mic className="h-3.5 w-3.5 text-danger" />
            <span>Record</span>
          </button>
        )}

        {errorMsg && <span className="text-danger">{errorMsg}</span>}
      </div>

      {activeRec && !isRecording && (
        <div className="flex flex-wrap items-center gap-2">
          {recordings.length > 0 && (
            <input
              type="text"
              aria-label="Recording title"
              value={activeRec.title}
              onChange={(e) => {
                const val = e.target.value;
                onRecordingsChange(
                  recordings.map((r) => (r.id === activeRec.id ? { ...r, title: val } : r))
                );
              }}
              onBlur={() => updateAudioRecording(activeRec.id, { title: activeRec.title })}
              className="h-7 w-28 rounded-sm border border-border bg-bg px-1.5 text-xs text-text focus:outline-none focus:border-accent"
            />
          )}
          {recordings.length > 1 && (
            <select
              aria-label="Select recording"
              value={activeRec.id}
              onChange={(e) => {
                setPlaying(false);
                onPlaybackMsChange(null);
                onActiveRecordingChange(e.target.value);
              }}
              className="h-7 rounded-sm border border-border bg-bg px-1.5 text-xs text-text"
            >
              {recordings.map((r) => (
                <option key={r.id} value={r.id}>
                  {r.title}
                </option>
              ))}
            </select>
          )}

          <button
            type="button"
            onClick={() => skipBy(-10)}
            aria-label="Back 10 seconds"
            className="rounded-sm p-1 text-text-muted hover:bg-surface-hover hover:text-text"
          >
            <RotateCcw className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            onClick={togglePlay}
            aria-label={playing ? "Pause audio" : "Play audio"}
            className="flex h-7 w-7 items-center justify-center rounded-full bg-accent text-on-accent"
          >
            {playing ? <Pause className="h-3.5 w-3.5" /> : <Play className="h-3.5 w-3.5" />}
          </button>
          <button
            type="button"
            onClick={() => skipBy(10)}
            aria-label="Forward 10 seconds"
            className="rounded-sm p-1 text-text-muted hover:bg-surface-hover hover:text-text"
          >
            <RotateCw className="h-3.5 w-3.5" />
          </button>

          <input
            type="range"
            min={0}
            max={Math.max(1000, activeRec.durationMs)}
            value={playbackMs ?? 0}
            onChange={(e) => {
              const ms = Number(e.target.value);
              if (audioElRef.current) audioElRef.current.currentTime = ms / 1000;
              onPlaybackMsChange(ms);
            }}
            aria-label="Audio scrubber"
            className="w-24 sm:w-40 accent-accent"
          />
          <span className="font-mono text-text-muted">
            {formatTime(playbackMs ?? 0)} / {formatTime(activeRec.durationMs)}
          </span>
          <button
            type="button"
            onClick={cycleSpeed}
            aria-label="Playback speed"
            className="rounded-sm border border-border bg-bg px-1.5 py-0.5 font-mono text-text"
          >
            {speed}x
          </button>
        </div>
      )}
    </div>
  );
}
