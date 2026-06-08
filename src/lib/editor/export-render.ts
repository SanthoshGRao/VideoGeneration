import fs from "fs";
import path from "path";
import prisma from "@/lib/db/prisma";
import { runFfmpeg } from "@/lib/editor/ffmpeg";
import { cuesToSrt } from "@/lib/subtitles/cues";
import { parseCuesJson } from "@/lib/subtitles/cues";
import { cuesToAss } from "@/lib/subtitles/ass-export";
import { parseTimelineRow } from "@/lib/timeline/parse";
import { resolveSubtitleStyle } from "@/lib/subtitles/presets";
import type { SubtitleStyle } from "@/lib/subtitles/types";
import { getSubtitlesFromTimeline } from "@/lib/editor/timeline-adapter";
import {
  assertInsideStorage,
  filePath,
  parseStorageKey,
  projectDir,
  StorageCategory,
} from "@/lib/storage/paths";
import { saveBufferAsync } from "@/lib/storage/local";

function formatSrtTimestamp(ms: number): string {
  const totalMs = Math.max(0, Math.round(ms));
  const hours = Math.floor(totalMs / 3_600_000);
  const minutes = Math.floor((totalMs % 3_600_000) / 60_000);
  const seconds = Math.floor((totalMs % 60_000) / 1000);
  const millis = totalMs % 1000;
  return `${String(hours).padStart(2, "0")}:${String(minutes).padStart(2, "0")}:${String(seconds).padStart(2, "0")},${String(millis).padStart(3, "0")}`;
}

