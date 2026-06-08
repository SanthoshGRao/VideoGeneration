import { useProject } from "@/hooks/use-projects";
import { LoadingSpinner } from "@/components/shared/loading-spinner";
import { OpenCutEditorPanel } from "@/components/opencut/opencut-editor-panel";
import type { AudioAsset } from "@/types";

export function VideoEditorPanel({
  projectId,
  projectTitle = "Video project",
  audio,
  onBackToSubtitles,
}: {
  projectId: string;
  projectTitle?: string;
  audio: AudioAsset | null;
  mediaCount?: number;
  onBackToSubtitles?: () => void;
}) {
  const { data: project, isLoading } = useProject(projectId);

  if (isLoading || !project) {
    return (
      <div className="flex h-full w-full items-center justify-center">
        <LoadingSpinner />
      </div>
    );
  }

  return (
    <OpenCutEditorPanel
      projectId={projectId}
      projectTitle={projectTitle}
      onBackToSubtitles={onBackToSubtitles}
      audio={audio}
    />
  );
}
