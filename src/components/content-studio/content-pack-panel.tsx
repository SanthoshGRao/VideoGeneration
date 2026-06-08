"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import {
  Check,
  Copy,
  Globe,
  Hash,
  Loader2,
  MessageCircle,
  Plus,
  Save,
  Share2,
  Sparkles,
  Trash2,
  Video,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { useUIStore } from "@/stores/ui-store";
import {
  draftToUpdatePayload,
  packToDraft,
  type ContentPackDraft,
} from "@/lib/content-pack/schema";
import { cn } from "@/lib/utils";

type SectionId =
  | "instagram"
  | "facebook"
  | "whatsapp"
  | "youtube"
  | "seo"
  | "hashtags"
  | "telegram"
  | "google"
  | "cta"
  | "highlights";

const SECTIONS: { id: SectionId; label: string; icon: typeof Hash }[] = [
  { id: "instagram", label: "Instagram", icon: Share2 },
  { id: "facebook", label: "Facebook", icon: Share2 },
  { id: "whatsapp", label: "WhatsApp", icon: MessageCircle },
  { id: "youtube", label: "YouTube", icon: Video },
  { id: "seo", label: "SEO", icon: Globe },
  { id: "hashtags", label: "Hashtags", icon: Hash },
  { id: "telegram", label: "Telegram", icon: MessageCircle },
  { id: "google", label: "Google Business", icon: Globe },
  { id: "cta", label: "CTAs", icon: Sparkles },
  { id: "highlights", label: "Highlights", icon: Sparkles },
];

async function copyText(text: string) {
  await navigator.clipboard.writeText(text);
}

