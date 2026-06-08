import prisma from "@/lib/db/prisma";
import { saveBufferAsync, deleteLocalFile, deleteFileAsync } from "@/lib/storage/local";
import { StorageCategory, filePath, parseStorageKey } from "@/lib/storage/paths";
import { validateUploadFile, sanitizeFileName } from "@/lib/validations/upload";
import { serializeMediaAsset } from "@/lib/storage/serialize";
import { generateImageThumbnail, getImageDimensions, generateVideoThumbnail } from "@/lib/media/thumbnails";

function uniqueFileName(ext: string): string {
  return `${Date.now()}-${Math.random().toString(36).slice(2, 8)}.${ext}`;
}

let warnedSharpUnavailable = false;

function logThumbnailError(kind: "image" | "video", error: unknown) {
  const message = error instanceof Error ? error.message : String(error);
  if (message.includes("Could not load the \"sharp\" module")) {
    if (!warnedSharpUnavailable) {
      warnedSharpUnavailable = true;
      console.warn("Sharp is unavailable; media will save without generated thumbnails.");
    }
    return;
  }

  console.error(`Failed to generate ${kind} thumbnail:`, error);
}

async function findExistingClientMedia(projectId: string, clientId: string) {
  return prisma.mediaAsset.findFirst({
    where: { id: clientId, projectId },
    include: { mediaTags: true },
  });
}

export async function processMediaUpload(
  projectId: string,
  file: File,
  preferredId?: string | null,
  thumbnailFile?: File | null
) {
  const clientId = preferredId && /^[a-zA-Z0-9_-]{6,80}$/.test(preferredId) ? preferredId : null;
  if (clientId) {
    const existing = await findExistingClientMedia(projectId, clientId);
    if (existing) return serializeMediaAsset(existing);
  }

  const { isVideo, isAudio, ext } = validateUploadFile(file);
  const buffer = Buffer.from(await file.arrayBuffer());
  const fileName = uniqueFileName(ext);
  const saved = await saveBufferAsync(StorageCategory.MEDIA, projectId, fileName, buffer);

  let width: number | undefined;
  let height: number | undefined;
  let thumbnailUrl: string | undefined;
  let thumbnailR2Key: string | undefined;

  if (!isAudio) {
    let thumbBuffer: Buffer | null = null;
    
    if (isVideo) {
      try {
        const thumb = await generateVideoThumbnail(saved.localPath!);
        thumbBuffer = thumb.buffer;
        width = thumb.originalWidth || undefined;
        height = thumb.originalHeight || undefined;
      } catch (err) {
        logThumbnailError("video", err);
      }
    } else {
      try {
        const dims = await getImageDimensions(buffer);
        width = dims.width || undefined;
        height = dims.height || undefined;
        const thumb = await generateImageThumbnail(buffer);
        thumbBuffer = thumb.buffer;
      } catch (err) {
        logThumbnailError("image", err);
      }
    }

    if (!thumbBuffer && thumbnailFile?.size) {
      try {
        thumbBuffer = Buffer.from(await thumbnailFile.arrayBuffer());
      } catch (err) {
        logThumbnailError("image", err);
      }
    }

    if (thumbBuffer) {
      const safeBase = sanitizeFileName(file.name).replace(/\.[^.]+$/, "");
      const thumbExt = thumbnailFile?.type === "image/png" ? "png" : "jpg";
      const thumbName = `thumb-${safeBase.slice(0, 40)}-${Date.now()}.${thumbExt}`;
      const thumbSaved = await saveBufferAsync(
        StorageCategory.THUMBNAILS,
        projectId,
        thumbName,
        thumbBuffer
      );
      thumbnailUrl = thumbSaved.url;
      thumbnailR2Key = thumbSaved.key;
    }
  }

  const data = {
    ...(clientId ? { id: clientId } : {}),
    projectId,
    type: isVideo ? "VIDEO" as const : isAudio ? "DOCUMENT" as const : "IMAGE" as const,
    originalName: file.name,
    localPath: saved.localPath,
    r2Key: saved.key,
    r2Url: saved.url,
    thumbnailUrl,
    thumbnailR2Key,
    width,
    height,
    fileSizeBytes: saved.sizeBytes,
    mimeType: file.type,
  };

  let mediaAsset;
  try {
    mediaAsset = await prisma.mediaAsset.create({
      data,
      include: { mediaTags: true },
    });
  } catch (error) {
    const isDuplicateClientId =
      clientId &&
      typeof error === "object" &&
      error !== null &&
      "code" in error &&
      error.code === "P2002";

    if (!isDuplicateClientId) throw error;

    deleteLocalFile(saved.localPath);
    if (thumbnailR2Key) {
      const parsed = parseStorageKey(thumbnailR2Key);
      if (parsed) deleteLocalFile(filePath(parsed.category, parsed.projectId, parsed.fileName));
    }

    const existing = await findExistingClientMedia(projectId, clientId);
    if (existing) return serializeMediaAsset(existing);
    throw error;
  }

  return serializeMediaAsset(mediaAsset);
}

export function deleteMediaFiles(asset: {
  localPath?: string | null;
  r2Url: string;
  thumbnailR2Key?: string | null;
  thumbnailUrl?: string | null;
}): void {
  deleteLocalFile(asset.localPath);

  if (asset.thumbnailR2Key) {
    const parsed = parseStorageKey(asset.thumbnailR2Key);
    if (parsed) {
      deleteLocalFile(
        filePath(parsed.category, parsed.projectId, parsed.fileName)
      );
    }
  }
}
