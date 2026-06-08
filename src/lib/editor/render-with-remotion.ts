import path from "path";
import fs from "fs";
import http from "http";
import { bundle } from "@remotion/bundler";
import { renderFrames } from "@remotion/renderer";
import prisma from "@/lib/db/prisma";
import { parseTimelineRow } from "@/lib/timeline/parse";
import { parseCuesJson } from "@/lib/subtitles/cues";
import { resolveSubtitleStyle } from "@/lib/subtitles/presets";
import { timelineDocumentToElements, getSubtitlesFromTimeline } from "@/lib/editor/timeline-adapter";
import { projectAssetsToDesign } from "@/lib/editor/designcombo-adapter";
import { runFfmpeg } from "@/lib/editor/ffmpeg";
import type { LoadedProjectAssets } from "@/lib/editor/types";
import type { SubtitleStyle } from "@/lib/subtitles/types";
import type { IDesign } from "@designcombo/types";
import {
  assertInsideStorage,
  filePath,
  projectDir,
  StorageCategory,
  type StorageCategoryType,
  parseStorageKey,
} from "@/lib/storage/paths";
import { mimeFromFileName, saveBufferAsync } from "@/lib/storage/local";

const BUNDLE_CACHE_DIR = path.join(process.cwd(), ".remotion-cache");
const CACHED_BUNDLE_DIR = path.join(BUNDLE_CACHE_DIR, "bundle");
const BUNDLE_CACHE_VERSION = "2026-05-26-editor-export-v3";

function findLocalChromium(): string | null {
  const candidates = [
    process.env.CHROME_PATH,
    process.env.REMOTION_BROWSER_EXECUTABLE,
    "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe",
    "C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe",
    "C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe",
    "C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe",
  ].filter(Boolean) as string[];

  for (const candidate of candidates) {
    if (fs.existsSync(candidate)) return candidate;
  }

  return null;
}

function resolveLocalAssetPath(
  category: "media" | "audio",
  projectId: string,
  asset: { localPath?: string | null; r2Key?: string | null; r2Url?: string | null }
): string | null {
  if (asset.r2Url?.startsWith("http://") || asset.r2Url?.startsWith("https://")) {
    return null;
  }

  if (asset.localPath) {
    const absolutePath = path.isAbsolute(asset.localPath)
      ? asset.localPath
      : path.resolve(process.cwd(), asset.localPath);
    assertInsideStorage(absolutePath);
    return fs.existsSync(absolutePath) ? absolutePath : null;
  }

  const parsed = asset.r2Key ? parseStorageKey(asset.r2Key) : null;
  const fileName = parsed?.fileName;
  if (!fileName) return null;

  const resolvedCategory = (parsed?.category || category) as StorageCategoryType;
  const resolvedProjectId = parsed?.projectId || projectId;
  const absolutePath = filePath(resolvedCategory, resolvedProjectId, fileName);
  assertInsideStorage(absolutePath);

  return fs.existsSync(absolutePath) ? absolutePath : null;
}

function isVideoAsset(asset: { mimeType?: string | null; originalName?: string | null; localPath?: string | null }) {
  if (asset.mimeType?.startsWith("video/")) return true;
  const name = asset.originalName || asset.localPath || "";
  return /\.(mp4|mov|webm|avi|mkv)$/i.test(name);
}

async function createSilentVideoForRemotion(
  inputPath: string,
  outputPath: string
): Promise<string> {
  if (fs.existsSync(outputPath)) return outputPath;

  await runFfmpeg([
    "-i",
    inputPath,
    "-an",
    "-c:v",
    "libx264",
    "-pix_fmt",
    "yuv420p",
    "-movflags",
    "+faststart",
    outputPath,
  ]);

  return outputPath;
}

