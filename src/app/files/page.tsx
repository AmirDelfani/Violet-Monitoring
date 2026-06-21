"use client";

import { useRef, useState, useCallback, type DragEvent } from "react";
import {
  FolderOpen,
  Folder,
  File as FileIcon,
  Download,
  Upload,
  Trash2,
  ChevronRight,
  Loader2,
  HardDrive,
  RefreshCw,
  X,
  Check,
} from "lucide-react";
import { motion, AnimatePresence } from "motion/react";
import { ResourcePanel } from "@/components/ResourcePanel";
import { ChartSkeleton } from "@/components/ChartSkeleton";
import { useFiles } from "@/lib/hooks";
import { formatBytes } from "@/lib/format";
import { cn } from "@/lib/cn";

function fmtTime(ms: number): string {
  const d = new Date(ms);
  return d.toLocaleString([], { dateStyle: "medium", timeStyle: "short" });
}

function cleanPublicRoot(root: string): string {
  const cleaned = (root || "/").replace(/\\/g, "/").replace(/\/+$/, "");
  if (!cleaned || cleaned === "/") return "/";
  return `/${cleaned.replace(/^\/+/, "")}`;
}

function displayPath(publicRoot: string, relPath: string): string {
  const root = cleanPublicRoot(publicRoot);
  if (!relPath) return root;
  return root === "/" ? `/${relPath}` : `${root}/${relPath}`;
}

function pathFromAddress(address: string, publicRoot: string): string {
  let cleaned = address.trim().replace(/\\/g, "/").replace(/\/+/g, "/");
  const root = cleanPublicRoot(publicRoot);
  if (root !== "/" && (cleaned === root || cleaned.startsWith(`${root}/`))) {
    cleaned = cleaned.slice(root.length);
  } else if (root !== "/") {
    const bareRoot = root.replace(/^\/+/, "");
    if (cleaned === bareRoot || cleaned.startsWith(`${bareRoot}/`)) {
      cleaned = cleaned.slice(bareRoot.length);
    }
  }
  return cleaned
    .replace(/^\/+/, "")
    .split("/")
    .filter((part) => part && part !== ".")
    .join("/");
}

function joinRel(base: string, name: string): string {
  return base ? `${base}/${name}` : name;
}

function downloadUrl(paths: string[]): string {
  const params = new URLSearchParams();
  for (const path of paths) params.append("path", path);
  return `/api/files/download?${params.toString()}`;
}

