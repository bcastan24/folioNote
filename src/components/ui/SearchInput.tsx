"use client";

import React from "react";
import { Search, X } from "lucide-react";

export interface SearchInputProps {
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
  ariaLabel?: string;
  size?: "sm" | "md";
  className?: string;
}

export function SearchInput({
  value,
  onChange,
  placeholder = "Search notes...",
  ariaLabel = "Search notes",
  size = "md",
  className = "",
}: SearchInputProps) {
  const heightCls = size === "sm" ? "h-9 text-xs" : "h-10 text-sm";

  return (
    <div className={`relative flex items-center ${className}`}>
      <Search
        className="pointer-events-none absolute left-3 h-4 w-4 text-text-muted"
        aria-hidden="true"
      />
      <input
        type="search"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder={placeholder}
        aria-label={ariaLabel}
        className={[
          "w-full rounded-md border border-border-input bg-surface pl-9 pr-8 text-text placeholder:text-text-muted",
          "transition-colors duration-fast focus:bg-bg focus:border-accent focus:outline-none focus:ring-2 focus:ring-accent/20",
          heightCls,
        ].join(" ")}
      />
      {value.length > 0 && (
        <button
          type="button"
          onClick={() => onChange("")}
          aria-label="Clear search"
          className="absolute right-2 rounded-sm p-1 text-text-muted hover:bg-surface-hover hover:text-text"
        >
          <X className="h-3.5 w-3.5" aria-hidden="true" />
        </button>
      )}
    </div>
  );
}
