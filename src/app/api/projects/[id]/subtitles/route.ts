import { NextResponse } from "next/server";
export const dynamic = "force-dynamic";
import type { Prisma } from "@/generated/prisma/client";
import prisma from "@/lib/db/prisma";
import { requireProjectAccess } from "@/lib/auth/require-project";
import { handleRouteError, badRequest } from "@/lib/api/errors";

type RouteContext = { params: Promise<{ id: string }> };

/**
 * GET /api/projects/[id]/subtitles
 * 
 * Retrieve the latest subtitle track for a project
 */
export async function GET(request: Request, context: RouteContext) {
  try {
    const { id } = await context.params;
    await requireProjectAccess(id);

    const url = new URL(request.url);
    const requestedTrackId = url.searchParams.get("trackId");
    const audioAssetId = url.searchParams.get("audioAssetId");

    const whereClause: { projectId: string; audioAssetId?: string } = { projectId: id };
    if (audioAssetId) {
      whereClause.audioAssetId = audioAssetId;
    }

    const tracks = await prisma.subtitleTrack.findMany({
      where: whereClause,
      orderBy: { createdAt: "desc" },
    });

    let track = null;
    if (requestedTrackId) {
      track = tracks.find(t => t.id === requestedTrackId) || null;
    }
    if (!track) {
      track = tracks[0] || null;
    }

    return NextResponse.json({
      success: true,
      track: track
        ? {
            id: track.id,
            projectId: track.projectId,
            audioAssetId: track.audioAssetId,
            language: track.language,
            cues: track.cues,
            stylePreset: track.stylePreset,
            customStyle: track.customStyle,
            isBurntIn: track.isBurntIn,
          }
        : null,
      tracks: tracks.map(t => ({
        id: t.id,
        language: t.language,
        stylePreset: t.stylePreset,
      }))
    });
  } catch (error) {
    return handleRouteError(error);
  }
}

/**
 * PUT /api/projects/[id]/subtitles
 * 
 * Update subtitle track properties (stylePreset, customStyle)
 */
export async function PUT(request: Request, context: RouteContext) {
  try {
    const { id } = await context.params;
    await requireProjectAccess(id);

    const body = await request.json();
    const { trackId, stylePreset, customStyle, cues } = body;

    if (!trackId) {
      throw badRequest("trackId is required");
    }

    const track = await prisma.subtitleTrack.update({
      where: { id: trackId, projectId: id },
      data: {
        stylePreset: stylePreset !== undefined ? stylePreset : undefined,
        customStyle: customStyle !== undefined ? customStyle : undefined,
        cues: Array.isArray(cues) ? (cues as unknown as Prisma.InputJsonValue) : undefined,
      },
    });

    return NextResponse.json({
      success: true,
      track: {
        id: track.id,
        stylePreset: track.stylePreset,
        customStyle: track.customStyle,
        cues: track.cues,
      },
    });
  } catch (error) {
    return handleRouteError(error);
  }
}