export default function FilesPage() {
  const [path, setPath] = useState("");
  const { listing, error, isLoading, refresh } = useFiles(path);
  const publicRoot = listing?.publicRoot ?? "/";
  const currentDisplayPath = displayPath(publicRoot, path);
  const [addressDraft, setAddressDraft] = useState<string | null>(null);
  const address = addressDraft ?? currentDisplayPath;
  const [uploading, setUploading] = useState(false);
  const [uploadMsg, setUploadMsg] = useState<string | null>(null);
  const [dragOver, setDragOver] = useState(false);
  const [busyDelete, setBusyDelete] = useState<string | null>(null);
  const [selected, setSelected] = useState<Set<string>>(() => new Set());
  const inputRef = useRef<HTMLInputElement>(null);

  const crumbs = path ? path.split("/").filter(Boolean) : [];
  const selectedPaths = Array.from(selected);

  const openPath = useCallback(
    (nextPath: string) => {
      setPath(nextPath);
      setSelected(new Set());
      setAddressDraft(null);
    },
    [],
  );

  const toggleSelected = useCallback((rel: string) => {
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(rel)) next.delete(rel);
      else next.add(rel);
      return next;
    });
  }, []);

  const uploadFiles = useCallback(
    async (files: FileList | File[]) => {
      const list = Array.from(files);
      if (list.length === 0) return;
      setUploading(true);
      setUploadMsg(null);
      let ok = 0;
      for (const f of list) {
        const form = new FormData();
        form.append("path", path);
        form.append("file", f);
        try {
          const res = await fetch("/api/files/upload", { method: "POST", body: form });
          if (res.ok) ok += 1;
          else {
            const b = await res.json().catch(() => ({}));
            setUploadMsg(`"${f.name}" failed: ${b.error ?? res.status}`);
          }
        } catch {
          setUploadMsg(`"${f.name}" failed to upload`);
        }
      }
      if (ok > 0) setUploadMsg(`Uploaded ${ok} file${ok > 1 ? "s" : ""}.`);
      setUploading(false);
      refresh?.();
      setTimeout(() => setUploadMsg(null), 4000);
    },
    [path, refresh],
  );

  async function del(name: string) {
    const target = joinRel(path, name);
    setBusyDelete(name);
    try {
      await fetch("/api/files/delete", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ path: target }),
      });
      setSelected((prev) => {
        const next = new Set(prev);
        next.delete(target);
        return next;
      });
      refresh?.();
    } finally {
      setBusyDelete(null);
    }
  }

  function onDrop(e: DragEvent) {
    e.preventDefault();
    setDragOver(false);
    if (e.dataTransfer?.files?.length) void uploadFiles(e.dataTransfer.files);
  }

  return (
    <div className="grid grid-cols-1 gap-4">
      <ResourcePanel
        title="Files"
        icon={<FolderOpen size={16} />}
        delay={0.04}
        headerRight={
          <button
            onClick={() => refresh?.()}
            className="flex items-center gap-1.5 rounded-md border border-border px-2.5 py-1 text-xs text-muted transition-colors hover:border-accent/40 hover:text-content"
          >
            <RefreshCw size={12} /> Refresh
          </button>
        }
      >
        <form
          onSubmit={(e) => {
            e.preventDefault();
            openPath(pathFromAddress(address, publicRoot));
          }}
          className="mb-3 flex flex-col gap-2 sm:flex-row"
        >
          <label className="flex min-w-0 flex-1 items-center gap-2 rounded-md border border-border bg-bg-soft/40 px-2.5 py-2 text-sm transition-colors focus-within:border-accent/50">
            <HardDrive size={14} className="shrink-0 text-faint" />
            <input
              value={address}
              onChange={(e) => setAddressDraft(e.target.value)}
              spellCheck={false}
              placeholder="/opt"
              className="min-w-0 flex-1 bg-transparent font-mono text-content outline-none placeholder:text-faint"
            />
          </label>
          <button
            type="submit"
            className="rounded-md border border-border px-3 py-2 text-sm text-muted transition-colors hover:border-accent/40 hover:text-content"
          >
            Open
          </button>
        </form>

        {/* breadcrumb */}
        <div className="mb-3 flex flex-wrap items-center gap-1 text-sm">
          <button
            onClick={() => openPath("")}
            className={cn(
              "flex items-center gap-1 rounded px-1.5 py-0.5 transition-colors hover:bg-surface-2",
              path === "" ? "text-content" : "text-muted",
            )}
          >
            <HardDrive size={13} /> {cleanPublicRoot(publicRoot)}
          </button>
          {crumbs.map((seg, i) => {
            const to = crumbs.slice(0, i + 1).join("/");
            const last = i === crumbs.length - 1;
            return (
              <span key={to} className="flex items-center gap-1">
                <ChevronRight size={13} className="text-faint" />
                <button
                  onClick={() => openPath(to)}
                  className={cn(
                    "rounded px-1.5 py-0.5 transition-colors hover:bg-surface-2",
                    last ? "text-content" : "text-muted",
                  )}
                >
                  {seg}
                </button>
              </span>
            );
          })}
        </div>

        {/* upload dropzone */}
        <div
          onDragOver={(e) => {
            e.preventDefault();
            setDragOver(true);
          }}
          onDragLeave={() => setDragOver(false)}
          onDrop={onDrop}
          className={cn(
            "mb-4 flex flex-col items-center justify-center gap-2 rounded-xl border-2 border-dashed px-4 py-6 text-center transition-colors",
            dragOver ? "border-accent bg-accent/10" : "border-border bg-bg-soft/40",
          )}
        >
          <Upload size={20} className={dragOver ? "text-accent" : "text-faint"} />
          <p className="text-sm text-muted">
            Drag files here, or{" "}
            <button
              onClick={() => inputRef.current?.click()}
              className="font-medium text-accent hover:underline"
            >
              browse
            </button>{" "}
            to upload to <span className="font-mono text-faint">{currentDisplayPath}</span>
          </p>
          <input
            ref={inputRef}
            type="file"
            multiple
            hidden
            onChange={(e) => {
              if (e.target.files) void uploadFiles(e.target.files);
              e.target.value = "";
            }}
          />
          {uploading && (
            <span className="flex items-center gap-1.5 text-xs text-muted">
              <Loader2 size={12} className="animate-spin" /> Uploading…
            </span>
          )}
          {uploadMsg && <span className="text-xs text-faint">{uploadMsg}</span>}
        </div>

        <div className="mb-2 flex flex-wrap items-center justify-between gap-2 text-xs">
          <span className="font-mono text-faint">
            {selectedPaths.length > 0
              ? `${selectedPaths.length} selected`
              : `${listing?.entries.length ?? 0} item${listing?.entries.length === 1 ? "" : "s"}`}
          </span>
          <span className="flex items-center gap-1.5">
            {selectedPaths.length > 0 && (
              <button
                type="button"
                onClick={() => setSelected(new Set())}
                className="flex items-center gap-1 rounded-md px-2 py-1 text-muted transition-colors hover:bg-surface-2 hover:text-content"
              >
                <X size={12} /> Clear
              </button>
            )}
            <a
              href={selectedPaths.length > 0 ? downloadUrl(selectedPaths) : "#"}
              aria-disabled={selectedPaths.length === 0}
              onClick={(e) => {
                if (selectedPaths.length === 0) e.preventDefault();
              }}
              className={cn(
                "flex items-center gap-1.5 rounded-md border px-2.5 py-1 transition-colors",
                selectedPaths.length > 0
                  ? "border-accent/40 text-accent hover:bg-accent/10"
                  : "pointer-events-none border-border text-faint",
              )}
            >
              <Download size={12} /> Download selected
            </a>
          </span>
        </div>

        {/* listing */}
        {error ? (
          <div className="flex h-40 items-center justify-center text-sm text-crit">
            {(error as Error).message === "path_outside_root"
              ? "That path is outside the allowed root."
              : "Could not read this directory."}
          </div>
        ) : isLoading && !listing ? (
          <ChartSkeleton height={200} />
        ) : !listing?.entries.length ? (
          <div className="flex h-40 flex-col items-center justify-center gap-1 text-center text-sm text-faint">
            <Folder size={24} />
            <span>This folder is empty.</span>
          </div>
        ) : (
          <div className="divide-y divide-border/60">
            <AnimatePresence initial={false}>
              {listing.entries.map((e) => {
                const rel = joinRel(path, e.name);
                const checked = selected.has(rel);
                return (
                  <motion.div
                    key={rel}
                    layout
                    initial={{ opacity: 0 }}
                    animate={{ opacity: 1 }}
                    exit={{ opacity: 0, height: 0 }}
                    className="flex items-center gap-3 py-2.5"
                  >
                    <button
                      type="button"
                      role="checkbox"
                      aria-checked={checked}
                      aria-label={`Select ${e.name}`}
                      onClick={() => toggleSelected(rel)}
                      className={cn(
                        "grid size-4 shrink-0 place-items-center rounded-full border transition-colors",
                        checked
                          ? "border-accent bg-accent text-white"
                          : "border-border bg-surface-2 text-transparent hover:border-accent/50",
                      )}
                    >
                      <Check size={11} strokeWidth={3} />
                    </button>
                    {e.type === "dir" ? (
                      <button
                        onClick={() => openPath(rel)}
                        className="flex min-w-0 flex-1 items-center gap-2.5 text-left"
                      >
                        <Folder size={16} className="shrink-0 text-accent" />
                        <span className="truncate text-sm text-content hover:underline">{e.name}</span>
                      </button>
                    ) : (
                      <span className="flex min-w-0 flex-1 items-center gap-2.5">
                        <FileIcon size={16} className="shrink-0 text-faint" />
                        <span className="truncate text-sm text-content">{e.name}</span>
                      </span>
                    )}

                    <span className="hidden shrink-0 text-right font-mono text-xs tabular-nums text-faint sm:block">
                      {e.type === "file" ? formatBytes(e.size, 1) : "—"}
                    </span>
                    <span className="hidden w-40 shrink-0 text-right text-xs text-faint md:block">
                      {fmtTime(e.mtime)}
                    </span>

                    <span className="flex shrink-0 items-center gap-1">
                      <a
                        href={downloadUrl([rel])}
                        download={e.type === "dir" ? `${e.name}.tar.gz` : e.name}
                        title="Download"
                        className="grid size-7 place-items-center rounded-md text-muted transition-colors hover:bg-accent/10 hover:text-accent"
                      >
                        <Download size={14} />
                      </a>
                      <button
                        onClick={() => del(e.name)}
                        disabled={busyDelete === e.name}
                        title="Delete"
                        className="grid size-7 place-items-center rounded-md text-muted transition-colors hover:bg-crit/10 hover:text-crit"
                      >
                        {busyDelete === e.name ? (
                          <Loader2 size={14} className="animate-spin" />
                        ) : (
                          <Trash2 size={14} />
                        )}
                      </button>
                    </span>
                  </motion.div>
                );
              })}
            </AnimatePresence>
          </div>
        )}

        <p className="mt-4 border-t border-border/60 pt-3 text-[11px] text-faint">
          Serving <span className="font-mono">{cleanPublicRoot(publicRoot)}</span>
          {listing?.root ? (
            <>
              {" "}
              from <span className="font-mono">{listing.root}</span>
            </>
          ) : null}
        </p>
      </ResourcePanel>
    </div>
  );
}
