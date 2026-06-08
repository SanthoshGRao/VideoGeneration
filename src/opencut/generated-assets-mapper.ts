import type { LoadedProjectAssets, ProjectAssetsInput } from "@/lib/editor/types";
import { extractKeyFacts } from "@/lib/editor/key-fact-extractor";
import type { TimelineClip, TimelineDocument } from "@/lib/timeline/types";
import type {
  OpenCutAudioElement,
  OpenCutImageElement,
  OpenCutMediaAsset,
  OpenCutProject,
  OpenCutTextElement,
  OpenCutTimelineElement,
  OpenCutTrack,
  OpenCutVideoElement,
} from "@/opencut/types";

const DEFAULT_WIDTH = 1080;
const DEFAULT_HEIGHT = 1920;
const FPS = 30;

function durationOf(startMs: number, endMs: number) {
  return Math.max(100, endMs - startMs);
}

function baseParams() {
  return {
    x: 0,
    y: 0,
    width: DEFAULT_WIDTH,
    height: DEFAULT_HEIGHT,
    rotation: 0,
    scale: 1,
    opacity: 1,
    fit: "cover",
  };
}

function textParams(role: "subtitle" | "fact" | "text") {
  if (role === "fact") {
    return {
      x: 40,
      y: 140,
      width: 1000,
      height: 130,
      fontFamily: "Inter, system-ui, sans-serif",
      fontSize: 62,
      fontWeight: 900,
      color: "#ffffff",
      backgroundColor: "rgba(10, 10, 10, 0.78)",
      outlineColor: "#000000",
      outlineWidth: 2.5,
      shadow: true,
      opacity: 1,
      rotation: 0,
      scale: 1,
      textAlign: "center",
      borderRadius: 32,
    };
  }

  return {
    x: 80,
    y: 1480,
    width: 920,
    height: 160,
    fontFamily: "Inter, system-ui, sans-serif",
    fontSize: 54,
    fontWeight: 800,
    color: "#ffffff",
    backgroundColor: "rgba(0, 0, 0, 0.55)",
    outlineColor: "#000000",
    outlineWidth: 2,
    shadow: true,
    opacity: 1,
    rotation: 0,
    scale: 1,
    textAlign: "center",
    borderRadius: 18,
  };
}

function toMediaAsset(item: LoadedProjectAssets["media"][number]): OpenCutMediaAsset {
  return {
    id: item.id,
    name: item.originalName || item.id,
    type: item.type === "VIDEO" ? "video" : "image",
    url: item.r2Url,
    thumbnailUrl: item.thumbnailUrl,
  };
}

function createMainElements(loaded: LoadedProjectAssets): Array<OpenCutVideoElement | OpenCutImageElement> {
  const visualElements = loaded.elements.filter((el) => el.type === "video" || el.type === "image");

  if (visualElements.length > 0) {
    const elements: Array<OpenCutVideoElement | OpenCutImageElement> = [];
    for (const el of visualElements) {
      if (!el.mediaAssetId) continue;
      const common = {
        id: el.id,
        name: el.mediaName || el.id,
        mediaId: el.mediaAssetId,
        startTime: el.startMs,
        duration: durationOf(el.startMs, el.endMs),
        trimStart: 0,
        trimEnd: durationOf(el.startMs, el.endMs),
        params: {
          ...baseParams(),
          x: el.position?.x ?? 0,
          y: el.position?.y ?? 0,
          width: el.size?.width ?? DEFAULT_WIDTH,
          height: el.size?.height ?? DEFAULT_HEIGHT,
          rotation: el.rotation ?? 0,
          opacity: el.opacity ?? 1,
          fit: el.fit ?? "cover",
        },
      };
      elements.push(
        el.type === "video"
          ? { ...common, type: "video", isSourceAudioEnabled: false }
          : { ...common, type: "image" }
      );
    }
    return elements;
  }

  const visuals = loaded.media.filter((m) => m.type === "IMAGE" || m.type === "VIDEO");
  const slot = Math.max(1000, Math.floor(loaded.durationMs / Math.max(visuals.length, 1)));
  return visuals.map((media, index) => {
    const startTime = index * slot;
    const duration = index === visuals.length - 1 ? loaded.durationMs - startTime : slot;
    const common = {
      id: `media-${media.id}`,
      name: media.originalName || media.id,
      mediaId: media.id,
      startTime,
      duration: Math.max(1000, duration),
      trimStart: 0,
      trimEnd: Math.max(1000, duration),
      params: baseParams(),
    };
    return media.type === "VIDEO"
      ? { ...common, type: "video" as const, isSourceAudioEnabled: false }
      : { ...common, type: "image" as const };
  });
}

function wordWrap(text: string, maxChars: number = 35): string {
  const words = text.split(" ");
  const lines: string[] = [];
  let currentLine = "";
  for (const word of words) {
    if ((currentLine + word).length > maxChars) {
      if (currentLine) lines.push(currentLine.trim());
      currentLine = word + " ";
    } else {
      currentLine += word + " ";
    }
  }
  if (currentLine) lines.push(currentLine.trim());
  return lines.join("\n");
}

