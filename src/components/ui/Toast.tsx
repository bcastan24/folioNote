"use client";

import React from "react";
import { AlertCircle, CheckCircle2, Info, AlertTriangle, X } from "lucide-react";

export type ToastVariant = "info" | "success" | "warning" | "danger";

export interface ToastProps {
  variant?: ToastVariant;
  message: string;
  onDismiss?: () => void;
  actionLabel?: string;
  onAction?: () => void;
}

const ICON_MAP: Record<ToastVariant, React.ReactNode> = {
  info: <Info className="h-4 w-4 text-accent shrink-0" aria-hidden="true" />,
  success: <CheckCircle2 className="h-4 w-4 text-success shrink-0" aria-hidden="true" />,
  warning: <AlertTriangle className="h-4 w-4 text-warning shrink-0" aria-hidden="true" />,
  danger: <AlertCircle className="h-4 w-4 text-danger shrink-0" aria-hidden="true" />,
};

export function Toast({
  variant = "info",
  message,
  onDismiss,
  actionLabel,
  onAction,
}: ToastProps) {
  return (
    <div
      role={variant === "danger" ? "alert" : "status"}
      aria-live={variant === "danger" ? "assertive" : "polite"}
      className="animate-toast-in flex items-center gap-2.5 rounded-md border border-border bg-surface-elevated px-3.5 py-2.5 text-sm text-text shadow-pop"
    >
      {ICON_MAP[variant]}
      <span className="flex-1">{message}</span>
      {actionLabel && onAction && (
        <button
          type="button"
          onClick={onAction}
          className="text-xs font-semibold text-accent hover:underline shrink-0"
        >
          {actionLabel}
        </button>
      )}
      {onDismiss && (
        <button
          type="button"
          onClick={onDismiss}
          aria-label="Dismiss notification"
          className="rounded-sm p-1 text-text-muted hover:bg-surface-hover hover:text-text"
        >
          <X className="h-3.5 w-3.5" aria-hidden="true" />
        </button>
      )}
    </div>
  );
}
