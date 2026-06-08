import fs from "fs";
import path from "path";
import {
  assertInsideStorage,
  ensureStorageTree,
  filePath,
  projectDir,
  publicUrl,
  storageKey,
  type StorageCategoryType,
} from "./paths";

export interface SavedFile {
  localPath: string;
  key: string;
  url: string;
  fileName: string;
  sizeBytes: number;
}

export function initStorage(): void {
  ensureStorageTree();
}

/** Write buffer to local storage under category/projectId */
export function saveBuffer(
  category: StorageCategoryType,
  projectId: string,
  fileName: string,
  buffer: Buffer
): SavedFile {
  initStorage();
  const dir = projectDir(category, projectId);
  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true });
  }

  const localPath = filePath(category, projectId, fileName);
  assertInsideStorage(localPath);
  fs.writeFileSync(localPath, buffer);

  return {
    localPath,
    key: storageKey(category, projectId, fileName),
    url: publicUrl(category, projectId, fileName),
    fileName,
    sizeBytes: buffer.length,
  };
}

/** Delete file by absolute localPath if it exists */
export function deleteLocalFile(localPath: string | null | undefined): void {
  if (!localPath) return;
  try {
    assertInsideStorage(localPath);
    if (fs.existsSync(localPath)) {
      fs.unlinkSync(localPath);
    }
  } catch (e) {
    console.warn("deleteLocalFile:", e);
  }
}

/** Delete legacy public/uploads file (backward compatibility) */
export function deleteLegacyPublicFile(publicUrlPath: string | null | undefined): void {
  if (!publicUrlPath?.startsWith("/uploads/")) return;
  const relative = publicUrlPath.replace(/^\/uploads\//, "");
  const full = path.join(process.cwd(), "public", "uploads", relative);
  try {
    if (fs.existsSync(full)) fs.unlinkSync(full);
  } catch (e) {
    console.warn("deleteLegacyPublicFile:", e);
  }
}

/** Resolve playable URL for an asset (new storage API or legacy /uploads) */
export function resolveAssetUrl(
  asset: {
    localPath?: string | null;
    r2Url: string;
    r2Key?: string;
  },
  fallback?: { category: StorageCategoryType; projectId: string }
): string {
  if (asset.r2Url.startsWith("/api/storage/") || asset.r2Url.startsWith("/uploads/")) {
    return asset.r2Url;
  }
  if (asset.localPath && fs.existsSync(asset.localPath) && fallback) {
    const fileName = path.basename(asset.localPath);
    return publicUrl(fallback.category, fallback.projectId, fileName);
  }
  if (asset.r2Key?.includes("/") && fallback) {
    const parts = asset.r2Key.split("/");
    const fileName = parts[parts.length - 1];
    return publicUrl(fallback.category, fallback.projectId, fileName);
  }
  return asset.r2Url;
}

/** Read file for streaming (must be inside storage or owned legacy path) */
export function readFileSafe(absolutePath: string): Buffer {
  assertInsideStorage(absolutePath);
  return fs.readFileSync(absolutePath);
}

/** Get MIME from extension */
export function mimeFromFileName(fileName: string): string {
  const ext = path.extname(fileName).toLowerCase();
  const map: Record<string, string> = {
    ".jpg": "image/jpeg",
    ".jpeg": "image/jpeg",
    ".png": "image/png",
    ".webp": "image/webp",
    ".mp4": "video/mp4",
    ".mp3": "audio/mpeg",
    ".wav": "audio/wav",
    ".srt": "application/x-subrip",
    ".json": "application/json",
  };
  return map[ext] ?? "application/octet-stream";
}