function toSubtitleFilterFilename(filePath: string): string {
  const relativePath = path.relative(process.cwd(), path.resolve(filePath));
  return relativePath.replace(/\\/g, "/").replace(/'/g, "\\'");
}

function resolveFilePath(
  localPath: string | null | undefined,
  r2Key: string | null | undefined,
  projectId: string,
  category: (typeof StorageCategory)[keyof typeof StorageCategory],
  originalName?: string | null
): string | null {
  if (localPath && fs.existsSync(localPath)) {
    assertInsideStorage(localPath);
    return localPath;
  }
  if (r2Key) {
    const parsed = parseStorageKey(r2Key);
    if (parsed) {
      const p = filePath(parsed.category, parsed.projectId, parsed.fileName);
      if (fs.existsSync(p)) return p;
    }
  }
  if (originalName && category) {
    const p = filePath(category, projectId, originalName);
    if (fs.existsSync(p)) return p;
  }
  return null;
}

export async function renderProjectExport(options: {
  projectId: string;
  jobId: string;
  resolution: "1080x1920" | "1920x1080" | "1080x1080";
  format?: "mp4" | "webm";
  subtitleBurnIn: boolean;
  onProgress: (pct: number) => void;
}): Promise<{ downloadUrl: string; fileSizeBytes: number; localPath: string }> {
  const { projectId, resolution, subtitleBurnIn, onProgress } = options;
  const scale = resolution.replace("x", ":");

  onProgress(2);

  const remotionEnabled = process.env.REMOTION_EXPORT !== "false" && process.env.REMOTION_EXPORT !== "0";

  // Remotion is the only path that exactly matches the editor canvas. Do not
  // silently return the FFmpeg fallback when Remotion fails, because that file
  // looks like a raw stitched video instead of the edited preview.
  if (remotionEnabled) {
    const { renderProjectWithRemotion } = await import("./render-with-remotion");
    const result = await renderProjectWithRemotion({
      projectId,
      resolution,
      format: options.format ?? "mp4",
      onProgress,
    });
    if (result) return result;
    throw new Error("Editor-accurate Remotion export could not render this project");
  }

  onProgress(5);

  const timeline = await prisma.timeline.findFirst({
    where: { projectId },
    orderBy: { version: "desc" },
  });
  if (!timeline) throw new Error("No timeline saved — open Editor and save first");

  const doc = parseTimelineRow(timeline);
  const audio = await prisma.audioAsset.findFirst({
    where: { projectId },
    orderBy: { createdAt: "desc" },
  });

  const subtitle = await prisma.subtitleTrack.findFirst({
    where: { projectId },
    orderBy: { updatedAt: "desc" },
  });

  const originalCues = subtitle ? parseCuesJson(subtitle.cues) : [];
  const { cues: subtitleCues, style: timelineStyle } = getSubtitlesFromTimeline(doc, originalCues);

  const mediaRows = await prisma.mediaAsset.findMany({ where: { projectId } });
  const mediaPathById = new Map(
    mediaRows.map((m) => [
      m.id,
      resolveFilePath(m.localPath, m.r2Key, projectId, StorageCategory.MEDIA, m.originalName),
    ])
  );

  const tempDir = projectDir(StorageCategory.TEMP, projectId);
  if (!fs.existsSync(tempDir)) fs.mkdirSync(tempDir, { recursive: true });

  const visualClips = Object.values(doc.clips)
    .filter((c) => c.mediaAssetId)
    .sort((a, b) => a.startTime - b.startTime);

  onProgress(15);

  const segmentPaths: string[] = [];
  let idx = 0;
  for (const clip of visualClips) {
    const src = mediaPathById.get(clip.mediaAssetId!);
    if (!src || !fs.existsSync(src)) continue;
    const durSec = ((clip.endTime - clip.startTime) / 1000).toFixed(2);
    const outSeg = path.join(tempDir, `seg-${idx++}.mp4`);
    const isImage = /\.(jpe?g|png|webp)$/i.test(src);
    if (isImage) {
      await runFfmpeg([
        "-loop",
        "1",
        "-i",
        src,
        "-t",
        durSec,
        "-vf",
        `scale=${scale}:force_original_aspect_ratio=decrease,pad=${scale}:(ow-iw)/2:(oh-ih)/2`,
        "-c:v",
        "libx264",
        "-pix_fmt",
        "yuv420p",
        "-r",
        "30",
        outSeg,
      ]);
    } else {
      await runFfmpeg([
        "-i",
        src,
        "-t",
        durSec,
        "-vf",
        `scale=${scale}:force_original_aspect_ratio=decrease,pad=${scale}:(ow-iw)/2:(oh-ih)/2`,
        "-c:v",
        "libx264",
        "-pix_fmt",
        "yuv420p",
        outSeg,
      ]);
    }
    segmentPaths.push(outSeg);
    onProgress(15 + Math.round((idx / Math.max(visualClips.length, 1)) * 40));
  }

  if (segmentPaths.length === 0) {
    const blank = path.join(tempDir, "blank.mp4");
    await runFfmpeg([
      "-f",
      "lavfi",
      "-i",
      `color=c=#0f172a:s=${scale.replace(":", "x")}:d=5`,
      "-c:v",
      "libx264",
      "-pix_fmt",
      "yuv420p",
      blank,
    ]);
    segmentPaths.push(blank);
  }

  onProgress(60);

  const listFile = path.join(tempDir, "concat.txt");
  fs.writeFileSync(
    listFile,
    segmentPaths.map((p) => `file '${p.replace(/'/g, "'\\''")}'`).join("\n")
  );
  const videoOnly = path.join(tempDir, "video-only.mp4");
  await runFfmpeg(["-f", "concat", "-safe", "0", "-i", listFile, "-c", "copy", videoOnly]);

  onProgress(75);

  let outputPath = path.join(tempDir, "output.mp4");
  const audioPath = audio
    ? resolveFilePath(audio.localPath, audio.r2Key, projectId, StorageCategory.AUDIO)
    : null;

  if (audioPath && fs.existsSync(audioPath)) {
    await runFfmpeg([
      "-i",
      videoOnly,
      "-i",
      audioPath,
      "-c:v",
      "copy",
      "-c:a",
      "aac",
      "-shortest",
      outputPath,
    ]);
  } else {
    fs.copyFileSync(videoOnly, outputPath);
  }

  if (subtitleBurnIn && subtitleCues.length > 0) {
    const assPath = path.join(tempDir, "subs.ass");
    const assContent = cuesToAss(
      subtitleCues, 
      resolveSubtitleStyle(subtitle?.stylePreset || "instagram_reels", (timelineStyle || subtitle?.customStyle) as SubtitleStyle | null), 
      Number(resolution.split("x")[0]),
      Number(resolution.split("x")[1])
    );
    fs.writeFileSync(assPath, assContent, "utf-8");
    const burned = path.join(tempDir, "burned.mp4");

    const ffPath = toSubtitleFilterFilename(assPath);
    await runFfmpeg([
      "-i",
      outputPath,
      "-vf",
      `ass='${ffPath}'`,
      "-c:a",
      "copy",
      burned,
    ]);
    outputPath = burned;
  }

  // Burn in text overlays from the timeline
  const textClips = Object.values(doc.clips).filter((c) => c.type === "text" && c.properties?.text);
  if (textClips.length > 0) {
    const overlaySrtPath = path.join(tempDir, "overlays.srt");
    const overlayLines: string[] = [];
    textClips.forEach((tc, i) => {
      const text = String(tc.properties?.text ?? "").replace(/\n/g, " ");
      overlayLines.push(`${i + 1}`);
      overlayLines.push(`${formatSrtTimestamp(tc.startTime)} --> ${formatSrtTimestamp(tc.endTime)}`);
      overlayLines.push(text);
      overlayLines.push("");
    });
    fs.writeFileSync(overlaySrtPath, overlayLines.join("\n"), "utf-8");
    const overlayed = path.join(tempDir, "overlayed.mp4");
    const ffPath = toSubtitleFilterFilename(overlaySrtPath);
    await runFfmpeg([
      "-i",
      outputPath,
      "-vf",
      `subtitles=filename='${ffPath}'`,
      "-c:a",
      "copy",
      overlayed,
    ]);
    outputPath = overlayed;
  }

  if ((options.format ?? "mp4") === "webm") {
    const webmPath = path.join(tempDir, "output.webm");
    await runFfmpeg([
      "-i",
      outputPath,
      "-c:v",
      "libvpx-vp9",
      "-b:v",
      "0",
      "-crf",
      "32",
      "-c:a",
      "libopus",
      webmPath,
    ]);
    outputPath = webmPath;
  }

  onProgress(95);

  const buffer = fs.readFileSync(outputPath);
  const fileName = `export-${Date.now()}.${options.format ?? "mp4"}`;
  const saved = await saveBufferAsync(StorageCategory.EXPORTS, projectId, fileName, buffer);

  onProgress(100);

  return {
    downloadUrl: saved.url,
    fileSizeBytes: saved.sizeBytes,
    localPath: saved.localPath,
  };
}
