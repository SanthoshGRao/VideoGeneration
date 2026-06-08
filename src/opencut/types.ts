// Adapted from OpenCut's MIT-licensed project/timeline model.
// Source: https://github.com/OpenCut-app/OpenCut

export type OpenCutMediaTime = number;

export type OpenCutMediaType = "image" | "video" | "audio";

export type OpenCutMediaAsset = {
  id: string;
  name: string;
  type: OpenCutMediaType;
  url: string;
  thumbnailUrl?: string | null;
  durationMs?: number | null;
  width?: number | null;
  height?: number | null;
};

export type OpenCutBaseElement = {
  id: string;
  name: string;
  startTime: OpenCutMediaTime;
  duration: OpenCutMediaTime;
  trimStart: OpenCutMediaTime;
  trimEnd: OpenCutMediaTime;
  params: Record<string, unknown>;
};

export type OpenCutVideoElement = OpenCutBaseElement & {
  type: "video";
  mediaId: string;
  isSourceAudioEnabled?: boolean;
};

export type OpenCutImageElement = OpenCutBaseElement & {
  type: "image";
  mediaId: string;
};

export type OpenCutAudioElement = OpenCutBaseElement & {
  type: "audio";
  mediaId: string;
  waveform?: number[] | null;
};

export type OpenCutTextElement = OpenCutBaseElement & {
  type: "text";
  text: string;
  role: "subtitle" | "fact" | "text";
  words?: Array<{ word: string; startMs: number; endMs: number }>;
  cueId?: string;
};

export type OpenCutTimelineElement =
  | OpenCutVideoElement
  | OpenCutImageElement
  | OpenCutAudioElement
  | OpenCutTextElement;

export type OpenCutTrack = {
  id: string;
  name: string;
  type: "video" | "text" | "audio";
  elements: OpenCutTimelineElement[];
  muted?: boolean;
  hidden?: boolean;
};

export type OpenCutScene = {
  id: string;
  name: string;
  isMain: boolean;
  tracks: {
    main: OpenCutTrack;
    overlay: OpenCutTrack[];
    audio: OpenCutTrack[];
  };
  bookmarks: Array<{ time: OpenCutMediaTime; note?: string; duration?: OpenCutMediaTime }>;
};

export type OpenCutProject = {
  id: string;
  name: string;
  version: number;
  media: OpenCutMediaAsset[];
  settings: {
    fps: number;
    canvasSize: { width: number; height: number };
    background: { type: "color"; color: string };
  };
  scene: OpenCutScene;
  durationMs: number;
  subtitleTrackId?: string;
};