function createSubtitleElements(loaded: LoadedProjectAssets): OpenCutTextElement[] {
  return loaded.subtitleCues.map((cue) => {
    const text = cue.text.includes("\n") ? cue.text : wordWrap(cue.text, 35);
    return {
      id: `subtitle-${cue.id}`,
      name: "Subtitle",
      type: "text",
      role: "subtitle",
      text,
      cueId: cue.id,
      words: cue.words?.map((word) => ({
        word: word.word,
        startMs: Math.max(0, word.startMs - cue.startMs),
        endMs: Math.max(0, word.endMs - cue.startMs),
      })),
      startTime: cue.startMs,
      duration: durationOf(cue.startMs, cue.endMs),
      trimStart: 0,
      trimEnd: durationOf(cue.startMs, cue.endMs),
      params: {
        ...textParams("subtitle"),
        fontFamily: loaded.subtitleStyle?.fontFamily || "Inter, system-ui, sans-serif",
        fontSize: loaded.subtitleStyle?.fontSize || 54,
        fontWeight: loaded.subtitleStyle?.fontWeight || 800,
        color: loaded.subtitleStyle?.color || "#ffffff",
        backgroundColor: loaded.subtitleStyle?.backgroundColor || "rgba(0, 0, 0, 0.55)",
        outlineColor: loaded.subtitleStyle?.strokeColor || "#000000",
        outlineWidth: loaded.subtitleStyle?.stroke ? loaded.subtitleStyle.strokeWidth || 2 : 0,
        shadow: loaded.subtitleStyle?.shadow ?? true,
        y: loaded.subtitleStyle?.position === "top" ? 160 : loaded.subtitleStyle?.position === "center" ? 880 : 1480,
      },
    };
  });
}

function createFactElements(loaded: LoadedProjectAssets): OpenCutTextElement[] {
  const existingFacts = loaded.elements.filter(
    (el) => el.type === "text" && el.textOverlayMeta?.isAutoGenerated
  );

  let elements: OpenCutTextElement[] = [];

  if (existingFacts.length > 0) {
    elements = existingFacts.map((el) => {
      const duration = durationOf(el.startMs, el.endMs);
      return {
        id: el.id,
        name: `Fact: ${el.textOverlayMeta?.category || "Info"}`,
        type: "text" as const,
        role: "fact" as const,
        text: el.text || "",
        startTime: el.startMs,
        duration,
        trimStart: 0,
        trimEnd: duration,
        params: {
          ...textParams("fact"),
          ...el.style,
          x: el.position?.x ?? 40,
          y: el.position?.y ?? 140,
          width: el.size?.width ?? 1000,
          height: el.size?.height ?? 130,
        },
      };
    });
  } else {
    const narrationText = loaded.subtitleCues.map((cue) => cue.text).join(" ");
    elements = extractKeyFacts(narrationText, loaded.subtitleCues).map((fact) => ({
      id: fact.id,
      name: fact.category,
      type: "text" as const,
      role: "fact" as const,
      text: fact.text,
      startTime: fact.startMs,
      duration: durationOf(fact.startMs, fact.endMs),
      trimStart: 0,
      trimEnd: durationOf(fact.startMs, fact.endMs),
      params: textParams("fact"),
    }));
  }

  // Prevent overlap in the final mapped fact list
  const sorted = [...elements].sort((a, b) => a.startTime - b.startTime);
  for (let i = 0; i < sorted.length; i++) {
    if (i > 0) {
      const prevEnd = sorted[i - 1].startTime + sorted[i - 1].duration;
      if (sorted[i].startTime < prevEnd) {
        sorted[i].startTime = prevEnd;
        sorted[i].trimEnd = sorted[i].duration;
      }
    }
  }
  return sorted;
}

function createAudioElement(audio: ProjectAssetsInput["audio"]): OpenCutAudioElement | null {
  if (!audio) return null;
  return {
    id: `audio-${audio.id}`,
    name: "Generated voiceover",
    type: "audio",
    mediaId: audio.id,
    startTime: 0,
    duration: audio.durationMs,
    trimStart: 0,
    trimEnd: audio.durationMs,
    waveform: Array.isArray(audio.waveformData) ? (audio.waveformData as number[]) : null,
    params: { volume: 1, muted: false },
  };
}