async function createRenderAssetServer(
  assets: Map<string, string>
): Promise<{ baseUrl: string; close: () => Promise<void> }> {
  const server = http.createServer((req, res) => {
    try {
      const requestUrl = new URL(req.url || "/", "http://127.0.0.1");
      const id = requestUrl.pathname.match(/^\/asset\/([^/]+)/)?.[1];
      const absolutePath = id ? assets.get(decodeURIComponent(id)) : null;

      if (!absolutePath || !fs.existsSync(absolutePath)) {
        res.writeHead(404).end();
        return;
      }

      const stat = fs.statSync(absolutePath);
      const fileSize = stat.size;
      const range = req.headers.range;
      const contentType = mimeFromFileName(path.basename(absolutePath));

      if (range) {
        const [startRaw, endRaw] = range.replace(/bytes=/, "").split("-");
        const start = Number.parseInt(startRaw, 10);
        const end = endRaw ? Number.parseInt(endRaw, 10) : fileSize - 1;

        if (!Number.isFinite(start) || start >= fileSize) {
          res.writeHead(416, {
            "Content-Range": `bytes */${fileSize}`,
            "Accept-Ranges": "bytes",
          }).end();
          return;
        }

        res.writeHead(206, {
          "Content-Range": `bytes ${start}-${end}/${fileSize}`,
          "Accept-Ranges": "bytes",
          "Content-Length": String(end - start + 1),
          "Content-Type": contentType,
          "Cache-Control": "no-store",
        });
        const stream = fs.createReadStream(absolutePath, { start, end });
        stream.on("error", () => {
          if (!res.headersSent) res.writeHead(500);
          res.end();
        });
        res.on("close", () => stream.destroy());
        stream.pipe(res);
        return;
      }

      res.writeHead(200, {
        "Content-Type": contentType,
        "Content-Length": String(fileSize),
        "Accept-Ranges": "bytes",
        "Cache-Control": "no-store",
      });
      const stream = fs.createReadStream(absolutePath);
      stream.on("error", () => {
        if (!res.headersSent) res.writeHead(500);
        res.end();
      });
      res.on("close", () => stream.destroy());
      stream.pipe(res);
    } catch (error) {
      console.error("[export] Failed to serve render asset", error);
      res.writeHead(500).end();
    }
  });

  await new Promise<void>((resolve, reject) => {
    server.once("error", reject);
    server.listen(0, "127.0.0.1", () => {
      server.off("error", reject);
      resolve();
    });
  });

  const address = server.address();
  if (!address || typeof address === "string") {
    server.close();
    throw new Error("Unable to start render asset server");
  }

  return {
    baseUrl: `http://127.0.0.1:${address.port}`,
    close: () =>
      new Promise<void>((resolve, reject) => {
        server.close((error) => (error ? reject(error) : resolve()));
      }),
  };
}

async function getOrCreateBundle(): Promise<string> {
  const cachedIndex = path.join(CACHED_BUNDLE_DIR, "index.html");
  const cacheMarker = path.join(CACHED_BUNDLE_DIR, ".cache-version");
  if (fs.existsSync(cachedIndex) && fs.existsSync(cacheMarker) && fs.readFileSync(cacheMarker, "utf-8") === BUNDLE_CACHE_VERSION) {
    return CACHED_BUNDLE_DIR;
  }
  fs.mkdirSync(BUNDLE_CACHE_DIR, { recursive: true });

  const entryPoint = path.resolve(process.cwd(), "src/remotion/index.tsx");

  const bundled = await bundle({
    entryPoint,
    webpackOverride: (config) => ({
      ...config,
      resolve: {
        ...config.resolve,
        fallback: {
          ...config.resolve?.fallback,
          fs: false,
          path: false,
          os: false,
        },
      },
    }),
  });

  if (fs.existsSync(bundled)) {
    if (fs.existsSync(CACHED_BUNDLE_DIR)) {
      fs.rmSync(CACHED_BUNDLE_DIR, { recursive: true });
    }
    fs.cpSync(bundled, CACHED_BUNDLE_DIR, { recursive: true });
    fs.writeFileSync(cacheMarker, BUNDLE_CACHE_VERSION, "utf-8");
  }

  return bundled;
}

