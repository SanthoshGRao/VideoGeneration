import useLayoutStore from "../store/use-layout-store";
import { Transitions } from "./transitions";
import { Texts } from "./texts";
import { Audios } from "./audios";
import { Elements } from "./elements";
import { Images } from "./images";
import { Videos } from "./videos";
import { Captions } from "./captions";
import { ProjectSubtitles } from "./project-subtitles";
import { useProjectEditor } from "../context/project-editor-context";
import { Uploads } from "./uploads";
import { AiVoice } from "./ai-voice";
import { SFX } from "./sfx";
import { Layers } from "./layers";

function CaptionsPanel() {
  const ctx = useProjectEditor();
  if (ctx?.projectId) {
    return (
      <div className="flex h-full min-h-0 flex-col">
        <div className="max-h-[45%] shrink-0 overflow-hidden">
          <ProjectSubtitles />
        </div>
        <div className="min-h-0 flex-1 border-t border-gray-200">
          <Captions />
        </div>
      </div>
    );
  }
  return <Captions />;
}

const ActiveMenuItem = () => {
  const { activeMenuItem } = useLayoutStore();

  switch (activeMenuItem) {
    case "layers":
      return <Layers />;
    case "transitions":
      return <Transitions />;
    case "texts":
      return <Texts />;
    case "elements":
      return <Elements />;
    case "videos":
      return <Videos />;
    case "captions":
      return <CaptionsPanel />;
    case "audio":
      return <Audios />;
    case "images":
      return <Images />;
    case "uploads":
      return <Uploads />;
    case "ai-voice":
      return <AiVoice />;
    case "sfx":
      return <SFX />;
    default:
      return null;
  }
};

export const MenuItem = () => {
  return (
    <div className="flex h-full w-full flex-1 overflow-hidden rounded-r-2xl bg-[#f8fafc] shadow-[inset_-1px_0_0_rgba(15,23,42,0.06)]">
      <ActiveMenuItem />
    </div>
  );
};
