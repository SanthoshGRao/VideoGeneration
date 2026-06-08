"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  Captions,
  Download,
  Loader2,
  Play,
  Pause,
  Palette,
  Type,
  ChevronDown,
  Globe,
  Save,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { useUIStore } from "@/stores/ui-store";
import { cuesToAss, cuesToSrt } from "@/lib/subtitles/cues";
import {
  SUBTITLE_STYLE_PRESETS,
  RECOMMENDED_FONTS,
} from "@/lib/subtitles/presets";
import type { SubtitleCue, SubtitleStyle } from "@/lib/subtitles/types";
import { cn } from "@/lib/utils";
import { FontPicker } from "@/components/ui/font-picker";

type AudioLike = {
  id: string;
  r2Url: string;
  durationMs: number;
};

type TrackLike = {
  id: string;
  cues: SubtitleCue[];
  stylePreset: string;
  customStyle: SubtitleStyle | null;
  isBurntIn: boolean;
  audioAssetId: string | null;
  language: string;
};

function formatClock(ms: number): string {
  const s = Math.floor(ms / 1000);
  const m = Math.floor(s / 60);
  const sec = s % 60;
  return `${m}:${sec.toString().padStart(2, "0")}`;
}

const FONT_COLOR_PRESETS = [
  "#ffffff",
  "#fbbf24",
  "#f87171",
  "#60a5fa",
  "#34d399",
  "#c084fc",
  "#fb923c",
  "#f472b6",
  "#e2e8f0",
  "#000000",
];

const POSITION_OPTIONS = [
  { value: "top" as const, label: "Top" },
  { value: "center" as const, label: "Center" },
  { value: "bottom" as const, label: "Bottom" },
];

