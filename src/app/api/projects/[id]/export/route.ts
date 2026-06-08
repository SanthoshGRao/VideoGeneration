import { NextResponse } from "next/server";
import prisma from "@/lib/db/prisma";
import { requireProjectAccess } from "@/lib/auth/require-project";
import { handleRouteError } from "@/lib/api/errors";
import { renderProjectExport } from "@/lib/editor/export-render";
import { z } from "zod";

type RouteContext = { params: Promise<{ id: string }> };

const bodySchema = z.object({
  resolution: z.enum(["1080x1920", "1920x1080", "1080x1080"]).default("1080x1920"),
  format: z.enum(["mp4", "webm"]).default("mp4"),
  subtitleBurnIn: z.boolean().optional(),
});

export async function POST(request: Request, context: RouteContext) {
  try {
    const { id } = await context.params;
    await requireProjectAccess(id);

    let body: z.infer<typeof bodySchema> = {
      resolution: "1080x1920",
      format: "mp4",
      subtitleBurnIn: true,
    };
    try {
      const parsed = bodySchema.parse(await request.json());
      body = { resolution: parsed.resolution, format: parsed.format, subtitleBurnIn: parsed.subtitleBurnIn ?? true };
    } catch {
      /* defaults */
    }

    const job = await prisma.exportJob.create({
      data: {
        projectId: id,
        status: "RENDERING",
        resolution: body.resolution,
        aspectRatio: "9:16",
        subtitleBurnIn: body.subtitleBurnIn ?? true,
        renderProgress: 0,
        startedAt: new Date(),
      },
    });

    void (async () => {
      try {
        const result = await renderProjectExport({
          projectId: id,
          jobId: job.id,
          resolution: body.resolution,
          format: body.format,
          subtitleBurnIn: body.subtitleBurnIn ?? true,
          onProgress: (pct) => {
            void prisma.exportJob.update({
              where: { id: job.id },
              data: { renderProgress: pct, status: "RENDERING" },
            });
          },
        });

        await prisma.exportJob.update({
          where: { id: job.id },
          data: {
            status: "DONE",
            renderProgress: 100,
            r2Key: result.localPath,
            downloadUrl: result.downloadUrl,
            fileSizeBytes: result.fileSizeBytes,
            completedAt: new Date(),
          },
        });
      } catch (e) {
        await prisma.exportJob.update({
          where: { id: job.id },
          data: {
            status: "FAILED",
            errorMessage: e instanceof Error ? e.message : "Render failed",
            completedAt: new Date(),
          },
        });
      }
    })();

    return NextResponse.json({
      job: {
        id: job.id,
        status: job.status,
        renderProgress: 0,
        downloadUrl: null,
      },
    });
  } catch (error) {
    return handleRouteError(error);
  }
}

export async function GET(_request: Request, context: RouteContext) {
  try {
    const { id } = await context.params;
    await requireProjectAccess(id);

    const jobs = await prisma.exportJob.findMany({
      where: { projectId: id },
      orderBy: { createdAt: "desc" },
      take: 5,
    });

    return NextResponse.json({ jobs });
  } catch (error) {
    return handleRouteError(error);
  }
}