function CopyButton({ text, label = "Copy" }: { text: string; label?: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <Button
      type="button"
      variant="ghost"
      size="sm"
      className="h-8"
      onClick={async () => {
        await copyText(text);
        setCopied(true);
        setTimeout(() => setCopied(false), 2000);
      }}
    >
      {copied ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
      {label}
    </Button>
  );
}

function StringListEditor({
  label,
  items,
  onChange,
  placeholder,
  minItems = 1,
}: {
  label: string;
  items: string[];
  onChange: (items: string[]) => void;
  placeholder?: string;
  minItems?: number;
}) {
  const displayItems = items.length > 0 ? items : [""];

  const update = (index: number, value: string) => {
    const next = [...displayItems];
    next[index] = value;
    onChange(next.filter((_, i) => i < next.length - 1 || next[i] !== "" || minItems > 0));
  };

  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between gap-2">
        <p className="text-sm font-semibold text-slate-900">{label}</p>
        <div className="flex gap-1">
          <CopyButton text={items.filter(Boolean).join("\n\n---\n\n")} label="Copy all" />
          <Button
            type="button"
            variant="secondary"
            size="sm"
            className="h-8"
            onClick={() => onChange([...items, ""])}
          >
            <Plus className="w-3.5 h-3.5" />
            Add
          </Button>
        </div>
      </div>
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
        {displayItems.map((item, i) => (
          <div
            key={i}
            className="relative group rounded-xl border border-slate-100 bg-slate-50/50 p-3 flex flex-col min-h-[140px]"
          >
            <Textarea
              value={item}
              placeholder={placeholder ?? `Variation ${i + 1}`}
              className="min-h-[100px] text-sm flex-1 bg-white border-slate-200 resize-none"
              onChange={(e) => update(i, e.target.value)}
            />
            <div className="flex items-center justify-between mt-2 gap-1">
              <span className="text-[10px] text-slate-400">#{i + 1}</span>
              <div className="flex gap-1">
                <CopyButton text={item} />
                {displayItems.length > minItems && (
                  <button
                    type="button"
                    className="p-1 rounded-md hover:bg-rose-50 text-rose-600"
                    onClick={() => {
                      const next = displayItems.filter((_, idx) => idx !== i);
                      onChange(
                        minItems === 0 && next.length === 0 ? [] : next
                      );
                    }}
                    aria-label="Remove variation"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

function HashtagEditor({
  sets,
  onChange,
}: {
  sets: ContentPackDraft["hashtagSets"];
  onChange: (sets: ContentPackDraft["hashtagSets"]) => void;
}) {
  const rows: { key: keyof ContentPackDraft["hashtagSets"]; label: string; count: number }[] =
    [
      { key: "set10", label: "10 tags", count: 10 },
      { key: "set20", label: "20 tags", count: 20 },
      { key: "set30", label: "30 tags", count: 30 },
    ];

  return (
    <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
      {rows.map(({ key, label, count }) => {
        const tags = sets[key];
        const text = tags.join(" ");
        return (
          <div key={key} className="space-y-2">
            <div className="flex items-center justify-between">
              <p className="text-sm font-semibold text-slate-900">
                {label}{" "}
                <span className="text-slate-400 font-normal">
                  ({tags.length}/{count})
                </span>
              </p>
              <CopyButton text={text} />
            </div>
            <Textarea
              className="min-h-[72px] text-sm font-mono"
              value={text}
              placeholder="#realestate #farmland …"
              onChange={(e) => {
                const parsed = e.target.value
                  .split(/\s+/)
                  .map((t) => t.trim())
                  .filter(Boolean);
                onChange({ ...sets, [key]: parsed });
              }}
            />
          </div>
        );
      })}
    </div>
  );
}

export function ContentPackPanel({
  projectId,
  pack,
  onRegenerate,
  onSaved,
  regenerating,
}: {
  projectId: string;
  pack: Record<string, unknown>;
  onRegenerate: () => Promise<void>;
  onSaved?: () => void;
  regenerating?: boolean;
}) {
  const addToast = useUIStore((s) => s.addToast);
  const [section, setSection] = useState<SectionId>("instagram");
  const [draft, setDraft] = useState<ContentPackDraft>(() => packToDraft(pack));
  const [saving, setSaving] = useState(false);
  const [dirty, setDirty] = useState(false);

  useEffect(() => {
    setDraft(packToDraft(pack));
    setDirty(false);
  }, [pack]);

  const markDirty = useCallback(
    (updater: (d: ContentPackDraft) => ContentPackDraft) => {
      setDraft(updater);
      setDirty(true);
    },
    []
  );

  const save = async () => {
    setSaving(true);
    try {
      const res = await fetch(`/api/projects/${projectId}/content-pack`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(draftToUpdatePayload(draft)),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || "Save failed");
      setDirty(false);
      addToast({ type: "success", title: "Content pack saved" });
      onSaved?.();
    } catch (e) {
      addToast({
        type: "error",
        title: "Save failed",
        description: e instanceof Error ? e.message : undefined,
      });
    } finally {
      setSaving(false);
    }
  };

  const sectionContent = useMemo(() => {
    switch (section) {
      case "instagram":
        return (
          <StringListEditor
            label="Instagram captions"
            items={draft.instagramCaptions}
            onChange={(items) => markDirty((d) => ({ ...d, instagramCaptions: items }))}
            placeholder="Hook + emojis + CTA…"
          />
        );
      case "facebook":
        return (
          <StringListEditor
            label="Facebook posts"
            items={draft.facebookCopies}
            onChange={(items) => markDirty((d) => ({ ...d, facebookCopies: items }))}
            placeholder="Longer story-driven post…"
          />
        );
      case "whatsapp":
        return (
          <StringListEditor
            label="WhatsApp forwards"
            items={draft.whatsappCopies}
            onChange={(items) => markDirty((d) => ({ ...d, whatsappCopies: items }))}
            placeholder="Short punchy forward with *bold*…"
          />
        );
      case "youtube":
        return (
          <StringListEditor
            label="YouTube Shorts descriptions"
            items={draft.youtubeDescriptions}
            onChange={(items) => markDirty((d) => ({ ...d, youtubeDescriptions: items }))}
            placeholder="Description + keywords line…"
          />
        );
      case "seo":
        return (
          <div className="space-y-4">
            <div className="flex justify-between items-center">
              <p className="text-sm font-semibold text-slate-900">SEO metadata</p>
              <CopyButton
                text={`Title: ${draft.seoMetadata.title}\n\nDescription: ${draft.seoMetadata.description}\n\nKeywords: ${draft.seoMetadata.keywords.join(", ")}`}
                label="Copy SEO"
              />
            </div>
            <div>
              <label className="text-xs font-medium text-slate-500">Title</label>
              <Input
                value={draft.seoMetadata.title}
                maxLength={120}
                className="mt-1"
                onChange={(e) =>
                  markDirty((d) => ({
                    ...d,
                    seoMetadata: { ...d.seoMetadata, title: e.target.value },
                  }))
                }
              />
              <p className="text-[10px] text-slate-400 mt-1">
                {draft.seoMetadata.title.length}/60 recommended
              </p>
            </div>
            <div>
              <label className="text-xs font-medium text-slate-500">Meta description</label>
              <Textarea
                value={draft.seoMetadata.description}
                className="mt-1 min-h-[80px] text-sm"
                onChange={(e) =>
                  markDirty((d) => ({
                    ...d,
                    seoMetadata: { ...d.seoMetadata, description: e.target.value },
                  }))
                }
              />
              <p className="text-[10px] text-slate-400 mt-1">
                {draft.seoMetadata.description.length}/160 recommended
              </p>
            </div>
            <div>
              <label className="text-xs font-medium text-slate-500">Keywords</label>
              <Input
                value={draft.seoMetadata.keywords.join(", ")}
                className="mt-1"
                placeholder="farmland, mysore, plantation"
                onChange={(e) =>
                  markDirty((d) => ({
                    ...d,
                    seoMetadata: {
                      ...d.seoMetadata,
                      keywords: e.target.value
                        .split(",")
                        .map((k) => k.trim())
                        .filter(Boolean),
                    },
                  }))
                }
              />
            </div>
          </div>
        );
      case "hashtags":
        return (
          <HashtagEditor
            sets={draft.hashtagSets}
            onChange={(sets) => markDirty((d) => ({ ...d, hashtagSets: sets }))}
          />
        );
      case "telegram":
        return (
          <div className="space-y-2">
            <div className="flex justify-between items-center">
              <p className="text-sm font-semibold text-slate-900">Telegram post</p>
              <CopyButton text={draft.telegramCopy} />
            </div>
            <Textarea
              value={draft.telegramCopy}
              className="min-h-[160px] text-sm"
              onChange={(e) =>
                markDirty((d) => ({ ...d, telegramCopy: e.target.value }))
              }
            />
          </div>
        );
      case "google":
        return (
          <div className="space-y-2">
            <div className="flex justify-between items-center">
              <p className="text-sm font-semibold text-slate-900">Google Business post</p>
              <CopyButton text={draft.googleBusinessPost} />
            </div>
            <Textarea
              value={draft.googleBusinessPost}
              className="min-h-[160px] text-sm"
              onChange={(e) =>
                markDirty((d) => ({ ...d, googleBusinessPost: e.target.value }))
              }
            />
          </div>
        );
      case "cta":
        return (
          <StringListEditor
            label="Call-to-action variations"
            items={draft.ctaVariations}
            onChange={(items) => markDirty((d) => ({ ...d, ctaVariations: items }))}
            placeholder="Call now · WhatsApp for site visit…"
          />
        );
      case "highlights":
        return (
          <StringListEditor
            label="Property highlights"
            items={draft.propertyHighlights}
            onChange={(items) => markDirty((d) => ({ ...d, propertyHighlights: items }))}
            placeholder="One bullet highlight per line"
            minItems={0}
          />
        );
      default:
        return null;
    }
  }, [section, draft, markDirty]);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2 justify-between">
        <p className="text-sm text-slate-500">
          Edit any field, then save. Use copy buttons to paste into each platform.
        </p>
        <div className="flex flex-wrap gap-2">
          <Button
            type="button"
            variant="secondary"
            disabled={regenerating}
            onClick={() => void onRegenerate()}
          >
            {regenerating ? (
              <Loader2 className="w-4 h-4 animate-spin" />
            ) : (
              <Sparkles className="w-4 h-4" />
            )}
            Regenerate pack
          </Button>
          <Button
            type="button"
            disabled={!dirty || saving}
            onClick={() => void save()}
          >
            {saving ? (
              <Loader2 className="w-4 h-4 animate-spin" />
            ) : (
              <Save className="w-4 h-4" />
            )}
            Save changes
          </Button>
        </div>
      </div>

      <div className="flex gap-2 overflow-x-auto pb-1 scrollbar-thin">
        {SECTIONS.map(({ id, label, icon: Icon }) => (
          <button
            key={id}
            type="button"
            onClick={() => setSection(id)}
            className={cn(
              "flex items-center gap-1.5 shrink-0 px-3 py-2 rounded-lg text-xs font-medium border transition-colors",
              section === id
                ? "bg-indigo-50 border-indigo-200 text-indigo-800"
                : "bg-white border-slate-200 text-slate-600 hover:bg-slate-50"
            )}
          >
            <Icon className="w-3.5 h-3.5" />
            {label}
          </button>
        ))}
      </div>

      <Card className="shadow-sm">
        <CardContent className="p-6">{sectionContent}</CardContent>
      </Card>
    </div>
  );
}
