-- Local-first schema for the Notability clone (FolioNote).
-- Mirrored as IndexedDB object stores (`folionote_local_v1`, upgraded to DB_VERSION = 2)
-- in `src/lib/data/db.ts`, with equivalent SQL DDL for portability and strict constraints.
-- All timestamps are UTC ISO-8601 / timestamptz. No user/auth tables since
-- the app is local-first for personal use.

create table folders (
  id uuid primary key default gen_random_uuid(),
  parent_id uuid references folders(id) on delete cascade,
  name text not null check (length(trim(name)) > 0),
  color_hex text not null default '#4b5563',
  is_locked boolean not null default false,
  lock_salt text,
  lock_hash text,
  sort_order integer not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index idx_folders_parent_sort on folders (parent_id, sort_order);
create unique index idx_folders_sibling_name on folders (coalesce(parent_id, '00000000-0000-0000-0000-000000000000'::uuid), lower(name));

create table templates (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  pattern text not null check (pattern in ('blank', 'ruled', 'grid', 'dot')),
  paper_color_hex text not null default '#ffffff',
  line_spacing integer not null default 28 check (line_spacing > 0),
  orientation text not null default 'portrait' check (orientation in ('portrait', 'landscape')),
  is_custom boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table notes (
  id uuid primary key default gen_random_uuid(),
  folder_id uuid references folders(id) on delete set null,
  title text not null default 'Untitled Note',
  cover_id text not null default 'minimal-slate',
  default_template_id uuid references templates(id) on delete set null,
  is_favorite boolean not null default false,
  last_zoom_scale real not null default 1.0 check (last_zoom_scale >= 0.5 and last_zoom_scale <= 4.0),
  deleted_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index idx_notes_folder_updated on notes (folder_id, updated_at desc) where deleted_at is null;
create index idx_notes_favorite on notes (is_favorite, updated_at desc) where deleted_at is null;
create index idx_notes_deleted_at on notes (deleted_at) where deleted_at is not null;

create table audio_recordings (
  id uuid primary key default gen_random_uuid(),
  note_id uuid not null references notes(id) on delete cascade,
  title text not null default 'Recording',
  audio_blob_key text not null,
  mime_type text not null default 'audio/webm',
  duration_ms integer not null default 0 check (duration_ms >= 0),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index idx_audio_recordings_note on audio_recordings (note_id, created_at);

create table pages (
  id uuid primary key default gen_random_uuid(),
  note_id uuid not null references notes(id) on delete cascade,
  page_index integer not null check (page_index >= 0),
  template_id uuid references templates(id) on delete set null,
  pattern text not null default 'ruled' check (pattern in ('blank', 'ruled', 'grid', 'dot')),
  paper_color_hex text not null default '#ffffff',
  pdf_asset_key text,
  pdf_page_number integer check (pdf_page_number is null or pdf_page_number > 0),
  width integer not null default 816 check (width > 0),
  height integer not null default 1056 check (height > 0),
  margin_mode text not null default 'standard' check (margin_mode in ('standard', 'narrow')),
  rotation integer not null default 0 check (rotation in (0, 90, 180, 270)),
  is_bookmarked boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (note_id, page_index)
);
create index idx_pages_note_index on pages (note_id, page_index);

create table pdf_outlines (
  id uuid primary key default gen_random_uuid(),
  note_id uuid not null references notes(id) on delete cascade,
  pdf_asset_key text not null,
  outline_json jsonb not null default '[]',
  created_at timestamptz not null default now()
);
create index idx_pdf_outlines_note on pdf_outlines (note_id);

create table strokes (
  id uuid primary key default gen_random_uuid(),
  page_id uuid not null references pages(id) on delete cascade,
  tool_type text not null check (tool_type in ('pen', 'calligraphy', 'pencil', 'highlighter')),
  color_hex text not null,
  width real not null check (width > 0),
  style text not null default 'solid' check (style in ('solid', 'dashed', 'dotted')),
  -- Compact binary/float32 array [x, y, pressure, tiltX, ...]
  points_blob bytea not null,
  bbox_min_x real not null,
  bbox_min_y real not null,
  bbox_max_x real not null,
  bbox_max_y real not null,
  audio_recording_id uuid references audio_recordings(id) on delete set null,
  audio_timestamp_ms integer check (audio_timestamp_ms is null or audio_timestamp_ms >= 0),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index idx_strokes_page on strokes (page_id, created_at);
create index idx_strokes_audio on strokes (audio_recording_id, audio_timestamp_ms) where audio_recording_id is not null;

create table text_boxes (
  id uuid primary key default gen_random_uuid(),
  page_id uuid not null references pages(id) on delete cascade,
  x real not null,
  y real not null,
  width real not null check (width > 0),
  height real not null check (height > 0),
  plain_text text not null default '',
  font_size real not null default 16 check (font_size > 0),
  color_hex text not null default '#14171c',
  bold boolean not null default false,
  italic boolean not null default false,
  audio_recording_id uuid references audio_recordings(id) on delete set null,
  audio_timestamp_ms integer check (audio_timestamp_ms is null or audio_timestamp_ms >= 0),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index idx_text_boxes_page on text_boxes (page_id);

create table media_objects (
  id uuid primary key default gen_random_uuid(),
  page_id uuid not null references pages(id) on delete cascade,
  type text not null check (type in ('image', 'scan', 'sticker', 'sticky_note', 'web_clip', 'math_svg')),
  x real not null,
  y real not null,
  width real not null check (width > 0),
  height real not null check (height > 0),
  asset_key text,
  data_url text,
  metadata_json jsonb not null default '{}',
  audio_recording_id uuid references audio_recordings(id) on delete set null,
  audio_timestamp_ms integer check (audio_timestamp_ms is null or audio_timestamp_ms >= 0),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index idx_media_objects_page on media_objects (page_id);

create table tape_masks (
  id uuid primary key default gen_random_uuid(),
  page_id uuid not null references pages(id) on delete cascade,
  x real not null,
  y real not null,
  width real not null check (width > 0),
  height real not null check (height > 0),
  color_hex text not null default '#eab308',
  is_revealed boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index idx_tape_masks_page on tape_masks (page_id);

create table ocr_index (
  id uuid primary key default gen_random_uuid(),
  note_id uuid not null references notes(id) on delete cascade,
  page_id uuid not null references pages(id) on delete cascade,
  extracted_text text not null default '',
  language text not null default 'en',
  indexed_at timestamptz not null default now(),
  unique (page_id)
);
create index idx_ocr_index_note on ocr_index (note_id);

create table app_settings (
  id text primary key default 'default',
  default_pattern text not null default 'ruled' check (default_pattern in ('blank', 'ruled', 'grid', 'dot')),
  default_paper_color_hex text not null default '#ffffff',
  default_margin_mode text not null default 'standard' check (default_margin_mode in ('standard', 'narrow')),
  focus_gesture_enabled boolean not null default true,
  finger_drawing_enabled boolean not null default true,
  pinch_zoom_enabled boolean not null default true,
  one_finger_scroll_with_stylus boolean not null default true,
  auto_deselect_eraser boolean not null default false,
  ruler_units text not null default 'metric' check (ruler_units in ('metric', 'imperial')),
  ocr_language text not null default 'en',
  backup_provider text not null default 'none' check (backup_provider in ('none', 'local_archive')),
  updated_at timestamptz not null default now()
);