export function SubtitleStudioPanel({
  projectId,
  audio,
}: {
  projectId: string;
  audio: AudioLike | null | undefined;
  onNext?: () => void;
}) {
  const addToast = useUIStore((s) => s.addToast);
  const audioRef = useRef<HTMLAudioElement>(null);

  const [track, setTrack] = useState<TrackLike | null>(null);
  const [availableTracks, setAvailableTracks] = useState<{ id: string, language: string, stylePreset: string }[]>([]);
  const [cues, setCues] = useState<SubtitleCue[]>([]);
  const [stylePreset, setStylePreset] = useState("instagram_reels");
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState<string | null>(null);
  const [currentMs, setCurrentMs] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [selectedCueId, setSelectedCueId] = useState<string | null>(null);

  // Font customization state
  const [customFont, setCustomFont] = useState("Inter, system-ui, sans-serif");
  const [customFontSize, setCustomFontSize] = useState(28);
  const [customFontWeight, setCustomFontWeight] = useState(700);
  const [customColor, setCustomColor] = useState("#ffffff");
  const [customBgOpacity, setCustomBgOpacity] = useState(55);
  const [customPosition, setCustomPosition] = useState<"top" | "center" | "bottom">("bottom");
  const [customHexInput, setCustomHexInput] = useState("#ffffff");
  const [showFontPicker, setShowFontPicker] = useState(false);

  const loadTrack = useCallback(async (trackIdToLoad?: string) => {
    let url = `/api/projects/${projectId}/subtitles`;
    const params = new URLSearchParams();
    if (trackIdToLoad) params.set("trackId", trackIdToLoad);
    if (audio?.id) params.set("audioAssetId", audio.id);
    if (params.toString()) url += `?${params.toString()}`;

    const res = await fetch(url);
    const json = await res.json();
    if (!res.ok) throw new Error(json.error || "Failed to load subtitles");
    const t = json.track as TrackLike | null;
    setTrack(t);
    setCues(t?.cues ?? []);
    setStylePreset(t?.stylePreset ?? "instagram_reels");
    if (json.tracks) setAvailableTracks(json.tracks);
  }, [projectId, audio]);

  useEffect(() => {
    (async () => {
      setLoading(true);
      try {
        await loadTrack();
      } catch {
        /* no track yet */
      } finally {
        setLoading(false);
      }
    })();
  }, [loadTrack]);

  // Auto-generate subtitles when audio is ready and no cues exist
  const [autoGenFailed, setAutoGenFailed] = useState(false);

  useEffect(() => {
    if (!audio || cues.length > 0 || busy || autoGenFailed) return;
    if (track !== null) return;

    let cancelled = false;

    const autoGenerate = async () => {
      setBusy("generate");
      try {
        const res = await fetch(
          `/api/projects/${projectId}/subtitles/generate`,
          {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ audioAssetId: audio.id }),
          }
        );
        const json = await res.json();
        if (!res.ok) {
          addToast({ title: "Failed to sync subtitles", type: "error" });
          setAutoGenFailed(true);
          return;
        }
        if (cancelled) return;
        setTrack(json.track);
        setCues(json.track.cues);
        if (json.tracks) setAvailableTracks(json.tracks);
      } catch {
        setAutoGenFailed(true);
        addToast({ title: "Error syncing subtitles", type: "error" });
      } finally {
        if (!cancelled) setBusy(null);
      }
    };

    void autoGenerate();
    return () => {
      cancelled = true;
    };
  }, [audio, cues.length, busy, track, projectId, autoGenFailed, addToast]);

  useEffect(() => {
    const el = audioRef.current;
    if (!el) return;
    const onTime = () => setCurrentMs(Math.round(el.currentTime * 1000));
    const onPlay = () => setPlaying(true);
    const onPause = () => setPlaying(false);
    el.addEventListener("timeupdate", onTime);
    el.addEventListener("play", onPlay);
    el.addEventListener("pause", onPause);
    return () => {
      el.removeEventListener("timeupdate", onTime);
      el.removeEventListener("play", onPlay);
      el.removeEventListener("pause", onPause);
    };
  }, [audio?.r2Url]);

  // Sync custom state from preset when preset changes
  useEffect(() => {
    const style = SUBTITLE_STYLE_PRESETS[stylePreset];
    if (style) {
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setCustomFont(style.fontFamily);
      setCustomFontSize(style.fontSize);
      setCustomFontWeight(style.fontWeight);
      setCustomColor(style.color);
      setCustomHexInput(style.color);
      setCustomPosition(style.position);
      const match = style.backgroundColor.match(/[\d.]+(?=\)$)/);
      setCustomBgOpacity(match ? Math.round(parseFloat(match[0]) * 100) : 55);
    }
  }, [stylePreset]);

  // Build preview style from custom values
  const previewStyle = useMemo<SubtitleStyle>(
    () => ({
      fontFamily: customFont,
      fontSize: customFontSize,
      fontWeight: customFontWeight,
      color: customColor,
      backgroundColor: `rgba(0,0,0,${customBgOpacity / 100})`,
      position: customPosition,
      animation: SUBTITLE_STYLE_PRESETS[stylePreset]?.animation ?? "word_pop",
      highlightColor: SUBTITLE_STYLE_PRESETS[stylePreset]?.highlightColor ?? "#fbbf24",
      stroke: true,
      strokeColor: "#000000",
      strokeWidth: 2,
      shadow: true,
    }),
    [customFont, customFontSize, customFontWeight, customColor, customBgOpacity, customPosition, stylePreset]
  );

  const activeCue =
    cues.find((c) => currentMs >= c.startMs && currentMs < c.endMs) ??
    cues.find((c) => c.id === selectedCueId);

  const activeWordIndex =
    activeCue?.words.findIndex(
      (w) => currentMs >= w.startMs && currentMs < w.endMs
    ) ?? -1;

  const downloadSrt = () => {
    const blob = new Blob([cuesToSrt(cues)], { type: "text/plain;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `subtitles-${projectId.slice(0, 8)}.srt`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const downloadAss = () => {
    const blob = new Blob([cuesToAss(cues)], { type: "text/plain;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `subtitles-${projectId.slice(0, 8)}.ass`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const updateCue = (cueId: string, patch: Partial<SubtitleCue>) => {
    setCues((current) => current.map((cue) => cue.id === cueId ? { ...cue, ...patch } : cue));
  };

  const handleSaveCues = async () => {
    if (!track) return;
    setBusy("save_cues");
    try {
      const res = await fetch(`/api/projects/${projectId}/subtitles`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ trackId: track.id, cues }),
      });
      if (!res.ok) throw new Error("Cue save failed");
      addToast({ title: "Subtitle timings saved", type: "success" });
    } catch {
      addToast({ title: "Failed to save subtitles", type: "error" });
    } finally {
      setBusy(null);
    }
  };

  const handleTranslate = async () => {
    if (!track) return;
    setBusy("translate");
    try {
      const res = await fetch(`/api/projects/${projectId}/subtitles/translate`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ trackId: track.id }),
      });
      if (!res.ok) throw new Error("Translation failed");
      const json = await res.json();
      await loadTrack(json.track.id);
      addToast({ title: "Translated successfully", type: "success" });
    } catch {
      addToast({ title: "Translation failed", type: "error" });
    } finally {
      setBusy(null);
    }
  };

  const handleSaveStyle = async () => {
    if (!track) return;
    setBusy("save_style");
    try {
      await fetch(`/api/projects/${projectId}/subtitles`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          trackId: track.id,
          stylePreset,
          customStyle: previewStyle,
        }),
      });
      addToast({ title: "Design style saved", type: "success" });
    } catch {
      addToast({ title: "Failed to save design", type: "error" });
    } finally {
      setBusy(null);
    }
  };

  const seekToMs = (ms: number) => {
    if (audioRef.current) {
      audioRef.current.currentTime = ms / 1000;
      void audioRef.current.play();
    }
  };

  const togglePlay = () => {
    if (!audioRef.current) return;
    if (playing) {
      audioRef.current.pause();
    } else {
      void audioRef.current.play();
    }
  };

  if (loading) {
    return (
      <div className="flex justify-center py-16">
        <Loader2 className="w-8 h-8 animate-spin text-indigo-600" />
      </div>
    );
  }

  return (
    <div className="space-y-6 max-w-5xl mx-auto">
      {/* Toolbar */}
      <div className="flex flex-wrap items-center gap-2">
        <Button
          type="button"
          disabled={cues.length === 0}
          onClick={downloadAss}
        >
          <Download className="w-4 h-4" />
          Export ASS
        </Button>
        <Button
          type="button"
          variant="secondary"
          disabled={cues.length === 0}
          onClick={downloadSrt}
        >
          <Download className="w-4 h-4" />
          Export SRT
        </Button>
        <Button
          type="button"
          variant="outline"
          disabled={!track || cues.length === 0 || busy === "save_cues"}
          onClick={handleSaveCues}
        >
          {busy === "save_cues" ? <Loader2 className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4" />}
          Save Cues
        </Button>
        {cues.length > 0 && (
          <Badge variant="secondary" className="normal-case tracking-normal">
            {cues.length} cues synced
          </Badge>
        )}
        {busy === "generate" && (
          <Badge variant="default" className="normal-case tracking-normal">
            <Loader2 className="w-3 h-3 animate-spin mr-1" />
            Syncing subtitles…
          </Badge>
        )}

        {availableTracks.length > 1 && (
          <div className="flex items-center gap-2 ml-4">
            <span className="text-xs text-slate-500 font-medium">Language:</span>
            <div className="flex bg-slate-100 p-0.5 rounded-lg border border-slate-200">
              {availableTracks.map(t => (
                <button
                  key={t.id}
                  onClick={() => loadTrack(t.id)}
                  className={cn(
                    "px-3 py-1.5 text-xs font-medium rounded-md transition-colors capitalize",
                    track?.id === t.id ? "bg-white shadow-sm text-indigo-600" : "text-slate-600 hover:text-slate-900"
                  )}
                >
                  {t.language.replace("_", " ")}
                </button>
              ))}
            </div>
          </div>
        )}

        {track && track.language !== "english" && (
          <Button
            type="button"
            variant="outline"
            className="ml-auto bg-amber-50 text-amber-700 border-amber-200 hover:bg-amber-100"
            disabled={cues.length === 0 || busy === "translate"}
            onClick={handleTranslate}
          >
            {busy === "translate" ? (
              <Loader2 className="w-4 h-4 mr-2 animate-spin" />
            ) : (
              <Globe className="w-4 h-4 mr-2" />
            )}
            {availableTracks.some(t => t.language === "english") ? "Regenerate English (AI)" : "Translate to English (AI)"}
          </Button>
        )}

        {/* {onNext && (
          <Button
            type="button"
            onClick={onNext}
            className={cn(!track || availableTracks.some(t => t.language === "english") ? "ml-auto" : "ml-2")}
          >
            Next: Open Editor
          </Button>
        )} */}
      </div>

      <div className="grid lg:grid-cols-[300px_1fr] gap-6">
        {/* Left: Preview panel */}
        <Card className="shadow-sm overflow-hidden">
          <CardContent className="p-0">
            <div
              className="relative aspect-[9/16] max-h-[480px] mx-auto bg-gradient-to-b from-slate-800 to-slate-900"
              style={{ maxWidth: 300 }}
            >
              {activeCue && (
                <div
                  className={cn(
                    "absolute left-3 right-3 px-3 py-2 rounded-lg text-center leading-snug transition-all duration-200",
                    previewStyle.position === "top" && "top-8",
                    previewStyle.position === "center" &&
                    "top-1/2 -translate-y-1/2",
                    previewStyle.position === "bottom" && "bottom-12"
                  )}
                  style={{
                    fontFamily: previewStyle.fontFamily,
                    fontSize: previewStyle.fontSize * 0.55,
                    fontWeight: previewStyle.fontWeight,
                    color: previewStyle.color,
                    backgroundColor: previewStyle.backgroundColor,
                    textShadow: previewStyle.shadow
                      ? "0 2px 8px rgba(0,0,0,0.6)"
                      : undefined,
                    WebkitTextStroke: previewStyle.stroke
                      ? `${previewStyle.strokeWidth * 0.55}px ${previewStyle.strokeColor}`
                      : undefined,
                    paintOrder: "stroke fill",
                  }}
                >
                  {previewStyle.animation === "karaoke" && activeCue.words.length > 0 ? (
                    activeCue.words.map((w, i) => (
                      <span
                        key={`${w.word}-${i}`}
                        className={cn(
                          "transition-colors duration-150",
                          i === activeWordIndex && "text-amber-300"
                        )}
                      >
                        {w.word}{" "}
                      </span>
                    ))
                  ) : (
                    activeCue.text
                  )}
                </div>
              )}
              {!activeCue && cues.length > 0 && (
                <p className="absolute bottom-12 left-0 right-0 text-center text-xs text-slate-500">
                  Play audio to preview cues
                </p>
              )}
              {cues.length === 0 && !busy && (
                <div className="absolute inset-0 flex items-center justify-center">
                  <p className="text-xs text-slate-500 text-center px-4">
                    {audio ? "Generating subtitles from voiceover…" : "Generate a voiceover first to see subtitles"}
                  </p>
                </div>
              )}

              {/* Play button overlay */}
              {audio && cues.length > 0 && (
                <button
                  type="button"
                  onClick={togglePlay}
                  className="absolute top-3 right-3 w-8 h-8 rounded-full bg-white/20 backdrop-blur flex items-center justify-center hover:bg-white/30 transition-colors"
                >
                  {playing ? (
                    <Pause className="w-3.5 h-3.5 text-white" />
                  ) : (
                    <Play className="w-3.5 h-3.5 text-white ml-0.5" />
                  )}
                </button>
              )}
            </div>
            {audio && (
              <div className="p-4 border-t border-slate-100 space-y-2">
                <audio
                  ref={audioRef}
                  src={audio.r2Url}
                  className="w-full"
                  controls
                  preload="metadata"
                />
                <p className="text-xs text-slate-500 tabular-nums">
                  {formatClock(currentMs)} / {formatClock(audio.durationMs)}
                </p>
              </div>
            )}
          </CardContent>
        </Card>

        {/* Right: Font customization + cue list */}
        <div className="space-y-4">
          {/* Style Presets */}
          <Card className="shadow-sm">
            <CardContent className="p-4 space-y-4">
              <h3 className="text-sm font-semibold text-slate-900 flex items-center gap-2">
                <Palette className="w-4 h-4 text-indigo-500" />
                Style Presets
              </h3>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                {Object.entries(SUBTITLE_STYLE_PRESETS).map(([key, style]) => (
                  <button
                    key={key}
                    type="button"
                    onClick={() => setStylePreset(key)}
                    className={cn(
                      "relative rounded-lg border p-3 text-left transition-all text-xs",
                      stylePreset === key
                        ? "border-indigo-300 bg-indigo-50 ring-1 ring-indigo-200"
                        : "border-slate-200 hover:border-slate-300 bg-white"
                    )}
                  >
                    <div
                      className="h-8 rounded flex items-center justify-center mb-1.5"
                      style={{
                        background: "linear-gradient(135deg, #1e293b 0%, #334155 100%)",
                      }}
                    >
                      <span
                        style={{
                          fontFamily: style.fontFamily,
                          fontSize: 10,
                          fontWeight: style.fontWeight,
                          color: style.color,
                          textShadow: style.shadow ? "0 1px 3px rgba(0,0,0,0.5)" : undefined,
                        }}
                      >
                        Sample
                      </span>
                    </div>
                    <span className="text-slate-700 font-medium capitalize">
                      {key.replace(/_/g, " ")}
                    </span>
                  </button>
                ))}
              </div>
            </CardContent>
          </Card>

          {/* Font Customization */}
          <Card className="shadow-sm">
            <CardContent className="p-4 space-y-4">
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-semibold text-slate-900 flex items-center gap-2">
                  <Type className="w-4 h-4 text-indigo-500" />
                  Font Customization
                </h3>
                <Button
                  size="sm"
                  onClick={handleSaveStyle}
                  disabled={busy === "save_style"}
                  className="h-8 text-xs"
                >
                  {busy === "save_style" ? <Loader2 className="w-3.5 h-3.5 animate-spin mr-1.5" /> : <Save className="w-3.5 h-3.5 mr-1.5" />}
                  Save Design
                </Button>
              </div>

              {/* Font Family Picker */}
              <div className="space-y-2">
                <label className="text-xs font-medium text-slate-600">Font Family</label>
                <div className="relative">
                  <FontPicker
                    defaultValue={customFont.split(",")[0]}
                    onValueChange={(val) => setCustomFont(`${val}, sans-serif`)}
                  />
                </div>
              </div>

              {/* Font Size */}
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <label className="text-xs font-medium text-slate-600">Font Size</label>
                  <span className="text-xs tabular-nums text-slate-500">{customFontSize}px</span>
                </div>
                <input
                  type="range"
                  min={16}
                  max={48}
                  value={customFontSize}
                  onChange={(e) => setCustomFontSize(Number(e.target.value))}
                  className="w-full h-1.5 bg-slate-200 rounded-full appearance-none cursor-pointer accent-indigo-500"
                />
              </div>

              {/* Font Weight */}
              <div className="space-y-2">
                <label className="text-xs font-medium text-slate-600">Font Weight</label>
                <div className="flex gap-1.5">
                  {[
                    { value: 400, label: "Regular" },
                    { value: 600, label: "Semi Bold" },
                    { value: 700, label: "Bold" },
                    { value: 800, label: "Extra Bold" },
                  ].map((w) => (
                    <button
                      key={w.value}
                      type="button"
                      onClick={() => setCustomFontWeight(w.value)}
                      className={cn(
                        "flex-1 px-2 py-1.5 rounded-md text-xs font-medium border transition-all",
                        customFontWeight === w.value
                          ? "border-indigo-300 bg-indigo-50 text-indigo-700"
                          : "border-slate-200 text-slate-600 hover:bg-slate-50"
                      )}
                    >
                      {w.label}
                    </button>
                  ))}
                </div>
              </div>

              {/* Font Color */}
              <div className="space-y-2">
                <label className="text-xs font-medium text-slate-600">Font Color</label>
                <div className="flex items-center gap-2 flex-wrap">
                  {FONT_COLOR_PRESETS.map((color) => (
                    <button
                      key={color}
                      type="button"
                      onClick={() => { setCustomColor(color); setCustomHexInput(color); }}
                      className={cn(
                        "w-7 h-7 rounded-full border-2 transition-transform hover:scale-110",
                        customColor === color ? "border-indigo-500 scale-110" : "border-slate-200"
                      )}
                      style={{
                        backgroundColor: color,
                        boxShadow: color === "#ffffff" ? "inset 0 0 0 1px rgba(0,0,0,0.1)" : undefined,
                      }}
                    />
                  ))}
                  <div className="flex items-center gap-1 ml-1">
                    <input
                      type="text"
                      value={customHexInput}
                      onChange={(e) => {
                        setCustomHexInput(e.target.value);
                        if (/^#[0-9a-fA-F]{6}$/.test(e.target.value)) {
                          setCustomColor(e.target.value);
                        }
                      }}
                      className="w-20 h-7 px-2 text-xs rounded border border-slate-200 font-mono"
                      placeholder="#ffffff"
                    />
                  </div>
                </div>
              </div>

              {/* Background Opacity */}
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <label className="text-xs font-medium text-slate-600">Background Opacity</label>
                  <span className="text-xs tabular-nums text-slate-500">{customBgOpacity}%</span>
                </div>
                <input
                  type="range"
                  min={0}
                  max={100}
                  value={customBgOpacity}
                  onChange={(e) => setCustomBgOpacity(Number(e.target.value))}
                  className="w-full h-1.5 bg-slate-200 rounded-full appearance-none cursor-pointer accent-indigo-500"
                />
              </div>

              {/* Position */}
              <div className="space-y-2">
                <label className="text-xs font-medium text-slate-600">Position</label>
                <div className="flex gap-1.5">
                  {POSITION_OPTIONS.map((pos) => (
                    <button
                      key={pos.value}
                      type="button"
                      onClick={() => setCustomPosition(pos.value)}
                      className={cn(
                        "flex-1 px-3 py-1.5 rounded-md text-xs font-medium border transition-all",
                        customPosition === pos.value
                          ? "border-indigo-300 bg-indigo-50 text-indigo-700"
                          : "border-slate-200 text-slate-600 hover:bg-slate-50"
                      )}
                    >
                      {pos.label}
                    </button>
                  ))}
                </div>
              </div>
            </CardContent>
          </Card>

          {/* Editable Cue List */}
          <Card className="shadow-sm">
            <CardContent className="p-4 space-y-3">
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-semibold text-slate-900 flex items-center gap-2">
                  <Captions className="w-4 h-4 text-indigo-500" />
                  Phrase Cues ({cues.length})
                </h3>
              </div>

              {cues.length === 0 ? (
                <p className="text-sm text-slate-500">
                  {audio ? "Subtitles will appear here once synced." : "No voiceover available yet."}
                </p>
              ) : (
                  <ul className="space-y-2 max-h-[420px] overflow-y-auto pr-1">
                  {cues.map((cue) => {
                    const isActive = currentMs >= cue.startMs && currentMs < cue.endMs;
                    return (
                      <li
                        key={cue.id}
                        className={cn(
                          "rounded-xl border px-3 py-3 text-sm cursor-pointer transition-all",
                          isActive
                            ? "border-indigo-200 bg-indigo-50/60"
                            : selectedCueId === cue.id
                              ? "border-indigo-100 bg-slate-50"
                              : "border-slate-100 hover:bg-slate-50"
                        )}
                        onClick={() => {
                          setSelectedCueId(cue.id);
                          seekToMs(cue.startMs);
                        }}
                      >
                        <div className="flex items-start gap-3">
                          <div className="grid grid-cols-2 gap-1 shrink-0 w-28">
                            <input
                              type="number"
                              value={(cue.startMs / 1000).toFixed(2)}
                              step="0.05"
                              className="h-7 rounded border border-slate-200 px-1.5 text-[11px] tabular-nums"
                              onClick={(e) => e.stopPropagation()}
                              onChange={(e) => updateCue(cue.id, { startMs: Math.max(0, Math.round(Number(e.target.value) * 1000)) })}
                            />
                            <input
                              type="number"
                              value={(cue.endMs / 1000).toFixed(2)}
                              step="0.05"
                              className="h-7 rounded border border-slate-200 px-1.5 text-[11px] tabular-nums"
                              onClick={(e) => e.stopPropagation()}
                              onChange={(e) => updateCue(cue.id, { endMs: Math.max(cue.startMs + 100, Math.round(Number(e.target.value) * 1000)) })}
                            />
                            <span className="col-span-2 text-[10px] tabular-nums text-slate-400">
                              {formatClock(cue.startMs)} → {formatClock(cue.endMs)}
                            </span>
                          </div>
                          <textarea
                            value={cue.text}
                            rows={2}
                            className={cn(
                              "min-h-12 flex-1 resize-y rounded-lg border border-slate-200 bg-white px-2.5 py-2 text-sm leading-snug text-slate-700 outline-none focus:border-indigo-300 focus:ring-2 focus:ring-indigo-100",
                              isActive && "border-indigo-200 bg-indigo-50/50 text-indigo-950 font-medium"
                            )}
                            onClick={(e) => e.stopPropagation()}
                            onChange={(e) => updateCue(cue.id, { text: e.target.value })}
                          />
                          <button
                            type="button"
                            className="shrink-0 p-1 rounded hover:bg-indigo-100 transition-colors"
                            onClick={(e) => {
                              e.stopPropagation();
                              seekToMs(cue.startMs);
                            }}
                          >
                            <Play className="w-3 h-3 text-indigo-500" />
                          </button>
                        </div>
                      </li>
                    );
                  })}
                </ul>
              )}
            </CardContent>
          </Card>
        </div>
      </div>
    </div>
  );
}