export async function renderProjectWithRemotion(options: {
  projectId: string;
  resolution?: "1080x1920" | "1920x1080" | "1080x1080";
  format?: "mp4" | "webm";
  onProgress: (pct: number) => void;
}): Promise<{ downloadUrl: string; fileSizeBytes: number; localPath: string } | null> {
  const { projectId, onProgress } = options;
  onProgress(5);

  const timeline = await prisma.timeline.findFirst({
    where: { projectId },
    orderBy: { version: "desc" },
  });
  if (!timeline) return null;

  const doc = parseTimelineRow(timeline);
  const audio = await prisma.audioAsset.findFirst({
    where: { projectId },
    orderBy: { createdAt: "desc" },
  });
  const subtitle = await prisma.subtitleTrack.findFirst({
    where: { projectId },
    orderBy: { updatedAt: "desc" },
  });
  const mediaRows = await prisma.mediaAsset.findMany({ where: { projectId } });
  const tempDir = projectDir(StorageCategory.TEMP, projectId);
  if (!fs.existsSync(tempDir)) {
    fs.mkdirSync(tempDir, { recursive: true });
  }

  const localAssetPaths = new Map<string, string>();
  const localMediaPaths = new Map<string, string>();

  for (const media of mediaRows) {
    let localPath = resolveLocalAssetPath("media", projectId, media);
    if (!localPath) continue;

    if (isVideoAsset(media)) {
      localPath = await createSilentVideoForRemotion(
        localPath,
        path.join(tempDir, `remotion-silent-${media.id}.mp4`)
      );
    }

    const assetId = `media-${media.id}`;
    localAssetPaths.set(assetId, localPath);
    localMediaPaths.set(media.id, assetId);
  }

  const localAudioPath = audio ? resolveLocalAssetPath("audio", projectId, audio) : null;
  if (localAudioPath && audio) {
    localAssetPaths.set(`audio-${audio.id}`, localAudioPath);
  }

  const assetServer = await createRenderAssetServer(localAssetPaths);
  const renderAssetUrl = (id: string, absolutePath: string) =>
    `${assetServer.baseUrl}/asset/${encodeURIComponent(id)}/${encodeURIComponent(path.basename(absolutePath))}`;

  const mediaUrl = (media: (typeof mediaRows)[number]) => {
    if (media.r2Url?.startsWith("http://") || media.r2Url?.startsWith("https://")) return media.r2Url;

    const assetId = localMediaPaths.get(media.id);
    const localPath = assetId ? localAssetPaths.get(assetId) : null;
    return assetId && localPath ? renderAssetUrl(assetId, localPath) : media.r2Url || "";
  };

  const audioUrl = audio
    ? audio.r2Url?.startsWith("http://") || audio.r2Url?.startsWith("https://")
      ? audio.r2Url
      : localAudioPath
        ? renderAssetUrl(`audio-${audio.id}`, localAudioPath)
        : audio.r2Url || ""
    : "";

  try {

  const mediaById = new Map(
    mediaRows.map((m) => [
      m.id,
      {
        r2Url: mediaUrl(m),
        originalName: m.originalName || m.id,
        type: m.mimeType?.startsWith("video") ? "VIDEO" : "IMAGE",
        localPath: m.localPath,
      },
    ])
  );

  const originalCues = subtitle ? parseCuesJson(subtitle.cues) : [];
  const { cues: subtitleCues, style: timelineStyle } = getSubtitlesFromTimeline(doc, originalCues);

  const subtitleStyle = resolveSubtitleStyle(
    subtitle?.stylePreset || "instagram_reels",
    (timelineStyle || subtitle?.customStyle) as SubtitleStyle | null
  );

  onProgress(15);

  const elements = timelineDocumentToElements(doc, {
    mediaById,
    audio: audio
      ? {
          id: audio.id,
          r2Url: audioUrl,
          durationMs: audio.durationMs,
          localPath: audio.localPath,
        }
      : null,
    subtitleCues: subtitleCues.map((c) => ({
      id: c.id,
      startMs: c.startMs,
      endMs: c.endMs,
      text: c.text,
      words: c.words,
    })),
  });

  if (elements.length === 0) return null;

  const durationMs = Math.max(
    doc.settings.durationMs,
    ...elements.map((e) => e.endMs),
    subtitleCues.length > 0 ? subtitleCues[subtitleCues.length - 1].endMs : 0
  );

  onProgress(25);

  const loaded: LoadedProjectAssets = {
    media: mediaRows.map((m) => ({
      id: m.id,
      type: m.mimeType?.startsWith("video") ? "VIDEO" : "IMAGE",
      originalName: m.originalName || m.id,
      r2Url: mediaUrl(m),
      localPath: m.localPath,
      r2Key: m.r2Key || undefined,
    })),
    timeline: doc,
    timelineId: timeline.id,
    subtitleCues,
    subtitleStyle,
    subtitleTrackId: subtitle?.id ?? null,
    elements,
    durationMs,
    warnings: [],
  };

  const [exportWidth, exportHeight] = (options.resolution ?? `${doc.settings.width}x${doc.settings.height}`)
    .split("x")
    .map(Number);

  const design: IDesign = projectAssetsToDesign({
    projectId,
    loaded,
    aspect: { width: exportWidth, height: exportHeight },
  });

  const visualTrackItemsMap = Object.fromEntries(
    Object.entries(design.trackItemsMap).filter(([, item]) => item.type !== "audio")
  );
  const visualTrackItemIds = design.trackItemIds.filter(
    (id) => visualTrackItemsMap[id]
  );

  onProgress(35);

  const browserExecutable = findLocalChromium();
  if (!browserExecutable) {
    console.warn(
      "[export] No local Chrome/Edge executable found for editor-accurate Remotion export. Falling back to FFmpeg."
    );
    return null;
  }

  const bundled = await getOrCreateBundle();

  onProgress(50);

  const format = options.format ?? "mp4";
  const outputLocation = path.join(tempDir, `remotion-output.${format}`);
  const visualOutputLocation = path.join(tempDir, `remotion-visual-only.${format}`);
  const framesDir = path.join(tempDir, "remotion-frames");
  if (fs.existsSync(framesDir)) {
    fs.rmSync(framesDir, { recursive: true, force: true });
  }
  fs.mkdirSync(framesDir, { recursive: true });

  const durationInFrames = Math.max(
    1,
    Math.round(((design.duration ?? 60000) / 1000) * design.fps)
  );

  await renderFrames({
    composition: {
      id: "export",
      width: design.size.width,
      height: design.size.height,
      fps: design.fps,
      durationInFrames,
      defaultProps: {},
      props: {},
      defaultCodec: null,
      defaultOutName: null,
      defaultVideoImageFormat: null,
      defaultPixelFormat: null,
      defaultProResProfile: null,
      defaultSampleRate: null,
    },
    serveUrl: bundled,
    browserExecutable,
    outputDir: framesDir,
    imageFormat: "png",
    imageSequencePattern: "frame-[frame].[ext]",
    muted: true,
    inputProps: {
      trackItemIds: visualTrackItemIds,
      trackItemsMap: visualTrackItemsMap,
      transitionsMap: design.transitionsMap,
      duration: design.duration,
      background: design.background,
    },
    onStart: () => undefined,
    onFrameUpdate: (framesRendered) => {
      onProgress(50 + Math.round((framesRendered / durationInFrames) * 30));
    },
  });

  onProgress(80);

  const framePadLength = String(durationInFrames - 1).length;

  await runFfmpeg([
    "-framerate",
    String(design.fps),
    "-i",
    path.join(framesDir, `frame-%0${framePadLength}d.png`),
    "-c:v",
    format === "webm" ? "libvpx-vp9" : "libx264",
    "-pix_fmt",
    "yuv420p",
    visualOutputLocation,
  ]);

  const audioInput = localAudioPath || (audioUrl.startsWith("http://") || audioUrl.startsWith("https://") ? audioUrl : null);
  if (audioInput) {
    await runFfmpeg([
      "-i",
      visualOutputLocation,
      "-i",
      audioInput,
      "-c:v",
      "copy",
      "-c:a",
      format === "webm" ? "libopus" : "aac",
      "-shortest",
      outputLocation,
    ]);
  } else {
    fs.copyFileSync(visualOutputLocation, outputLocation);
  }

  onProgress(90);

  const buffer = fs.readFileSync(outputLocation);
  const fileName = `export-${Date.now()}.${format}`;
  const saved = await saveBufferAsync(StorageCategory.EXPORTS, projectId, fileName, buffer);

  onProgress(100);

  return {
    downloadUrl: saved.url,
    fileSizeBytes: saved.sizeBytes,
    localPath: saved.localPath,
  };
  } finally {
    await assetServer.close();
  }
}
