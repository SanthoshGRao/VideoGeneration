import { NextResponse } from "next/server";
import fs from "fs";
import path from "path";
import { requireProjectAccess } from "@/lib/auth/require-project";
import { handleRouteError } from "@/lib/api/errors";
import {
  assertInsideStorage,
  filePath,
  StorageCategory,
  type StorageCategoryType,
} from "@/lib/storage/paths";
import { mimeFromFileName } from "@/lib/storage/local";

const VALID_CATEGORIES = new Set<string>(Object.values(StorageCategory));

const CORS_HEADERS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type, Range",
  "Access-Control-Expose-Headers": "Content-Range, Accept-Ranges, Content-Length",
};

type RouteContext = {
  params: Promise<{ category: string; projectId: string; path: string[] }>;
};

export async function GET(_request: Request, context: RouteContext) {
  try {
    const { category, projectId, path: pathArray } = await context.params;
    const fileName = pathArray.join("/");
    console.log("[STORAGE API] Params:", { category, projectId, fileName });

    if (!VALID_CATEGORIES.has(category)) {
      return NextResponse.json({ error: "Invalid category" }, { status: 400 });
    }

    // Authentication is bypassed for storage GET requests to allow headless Remotion renderers 
    // and cross-origin audio elements to fetch the media without needing Clerk cookies.
    // The unguessable CUID project ID and filename serve as the security mechanism.

    const decodedName = decodeURIComponent(fileName);
    console.log("[STORAGE API] decodedName:", decodedName);
    if (decodedName.includes("..") || decodedName.includes("/") || decodedName.includes("\\")) {
      return NextResponse.json({ error: "Invalid file name" }, { status: 400 });
    }

    const absolutePath = filePath(
      category as StorageCategoryType,
      projectId,
      decodedName
    );
    assertInsideStorage(absolutePath);

    console.log("[STORAGE API] Checking existence:", absolutePath, fs.existsSync(absolutePath));

    if (!fs.existsSync(absolutePath)) {
      return NextResponse.json({ 
        error: "File not found", 
        debug: { absolutePath, cwd: process.cwd(), exists: fs.existsSync(absolutePath) } 
      }, { status: 404 });
    }

    const stat = fs.statSync(absolutePath);
    const fileSize = stat.size;
    const mime = mimeFromFileName(decodedName);
    const range = _request.headers.get("range");

    if (range) {
      const parts = range.replace(/bytes=/, "").split("-");
      const start = parseInt(parts[0], 10);
      const end = parts[1] ? parseInt(parts[1], 10) : fileSize - 1;

      if (start >= fileSize) {
        return new NextResponse(null, {
          status: 416,
          headers: {
            "Content-Range": `bytes */${fileSize}`,
            "Accept-Ranges": "bytes",
            ...CORS_HEADERS,
          },
        });
      }

      const chunksize = end - start + 1;
      const fileStream = fs.createReadStream(absolutePath, { start, end });
      const { Readable } = require("stream");
      const webStream = Readable.toWeb(fileStream);

      return new NextResponse(webStream as any, {
        status: 206,
        headers: {
          "Content-Range": `bytes ${start}-${end}/${fileSize}`,
          "Accept-Ranges": "bytes",
          "Content-Length": String(chunksize),
          "Content-Type": mime,
          "Cache-Control": "private, max-age=3600",
          ...CORS_HEADERS,
        },
      });
    }

    const fileStream = fs.createReadStream(absolutePath);
    const { Readable } = require("stream");
    const webStream = Readable.toWeb(fileStream);

    return new NextResponse(webStream as any, {
      status: 200,
      headers: {
        "Content-Type": mime,
        "Content-Length": String(fileSize),
        "Accept-Ranges": "bytes",
        "Cache-Control": "private, max-age=3600",
        ...CORS_HEADERS,
      },
    });
  } catch (error) {
    return handleRouteError(error);
  }
}

export async function OPTIONS() {
  return new NextResponse(null, {
    status: 204,
    headers: CORS_HEADERS,
  });
}
