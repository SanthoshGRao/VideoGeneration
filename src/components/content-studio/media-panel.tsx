"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  Upload,
  Trash2,
  ImageIcon,
  Film,
  Search,
  X,
  CheckCircle2,
  AlertCircle,
  Loader2,
  Sparkles,
  Tag,
  Plus,
} from "lucide-react";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { LoadingSpinner } from "@/components/shared/loading-spinner";
import { useUIStore } from "@/stores/ui-store";
import { uploadProjectMedia } from "@/lib/media/upload-client";
import { formatFileSize, MEDIA_ACCEPT } from "@/lib/media/utils";
import { cn } from "@/lib/utils";

type MediaTag = {
  id: string;
  tag: string;
  confidence?: number;
  source?: string;
};

export type MediaItem = {
  id: string;
  type: string;
  originalName: string;
  r2Url: string;
  thumbnailUrl?: string | null;
  mimeType: string;
  fileSizeBytes: number;
  width?: number | null;
  height?: number | null;
  mediaTags?: MediaTag[];
};

function normalizeMediaTags(raw: unknown): MediaTag[] | undefined {
  if (!Array.isArray(raw)) return undefined;
  return raw
    .filter((t): t is Record<string, unknown> => !!t && typeof t === "object")
    .map((t) => ({
      id: String(t.id ?? t.tag),
      tag: String(t.tag ?? ""),
      confidence: typeof t.confidence === "number" ? t.confidence : undefined,
      source: typeof t.source === "string" ? t.source : undefined,
    }))
    .filter((t) => t.tag.length > 0);
}

type FilterType = "all" | "image" | "video";

type QueueItem = {
  id: string;
  file: File;
  status: "pending" | "uploading" | "done" | "error";
  progress: number;
  error?: string;
};

function filterMedia(
  items: MediaItem[],
  query: string,
  filter: FilterType,
  tagFilter: string | null
): MediaItem[] {
  const q = query.trim().toLowerCase();
  return items.filter((item) => {
    if (filter === "image" && item.type !== "IMAGE") return false;
    if (filter === "video" && item.type !== "VIDEO") return false;
    if (tagFilter && !item.mediaTags?.some((t) => t.tag === tagFilter)) {
      return false;
    }
    if (!q) return true;
    if (item.originalName.toLowerCase().includes(q)) return true;
    return item.mediaTags?.some((t) => t.tag.toLowerCase().includes(q));
  });
}