export function generatedAssetsToOpenCutProject(input: {
  projectId: string;
  projectTitle: string;
  loaded: LoadedProjectAssets;
  audio: ProjectAssetsInput["audio"];
}): OpenCutProject {
  const audioElement = createAudioElement(input.audio);
  const media: OpenCutMediaAsset[] = [
    ...input.loaded.media.map(toMediaAsset),
    ...(input.audio
      ? [{ id: input.audio.id, name: "Generated voiceover", type: "audio" as const, url: input.audio.r2Url, durationMs: input.audio.durationMs }]
      : []),
  ];

  const mainTrack: OpenCutTrack = {
    id: "main-video",
    name: "Images & Videos",
    type: "video",
    elements: createMainElements(input.loaded),
    muted: true,
    hidden: false,
  };

  const subtitleTrack: OpenCutTrack = {
    id: "subtitles",
    name: "Subtitles",
    type: "text",
    elements: createSubtitleElements(input.loaded),
    hidden: false,
  };

  const factTrack: OpenCutTrack = {
    id: "facts",
    name: "Fact Overlays",
    type: "text",
    elements: createFactElements(input.loaded),
    hidden: false,
  };

  const audioTrack: OpenCutTrack = {
    id: "voiceover",
    name: "Voiceover",
    type: "audio",
    elements: audioElement ? [audioElement] : [],
    muted: false,
  };

  const durationMs = Math.max(
    input.loaded.durationMs,
    input.audio?.durationMs ?? 0,
    ...mainTrack.elements.map((el) => el.startTime + el.duration),
    ...subtitleTrack.elements.map((el) => el.startTime + el.duration),
    ...factTrack.elements.map((el) => el.startTime + el.duration),
    1000
  );

  return {
    id: input.projectId,
    name: input.projectTitle,
    version: 1,
    media,
    durationMs,
    settings: {
      fps: FPS,
      canvasSize: { width: DEFAULT_WIDTH, height: DEFAULT_HEIGHT },
      background: { type: "color", color: "#000000" },
    },
    scene: {
      id: "scene-main",
      name: "Main scene",
      isMain: true,
      bookmarks: [],
      tracks: {
        main: mainTrack,
        overlay: [factTrack, subtitleTrack],
        audio: [audioTrack],
      },
    },
    subtitleTrackId: input.loaded.subtitleTrackId || undefined,
  };
}

function clipFromElement(element: OpenCutTimelineElement, trackId: string): TimelineClip {
  const params = element.params;
  return {
    id: element.id,
    trackId,
    mediaAssetId: "mediaId" in element && element.type !== "audio" ? element.mediaId : undefined,
    audioAssetId: element.type === "audio" ? element.mediaId : undefined,
    type: element.type === "image" ? "image" : element.type === "video" ? "video" : element.type === "audio" ? "audio" : "text",
    startTime: element.startTime,
    endTime: element.startTime + element.duration,
    trimStart: element.trimStart,
    trimEnd: element.trimEnd,
    properties: {
      text: element.type === "text" ? element.text : undefined,
      cueId: element.type === "text" ? element.cueId : undefined,
      textOverlayMeta: element.type === "text" ? { category: element.role, isAutoGenerated: element.role === "fact" } : undefined,
      position: { x: Number(params.x ?? 0), y: Number(params.y ?? 0) },
      size: { width: Number(params.width ?? DEFAULT_WIDTH), height: Number(params.height ?? DEFAULT_HEIGHT) },
      rotation: Number(params.rotation ?? 0),
      opacity: Number(params.opacity ?? 1),
      fit: String(params.fit ?? "cover"),
      style: params,
    },
  };
}

export function openCutProjectToTimelineDocument(project: OpenCutProject): TimelineDocument {
  const tracks = [
    { id: "track-video", type: "video" as const, name: "Images & Videos", muted: false, locked: false, clipIds: [] as string[] },
    { id: "track-facts", type: "text" as const, name: "Fact Overlays", muted: false, locked: false, clipIds: [] as string[] },
    { id: "track-subtitle", type: "subtitle" as const, name: "Subtitles", muted: false, locked: false, clipIds: [] as string[] },
    { id: "track-voiceover", type: "voiceover" as const, name: "Voiceover", muted: false, locked: false, clipIds: [] as string[] },
  ];

  const clips: Record<string, TimelineClip> = {};
  const add = (trackIndex: number, element: OpenCutTimelineElement) => {
    const clip = clipFromElement(element, tracks[trackIndex].id);
    clips[clip.id] = clip;
    tracks[trackIndex].clipIds.push(clip.id);
  };

  project.scene.tracks.main.elements.forEach((el) => add(0, el));
  project.scene.tracks.overlay.find((t) => t.id === "facts")?.elements.forEach((el) => add(1, el));
  project.scene.tracks.overlay.find((t) => t.id === "subtitles")?.elements.forEach((el) => add(2, el));
  project.scene.tracks.audio[0]?.elements.forEach((el) => add(3, el));

  return {
    tracks,
    clips,
    transitions: [],
    textLayers: [],
    settings: {
      width: project.settings.canvasSize.width,
      height: project.settings.canvasSize.height,
      fps: project.settings.fps,
      durationMs: project.durationMs,
      backgroundColor: project.settings.background.color,
      aspectRatio: "9:16",
      subtitleTrackId: project.subtitleTrackId,
    },
  };
}