export function MediaPanel({ projectId }: { projectId: string }) {
  const queryClient = useQueryClient();
  const addToast = useUIStore((s) => s.addToast);
  const inputRef = useRef<HTMLInputElement>(null);

  const [isDragging, setIsDragging] = useState(false);
  const [queue, setQueue] = useState<QueueItem[]>([]);
  const [search, setSearch] = useState("");
  const [filter, setFilter] = useState<FilterType>("all");
  const [tagFilter, setTagFilter] = useState<string | null>(null);
  const [analyzing, setAnalyzing] = useState<string | "all" | null>(null);

  const { data, isLoading } = useQuery({
    queryKey: ["project-media", projectId],
    queryFn: () =>
      fetch(`/api/projects/${projectId}/media`).then((r) => {
        if (!r.ok) throw new Error("Failed");
        return r.json() as Promise<{ media: MediaItem[] }>;
      }),
  });

  const media = useMemo(
    () =>
      (data?.media ?? []).map((m) => ({
        ...m,
        mediaTags: normalizeMediaTags(m.mediaTags),
      })),
    [data?.media]
  );
  const uniqueTags = useMemo(() => {
    const tags = new Set<string>();
    for (const m of media) {
      m.mediaTags?.forEach((t) => tags.add(t.tag));
    }
    return Array.from(tags).sort();
  }, [media]);

  const filtered = useMemo(
    () => filterMedia(media, search, filter, tagFilter),
    [media, search, filter, tagFilter]
  );

  const analyzeAll = async () => {
    setAnalyzing("all");
    try {
      const res = await fetch(`/api/projects/${projectId}/media/analyze`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({}),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || "Analysis failed");
      invalidateMedia();
      addToast({
        type: "success",
        title: `Analyzed ${json.analyzed?.length ?? 0} file(s)`,
        description:
          json.errors?.length > 0
            ? `${json.errors.length} failed`
            : undefined,
      });
    } catch (e) {
      addToast({
        type: "error",
        title: "AI analysis failed",
        description: e instanceof Error ? e.message : undefined,
      });
    } finally {
      setAnalyzing(null);
    }
  };

  const analyzeOne = async (mediaId: string) => {
    setAnalyzing(mediaId);
    try {
      const res = await fetch(
        `/api/projects/${projectId}/media/${mediaId}/analyze`,
        { method: "POST" }
      );
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || "Analysis failed");
      invalidateMedia();
      addToast({ type: "success", title: "Tags updated" });
    } catch (e) {
      addToast({
        type: "error",
        title: "Analysis failed",
        description: e instanceof Error ? e.message : undefined,
      });
    } finally {
      setAnalyzing(null);
    }
  };

  const addManualTag = async (mediaId: string, tag: string) => {
    const res = await fetch(`/api/projects/${projectId}/media/${mediaId}/tags`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ tag }),
    });
    if (!res.ok) {
      const json = await res.json();
      throw new Error(json.error || "Could not add tag");
    }
    invalidateMedia();
  };

  const removeTag = async (mediaId: string, tagId: string) => {
    const res = await fetch(
      `/api/projects/${projectId}/media/${mediaId}/tags?tagId=${tagId}`,
      { method: "DELETE" }
    );
    if (!res.ok) throw new Error("Could not remove tag");
    invalidateMedia();
  };

  const batchToastRef = useRef<{ success: number; error: boolean }>({
    success: 0,
    error: false,
  });

  const isUploading = queue.some(
    (q) => q.status === "uploading" || q.status === "pending"
  );

  const invalidateMedia = useCallback(() => {
    queryClient.invalidateQueries({ queryKey: ["project-media", projectId] });
    queryClient.invalidateQueries({ queryKey: ["project", projectId] });
  }, [projectId, queryClient]);

  const enqueueFiles = useCallback((fileList: FileList | File[] | null) => {
    if (!fileList?.length) return;
    const files = Array.from(fileList);
    const newItems: QueueItem[] = files.map((file) => ({
      id: `${file.name}-${file.size}-${file.lastModified}-${Math.random()}`,
      file,
      status: "pending",
      progress: 0,
    }));
    setQueue((prev) => [...prev, ...newItems]);
  }, []);

  useEffect(() => {
    const uploading = queue.some((q) => q.status === "uploading");
    if (uploading) return;

    const next = queue.find((q) => q.status === "pending");
    if (!next) {
      const { success, error } = batchToastRef.current;
      if (success > 0) {
        invalidateMedia();
        addToast({
          type: "success",
          title:
            success === 1 ? "1 file uploaded" : `${success} files uploaded`,
        });
      }
      if (error) {
        addToast({
          type: "error",
          title: "Some uploads failed",
          description: "See the queue for details.",
        });
      }
      if (success > 0 || error) {
        batchToastRef.current = { success: 0, error: false };
        setQueue((prev) => prev.filter((q) => q.status !== "done"));
        setTimeout(() => {
          setQueue((prev) => prev.filter((q) => q.status !== "error"));
        }, 5000);
      }
      return;
    }

    let cancelled = false;

    (async () => {
      setQueue((prev) =>
        prev.map((q) =>
          q.id === next.id ? { ...q, status: "uploading", progress: 0 } : q
        )
      );

      try {
        await uploadProjectMedia(projectId, next.file, (pct) => {
          if (!cancelled) {
            setQueue((prev) =>
              prev.map((q) => (q.id === next.id ? { ...q, progress: pct } : q))
            );
          }
        });
        if (cancelled) return;
        batchToastRef.current.success += 1;
        setQueue((prev) =>
          prev.map((q) =>
            q.id === next.id ? { ...q, status: "done", progress: 100 } : q
          )
        );
      } catch (e) {
        if (cancelled) return;
        batchToastRef.current.error = true;
        const message = e instanceof Error ? e.message : "Upload failed";
        setQueue((prev) =>
          prev.map((q) =>
            q.id === next.id
              ? { ...q, status: "error", error: message, progress: 0 }
              : q
          )
        );
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [queue, projectId, invalidateMedia, addToast]);

  const onDragOver = (e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    setIsDragging(true);
  };

  const onDragLeave = (e: React.DragEvent) => {
    e.preventDefault();
    if (e.currentTarget === e.target) setIsDragging(false);
  };

  const onDrop = (e: React.DragEvent) => {
    e.preventDefault();
    setIsDragging(false);
    enqueueFiles(e.dataTransfer.files);
  };

  const remove = async (mediaId: string) => {
    const res = await fetch(
      `/api/projects/${projectId}/media?mediaId=${mediaId}`,
      { method: "DELETE" }
    );
    if (!res.ok) {
      addToast({ type: "error", title: "Could not delete file" });
      return;
    }
    addToast({ type: "success", title: "File removed" });
    invalidateMedia();
  };

  const clearQueue = () => setQueue([]);

  return (
    <div className="space-y-6">
      <Card
        className={cn(
          "border-dashed border-2 transition-colors",
          isDragging
            ? "border-indigo-500 bg-indigo-100/50"
            : "border-indigo-200 bg-indigo-50/30"
        )}
        onDragOver={onDragOver}
        onDragLeave={onDragLeave}
        onDrop={onDrop}
      >
        <CardContent className="py-12 text-center">
          <input
            ref={inputRef}
            type="file"
            className="hidden"
            multiple
            accept={MEDIA_ACCEPT}
            onChange={(e) => {
              enqueueFiles(e.target.files);
              e.target.value = "";
            }}
          />
          <div className="flex flex-col items-center gap-3">
            <div className="w-14 h-14 rounded-2xl bg-indigo-100 flex items-center justify-center">
              <Upload className="w-7 h-7 text-indigo-600" />
            </div>
            <div>
              <p className="text-sm font-semibold text-slate-900">
                {isDragging ? "Drop files to upload" : "Drag & drop photos or videos"}
              </p>
              <p className="text-xs text-slate-500 mt-1">
                JPG, PNG, WebP, MP4 — multiple files queued automatically
              </p>
            </div>
            <Button
              type="button"
              variant="secondary"
              disabled={isUploading}
              onClick={() => inputRef.current?.click()}
            >
              Choose files
            </Button>
          </div>
        </CardContent>
      </Card>

      {queue.length > 0 && (
        <Card className="shadow-sm">
          <CardContent className="p-4 space-y-3">
            <div className="flex items-center justify-between">
              <p className="text-sm font-semibold text-slate-900">Upload queue</p>
              <Button
                type="button"
                variant="secondary"
                className="h-8 text-xs"
                onClick={clearQueue}
                disabled={isUploading}
              >
                Clear
              </Button>
            </div>
            <ul className="space-y-2 max-h-48 overflow-y-auto">
              {queue.map((item) => (
                <li
                  key={item.id}
                  className="flex items-center gap-3 text-xs border border-slate-100 rounded-lg px-3 py-2 bg-slate-50/80"
                >
                  {item.status === "uploading" && (
                    <Loader2 className="w-4 h-4 shrink-0 animate-spin text-indigo-600" />
                  )}
                  {item.status === "done" && (
                    <CheckCircle2 className="w-4 h-4 shrink-0 text-emerald-600" />
                  )}
                  {item.status === "error" && (
                    <AlertCircle className="w-4 h-4 shrink-0 text-rose-600" />
                  )}
                  {item.status === "pending" && (
                    <div className="w-4 h-4 shrink-0 rounded-full border-2 border-slate-300" />
                  )}
                  <div className="flex-1 min-w-0">
                    <p className="truncate font-medium text-slate-800">
                      {item.file.name}
                    </p>
                    <p className="text-slate-500">
                      {formatFileSize(item.file.size)}
                      {item.status === "uploading" && ` · ${item.progress}%`}
                      {item.error && ` · ${item.error}`}
                    </p>
                    {item.status === "uploading" && (
                      <div className="mt-1.5 h-1 rounded-full bg-slate-200 overflow-hidden">
                        <div
                          className="h-full bg-indigo-500 transition-all duration-150"
                          style={{ width: `${item.progress}%` }}
                        />
                      </div>
                    )}
                  </div>
                </li>
              ))}
            </ul>
          </CardContent>
        </Card>
      )}

      {media.length > 0 && (
        <div className="flex flex-wrap items-center gap-2">
          <Button
            type="button"
            size="sm"
            disabled={!!analyzing || isUploading}
            onClick={() => void analyzeAll()}
          >
            {analyzing === "all" ? (
              <Loader2 className="w-4 h-4 animate-spin" />
            ) : (
              <Sparkles className="w-4 h-4" />
            )}
            Analyze all with AI
          </Button>
          <p className="text-xs text-slate-500">
            Photos use vision; videos get filename-based tags until frame analysis ships.
          </p>
        </div>
      )}

      {uniqueTags.length > 0 && (
        <div className="flex flex-wrap gap-1.5 items-center">
          <Tag className="w-3.5 h-3.5 text-slate-400" />
          <button
            type="button"
            onClick={() => setTagFilter(null)}
            className={cn(
              "text-[10px] px-2 py-1 rounded-full border",
              !tagFilter
                ? "bg-indigo-100 border-indigo-200 text-indigo-800"
                : "bg-white border-slate-200 text-slate-600"
            )}
          >
            All tags
          </button>
          {uniqueTags.map((tag) => (
            <button
              key={tag}
              type="button"
              onClick={() => setTagFilter(tagFilter === tag ? null : tag)}
              className={cn(
                "text-[10px] px-2 py-1 rounded-full border",
                tagFilter === tag
                  ? "bg-indigo-100 border-indigo-200 text-indigo-800"
                  : "bg-white border-slate-200 text-slate-600 hover:bg-slate-50"
              )}
            >
              {tag.replace(/_/g, " ")}
            </button>
          ))}
        </div>
      )}

      {media.length > 0 && (
        <div className="flex flex-col sm:flex-row gap-3 sm:items-center">
          <div className="relative flex-1">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" />
            <Input
              placeholder="Search by filename or tag…"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="pl-9 pr-9"
            />
            {search && (
              <button
                type="button"
                onClick={() => setSearch("")}
                className="absolute right-2 top-1/2 -translate-y-1/2 p-1 rounded hover:bg-slate-100"
                aria-label="Clear search"
              >
                <X className="w-4 h-4 text-slate-400" />
              </button>
            )}
          </div>
          <div className="flex gap-2 shrink-0">
            {(
              [
                ["all", "All"],
                ["image", "Photos"],
                ["video", "Videos"],
              ] as const
            ).map(([value, label]) => (
              <Button
                key={value}
                type="button"
                size="sm"
                variant={filter === value ? "default" : "secondary"}
                className="h-9"
                onClick={() => setFilter(value)}
              >
                {label}
                {value !== "all" && (
                  <span className="ml-1 opacity-70">
                    (
                    {
                      media.filter((m) =>
                        value === "image"
                          ? m.type === "IMAGE"
                          : m.type === "VIDEO"
                      ).length
                    }
                    )
                  </span>
                )}
              </Button>
            ))}
          </div>
        </div>
      )}

      {isLoading ? (
        <div className="flex justify-center py-8">
          <LoadingSpinner />
        </div>
      ) : media.length === 0 ? (
        <p className="text-center text-sm text-slate-500 py-4">
          No media yet. Upload property photos or video clips above.
        </p>
      ) : filtered.length === 0 ? (
        <p className="text-center text-sm text-slate-500 py-4">
          No files match your search or filter.
        </p>
      ) : (
        <>
          <p className="text-xs text-slate-500">
            Showing {filtered.length} of {media.length} file
            {media.length === 1 ? "" : "s"}
          </p>
          <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-4">
            {filtered.map((item) => (
              <MediaCard
                key={item.id}
                item={item}
                analyzing={analyzing === item.id}
                onRemove={remove}
                onAnalyze={() => void analyzeOne(item.id)}
                onAddTag={(tag) => void addManualTag(item.id, tag)}
                onRemoveTag={(tagId) => void removeTag(item.id, tagId)}
              />
            ))}
          </div>
        </>
      )}
    </div>
  );
}

function MediaCard({
  item,
  analyzing,
  onRemove,
  onAnalyze,
  onAddTag,
  onRemoveTag,
}: {
  item: MediaItem;
  analyzing?: boolean;
  onRemove: (id: string) => void;
  onAnalyze: () => void;
  onAddTag: (tag: string) => void;
  onRemoveTag: (tagId: string) => void;
}) {
  const [newTag, setNewTag] = useState("");
  const previewSrc =
    item.thumbnailUrl ??
    (item.type === "IMAGE" ? item.r2Url : undefined);

  return (
    <Card className="overflow-hidden group shadow-sm">
      <div className="aspect-video bg-slate-100 relative">
        {item.type === "VIDEO" ? (
          <video
            src={item.r2Url}
            className="w-full h-full object-cover"
            muted
            playsInline
            preload="metadata"
          />
        ) : previewSrc ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={previewSrc}
            alt={item.originalName}
            className="w-full h-full object-cover"
            loading="lazy"
          />
        ) : (
          <div className="w-full h-full flex items-center justify-center">
            <ImageIcon className="w-8 h-8 text-slate-300" />
          </div>
        )}
        <div className="absolute top-2 right-2 flex gap-1 opacity-0 group-hover:opacity-100 transition-opacity">
          <button
            type="button"
            onClick={onAnalyze}
            disabled={analyzing}
            className="p-1.5 rounded-lg bg-white/90 shadow hover:bg-indigo-50"
            aria-label="Analyze with AI"
          >
            {analyzing ? (
              <Loader2 className="w-4 h-4 animate-spin text-indigo-600" />
            ) : (
              <Sparkles className="w-4 h-4 text-indigo-600" />
            )}
          </button>
          <button
            type="button"
            onClick={() => onRemove(item.id)}
            className="p-1.5 rounded-lg bg-white/90 shadow hover:bg-rose-50"
            aria-label="Remove file"
          >
            <Trash2 className="w-4 h-4 text-rose-600" />
          </button>
        </div>
        <div className="absolute bottom-2 left-2 flex items-center gap-1">
          {item.type === "VIDEO" ? (
            <Film className="w-4 h-4 text-white drop-shadow" />
          ) : (
            <ImageIcon className="w-4 h-4 text-white drop-shadow" />
          )}
        </div>
        {item.type === "VIDEO" && (
          <Badge
            variant="secondary"
            className="absolute top-2 left-2 normal-case tracking-normal text-[10px] py-0 px-1.5 bg-black/50 text-white border-0"
          >
            Video
          </Badge>
        )}
      </div>
      <CardContent className="p-2 space-y-1">
        <p className="text-[10px] text-slate-600 truncate font-medium">
          {item.originalName}
        </p>
        <p className="text-[10px] text-slate-400">
          {formatFileSize(item.fileSizeBytes)}
          {item.width && item.height
            ? ` · ${item.width}×${item.height}`
            : ""}
        </p>
        {item.mediaTags && item.mediaTags.length > 0 && (
          <div className="flex flex-wrap gap-1">
            {item.mediaTags.map((t) => (
              <span
                key={t.id}
                className={cn(
                  "text-[9px] pl-1.5 pr-1 py-0.5 rounded inline-flex items-center gap-0.5",
                  t.source === "manual"
                    ? "bg-emerald-50 text-emerald-800"
                    : "bg-indigo-50 text-indigo-800"
                )}
                title={
                  t.confidence != null
                    ? `${Math.round(t.confidence * 100)}% · ${t.source ?? "ai"}`
                    : t.source
                }
              >
                {t.tag.replace(/_/g, " ")}
                <button
                  type="button"
                  className="hover:text-rose-600 p-0.5"
                  onClick={() => onRemoveTag(t.id)}
                  aria-label={`Remove tag ${t.tag}`}
                >
                  <X className="w-2.5 h-2.5" />
                </button>
              </span>
            ))}
          </div>
        )}
        <form
          className="flex gap-1 mt-1"
          onSubmit={(e) => {
            e.preventDefault();
            if (!newTag.trim()) return;
            onAddTag(newTag.trim());
            setNewTag("");
          }}
        >
          <Input
            value={newTag}
            onChange={(e) => setNewTag(e.target.value)}
            placeholder="Add tag"
            className="h-7 text-[10px] px-2"
          />
          <Button type="submit" size="sm" className="h-7 px-2" variant="secondary">
            <Plus className="w-3 h-3" />
          </Button>
        </form>
      </CardContent>
    </Card>
  );
}
